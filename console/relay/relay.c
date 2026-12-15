/* idrac6-relay: the WebSocket side of the HTML5 console and virtual media pages.
 *
 * The browser opens a WebSocket (TLS on its own port, see docs/console.md for why) and sends the
 * one-time tokens that the iDRAC gave it in viewer.jnlp; the relay logs in to Dell's avct_server
 * with them (Avocent protocol, APCP then TLS), and from then on carries the console messages both
 * ways, as described in docs/console.md, or the virtual media packets ("AVMP").
 *
 * The same source runs on the iDRAC (ARM OABI, Dell's glibc, static OpenSSL 3.5) and on a PC,
 * where --target names an iDRAC on the network. One process per WebSocket, made by fork().
 * Protocol references: vendor/idrac6-rs/docs/protocol.md and virtual-media.md (MIT).
 *
 * The relay holds no credential of its own: what a browser can do through the console and media
 * connections is what the tokens allow, and only the iDRAC's web session of a user with the right
 * gives tokens. Its one setting, its own port, is written through a third kind of connection, only
 * for a web session that Dell's web server says may configure the iDRAC (docs/console.md).
 *
 * Before TLS, each connection is checked against Dell's settings: the virtual console enabled, and
 * the client inside the IP range filter when there is one. */
#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <arpa/inet.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <syslog.h>
#include <time.h>
#include <unistd.h>

#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <openssl/ssl.h>

#define VERSION "1"
#define CONSOLE_PROTO "idrac6-console.v1"
#define MEDIA_PROTO "idrac6-media.v1"
#define CONFIG_PROTO "idrac6-config.v1"

/* ------------------------------------------------------------------ options, log */

static const char *opt_listen, *opt_cert, *opt_key, *opt_target = "127.0.0.1", *opt_port_cmd;
static const char *opt_port_file, *opt_status_file, *opt_dell_ports_cmd, *opt_policy_cmd, *opt_web_port_cmd, *opt_moved_cmd;
static int opt_plain, opt_kvm_port = 5900, opt_max = 4, opt_verbose, opt_syslog;
static char listen_host[128];         /* from --listen; empty: [::], else 0.0.0.0 */
static int conf_port = 5901, default_port = 5901, cur_port;
static char session_id[72];           /* Dell's web session cookie, from the WebSocket request */

static void say(int prio, const char *fmt, ...)
{
	va_list ap;
	if (prio == LOG_DEBUG && !opt_verbose)
		return;
	va_start(ap, fmt);
	if (opt_syslog)
		vsyslog(prio, fmt, ap);
	else {
		fprintf(stderr, "relay[%d]: ", (int)getpid());
		vfprintf(stderr, fmt, ap);
		fputc('\n', stderr);
	}
	va_end(ap);
}

static uint64_t now_ms(void)
{
	struct timeval tv;
	gettimeofday(&tv, NULL);
	return (uint64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000;
}

static unsigned be16(const unsigned char *p) { return (unsigned)p[0] << 8 | p[1]; }
static uint32_t be32(const unsigned char *p) { return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; }
static void put16(unsigned char *p, unsigned v) { p[0] = v >> 8; p[1] = v; }
static void put32(unsigned char *p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; }

/* ------------------------------------------------------------------ buffers */

struct buf {
	unsigned char *p;
	size_t off, len, cap; /* data is p[off .. off+len) */
	uint64_t total;       /* bytes ever consumed from the front */
};

static void die_oom(void)
{
	say(LOG_ERR, "out of memory");
	_exit(3);
}

static void buf_add(struct buf *b, const void *d, size_t n)
{
	if (b->off + b->len + n > b->cap) {
		if (b->off) {
			memmove(b->p, b->p + b->off, b->len);
			b->off = 0;
		}
		if (b->len + n > b->cap) {
			size_t c = b->cap ? b->cap : 4096;
			while (c < b->len + n)
				c *= 2;
			b->p = realloc(b->p, c);
			if (!b->p)
				die_oom();
			b->cap = c;
		}
	}
	memcpy(b->p + b->off + b->len, d, n);
	b->len += n;
}

static void buf_eat(struct buf *b, size_t n)
{
	b->off += n;
	b->len -= n;
	b->total += n;
	if (!b->len)
		b->off = 0;
	/* a large buffer that emptied is given back */
	if (!b->len && b->cap > (256u << 10)) {
		free(b->p);
		b->p = NULL;
		b->cap = 0;
	}
}

static unsigned char *buf_data(struct buf *b) { return b->p + b->off; }

/* ------------------------------------------------------------------ end points: a socket, maybe TLS */

struct ep {
	const char *name;
	int fd;
	SSL *ssl;
	struct buf in, out;
	int eof, err;
	int rd_wants_write, wr_wants_read;
};

static void ep_close(struct ep *e)
{
	if (e->ssl) {
		SSL_shutdown(e->ssl);
		SSL_free(e->ssl);
		e->ssl = NULL;
	}
	if (e->fd >= 0)
		close(e->fd);
	e->fd = -1;
}

static void tls_errors(const char *what)
{
	unsigned long e;
	char b[200];
	while ((e = ERR_get_error())) {
		ERR_error_string_n(e, b, sizeof b);
		say(LOG_DEBUG, "%s: %s", what, b);
	}
}

/* Reads what is there, up to `room` bytes in the buffer. Never blocks on a non-blocking socket. */
static void ep_read(struct ep *e, size_t room)
{
	unsigned char tmp[16384];
	e->rd_wants_write = 0;
	while (!e->eof && !e->err && e->in.len < room) {
		int n;
		size_t want = room - e->in.len < sizeof tmp ? room - e->in.len : sizeof tmp;
		if (e->ssl) {
			ERR_clear_error();
			n = SSL_read(e->ssl, tmp, (int)want);
			if (n <= 0) {
				int x = SSL_get_error(e->ssl, n);
				if (x == SSL_ERROR_WANT_READ)
					return;
				if (x == SSL_ERROR_WANT_WRITE) {
					e->rd_wants_write = 1;
					return;
				}
				if (x == SSL_ERROR_ZERO_RETURN)
					e->eof = 1;
				else {
					if (x == SSL_ERROR_SYSCALL && (errno == EAGAIN || errno == EINTR))
						return;
					tls_errors(e->name);
					e->err = 1;
				}
				return;
			}
		} else {
			n = (int)read(e->fd, tmp, want);
			if (n == 0)
				e->eof = 1;
			if (n < 0 && errno != EAGAIN && errno != EINTR)
				e->err = 1;
			if (n <= 0)
				return;
		}
		buf_add(&e->in, tmp, (size_t)n);
	}
}

static void ep_flush(struct ep *e)
{
	e->wr_wants_read = 0;
	while (e->out.len && !e->err) {
		int n;
		size_t want = e->out.len < 16384 ? e->out.len : 16384;
		if (e->ssl) {
			ERR_clear_error();
			n = SSL_write(e->ssl, buf_data(&e->out), (int)want);
			if (n <= 0) {
				int x = SSL_get_error(e->ssl, n);
				if (x == SSL_ERROR_WANT_WRITE)
					return;
				if (x == SSL_ERROR_WANT_READ) {
					e->wr_wants_read = 1;
					return;
				}
				if (x == SSL_ERROR_SYSCALL && (errno == EAGAIN || errno == EINTR))
					return;
				tls_errors(e->name);
				e->err = 1;
				return;
			}
		} else {
			n = (int)write(e->fd, buf_data(&e->out), want);
			if (n < 0) {
				if (errno == EAGAIN || errno == EINTR)
					return;
				e->err = 1;
				return;
			}
		}
		buf_eat(&e->out, (size_t)n);
	}
}

static short ep_events(struct ep *e, int want_read)
{
	short ev = 0;
	if (e->fd < 0 || e->err)
		return 0;
	if ((want_read && !e->eof) || e->wr_wants_read)
		ev |= POLLIN;
	if ((e->out.len && !e->wr_wants_read) || e->rd_wants_write)
		ev |= POLLOUT;
	return ev;
}

static void set_nonblock(int fd, int on)
{
	int f = fcntl(fd, F_GETFL);
	fcntl(fd, F_SETFL, on ? f | O_NONBLOCK : f & ~O_NONBLOCK);
}

static void set_timeouts(int fd, int sec)
{
	struct timeval tv;
	tv.tv_sec = sec;
	tv.tv_usec = 0;
	setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
	setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
}

/* Blocking helpers for the setup, under the socket time-outs. */
static int ep_write_all(struct ep *e, const void *d, size_t n)
{
	const unsigned char *p = d;
	while (n) {
		int k = e->ssl ? SSL_write(e->ssl, p, (int)n) : (int)write(e->fd, p, n);
		if (k <= 0) {
			if (!e->ssl && k < 0 && errno == EINTR)
				continue;
			tls_errors(e->name);
			return -1;
		}
		p += k;
		n -= (size_t)k;
	}
	return 0;
}

static int ep_read_exact(struct ep *e, void *d, size_t n)
{
	unsigned char *p = d;
	while (n) {
		int k = e->ssl ? SSL_read(e->ssl, p, (int)n) : (int)read(e->fd, p, n);
		if (k <= 0) {
			if (!e->ssl && k < 0 && errno == EINTR)
				continue;
			tls_errors(e->name);
			return -1;
		}
		p += k;
		n -= (size_t)k;
	}
	return 0;
}

/* ------------------------------------------------------------------ TLS contexts */

static SSL_CTX *server_ctx(void)
{
	SSL_CTX *c = SSL_CTX_new(TLS_server_method());
	if (!c)
		return NULL;
	SSL_CTX_set_min_proto_version(c, TLS1_2_VERSION);
	SSL_CTX_set_options(c, SSL_OP_NO_COMPRESSION | SSL_OP_NO_RENEGOTIATION | SSL_OP_CIPHER_SERVER_PREFERENCE);
	SSL_CTX_set_cipher_list(c, "ECDHE+CHACHA20:ECDHE+AESGCM:!aNULL:!eNULL");
	SSL_CTX_set_mode(c, SSL_MODE_ENABLE_PARTIAL_WRITE | SSL_MODE_ACCEPT_MOVING_WRITE_BUFFER | SSL_MODE_RELEASE_BUFFERS);
	/* The certificate of the iDRAC's web server, so that a browser that accepted it there accepts it
	 * here. Dell's own may be RSA 1024: allowed at level 1 only, said in the log. */
	for (int level = 2; level >= 1; level--) {
		SSL_CTX_set_security_level(c, level);
		ERR_clear_error();
		if (SSL_CTX_use_certificate_chain_file(c, opt_cert) == 1 && SSL_CTX_use_PrivateKey_file(c, opt_key, SSL_FILETYPE_PEM) == 1 &&
		    SSL_CTX_check_private_key(c) == 1) {
			if (level < 2)
				say(LOG_WARNING, "the web certificate has a key below 2048 bits: allowed at security level 1");
			return c;
		}
		tls_errors("certificate");
	}
	say(LOG_ERR, "cannot use the certificate %s and key %s", opt_cert, opt_key);
	SSL_CTX_free(c);
	return NULL;
}

/* Towards avct_server, on the same machine: whatever it speaks (TLS 1.2 with RSA key exchange,
 * or anonymous suites for virtual media). It has a self-signed certificate. */
static SSL_CTX *client_ctx(void)
{
	SSL_CTX *c = SSL_CTX_new(TLS_client_method());
	if (!c)
		return NULL;
	SSL_CTX_set_security_level(c, 0);
	SSL_CTX_set_cipher_list(c, "ALL:@SECLEVEL=0");
	SSL_CTX_set_verify(c, SSL_VERIFY_NONE, NULL);
	SSL_CTX_set_mode(c, SSL_MODE_ENABLE_PARTIAL_WRITE | SSL_MODE_ACCEPT_MOVING_WRITE_BUFFER | SSL_MODE_RELEASE_BUFFERS);
	SSL_CTX_set_options(c, SSL_OP_LEGACY_SERVER_CONNECT);
	return c;
}

/* ------------------------------------------------------------------ connections to avct_server */

/* What a command prints (Dell's settings are read with Dell's own aim_config_get_* tools). */
static int cmd_out(const char *cmd, char *out, size_t max)
{
	FILE *f = popen(cmd, "r");
	size_t n = 0, k;
	if (!f)
		return -1;
	while (n + 1 < max && (k = fread(out + n, 1, max - 1 - n, f)) > 0)
		n += k;
	out[n] = 0;
	pclose(f);
	return (int)n;
}

/* A port printed by a command, or dflt. */
static int cmd_port(const char *cmd, int dflt, const char *what)
{
	char b[32];
	long p;
	if (!cmd)
		return dflt;
	p = cmd_out(cmd, b, sizeof b) > 0 ? strtol(b, NULL, 10) : 0;
	if (p > 0 && p < 65536)
		return (int)p;
	say(LOG_WARNING, "%s port not read, %d used", what, dflt);
	return dflt;
}

/* On the iDRAC the console port is a setting: read it at each connection. */
static int kvm_port(void)
{
	return cmd_port(opt_port_cmd, opt_kvm_port, "console");
}

static int tcp_connect(const char *host, int port)
{
	struct addrinfo hints, *res, *a;
	char ps[8];
	int fd = -1;
	memset(&hints, 0, sizeof hints);
	hints.ai_socktype = SOCK_STREAM;
	snprintf(ps, sizeof ps, "%d", port);
	if (getaddrinfo(host, ps, &hints, &res)) {
		say(LOG_ERR, "cannot resolve %s", host);
		return -1;
	}
	for (a = res; a; a = a->ai_next) {
		fd = socket(a->ai_family, a->ai_socktype, a->ai_protocol);
		if (fd < 0)
			continue;
		set_timeouts(fd, 15);
		if (!connect(fd, a->ai_addr, a->ai_addrlen))
			break;
		close(fd);
		fd = -1;
	}
	freeaddrinfo(res);
	if (fd >= 0) {
		int one = 1;
		setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
	} else
		say(LOG_ERR, "cannot connect to %s port %d", host, port);
	return fd;
}

/* APCP session setup, then TLS if the server says so. channel: 2 media, 3 command, 4 video.
 * Returns 0 and a ready end point, or -1. */
static int apcp_open(struct ep *e, SSL_CTX *cctx, int port, int channel, uint32_t caps)
{
	unsigned char q[53], r[53];
	int hops = 0;
again:
	e->fd = tcp_connect(opt_target, port);
	if (e->fd < 0)
		return -1;
	memset(q, 0, sizeof q);
	memcpy(q, "APCP", 4);
	put32(q + 4, 53);
	put16(q + 8, 0x0100);
	q[12] = (unsigned char)channel;
	put32(q + 16, caps);
	q[20] = 32;
	RAND_bytes(q + 21, 32);
	if (ep_write_all(e, q, 53) || ep_read_exact(e, r, 53) || memcmp(r, "APCP", 4) || be16(r + 8) != 0x8100) {
		say(LOG_ERR, "%s: no session setup from the console server", e->name);
		return -1;
	}
	caps = be32(r + 14);
	if (be16(r + 18) && hops++ < 2) {
		/* "reconnect to this port", without another APCP: not seen on iDRAC6 */
		port = (int)be16(r + 18);
		close(e->fd);
		goto again;
	}
	if (caps & 1)
		return 0;
	if (!(caps & 4)) {
		say(LOG_ERR, "%s: connection type %u not supported (is the service disabled?)", e->name, (unsigned)caps);
		return -1;
	}
	e->ssl = SSL_new(cctx);
	SSL_set_fd(e->ssl, e->fd);
	if (SSL_connect(e->ssl) != 1) {
		tls_errors(e->name);
		say(LOG_ERR, "%s: TLS with the console server failed", e->name);
		return -1;
	}
	say(LOG_DEBUG, "%s: %s %s", e->name, SSL_get_version(e->ssl), SSL_get_cipher(e->ssl));
	return 0;
}

/* ------------------------------------------------------------------ WebSocket */

static struct ep ws = {"browser", -1, NULL, {0}, {0}, 0, 0, 0, 0};
static size_t ws_max = 64; /* largest message accepted from the page */
static uint64_t ws_last_in, ws_last_ping; /* a browser that went away without closing */

static void ws_frame(int opcode, const void *d, size_t n)
{
	unsigned char h[10];
	size_t hl = 2;
	h[0] = 0x80 | opcode;
	if (n < 126)
		h[1] = (unsigned char)n;
	else if (n < 65536) {
		h[1] = 126;
		put16(h + 2, (unsigned)n);
		hl = 4;
	} else {
		h[1] = 127;
		put32(h + 2, 0);
		put32(h + 6, (uint32_t)n);
		hl = 10;
	}
	buf_add(&ws.out, h, hl);
	buf_add(&ws.out, d, n);
}

static void ws_text(const char *s) { ws_frame(1, s, strlen(s)); }

/* One message from the page, if a whole one is there. Returns 1 and its opcode (1 text, 2 binary),
 * 0 if more is needed, -1 on a protocol error. Pings are answered, closes end the session. */
static struct buf msg;
static int msg_op;
static int ws_next(int *op)
{
	for (;;) {
		unsigned char *p = buf_data(&ws.in);
		size_t have = ws.in.len, hl = 2, n;
		int fin, opcode;
		if (have < 2)
			return 0;
		fin = p[0] & 0x80;
		opcode = p[0] & 15;
		ws_last_in = now_ms();
		if (p[0] & 0x70 || !(p[1] & 0x80))
			return -1; /* no extension was agreed; a client always masks */
		n = p[1] & 127;
		if (n == 126) {
			if (have < 4)
				return 0;
			n = be16(p + 2);
			hl = 4;
		} else if (n == 127) {
			if (have < 10)
				return 0;
			if (be32(p + 2))
				return -1;
			n = be32(p + 6);
			hl = 10;
		}
		if (n > ws_max + 16 || (opcode >= 8 && (n > 125 || !fin)))
			return -1;
		if (have < hl + 4 + n)
			return 0;
		{
			unsigned char *mask = p + hl, *d = p + hl + 4;
			for (size_t i = 0; i < n; i++)
				d[i] ^= mask[i & 3];
			if (opcode == 9)
				ws_frame(10, d, n);
			else if (opcode == 8) {
				ws_frame(8, d, n < 2 ? n : 2);
				ws.eof = 1;
			} else if (opcode == 10) {
				/* nothing */
			} else if (opcode == 1 || opcode == 2 || opcode == 0) {
				if ((opcode == 0) != (msg_op != 0))
					return -1;
				if (opcode)
					msg_op = opcode;
				if (msg.len + n > ws_max)
					return -1;
				buf_add(&msg, d, n);
			} else
				return -1;
			buf_eat(&ws.in, hl + 4 + n);
			if (opcode < 8 && fin) {
				*op = msg_op;
				msg_op = 0;
				return 1;
			}
			if (ws.eof)
				return 0;
		}
	}
}

/* A ping every 20 s; nothing at all from the page for 60 s ends the session. */
static int ws_alive(void)
{
	uint64_t t = now_ms();
	if (t - ws_last_ping >= 20000) {
		ws_frame(9, "", 0);
		ws_last_ping = t;
	}
	return t - ws_last_in < 60000;
}

static void msg_done(void)
{
	buf_eat(&msg, msg.len);
}

/* A field "key":"value" of a flat JSON object with plain values: the only thing the page sends. */
static int json_str(const char *j, size_t n, const char *key, char *out, size_t max)
{
	char pat[40];
	const char *p, *end = j + n;
	size_t k = 0;
	snprintf(pat, sizeof pat, "\"%s\"", key);
	p = memmem(j, n, pat, strlen(pat));
	if (!p)
		return -1;
	p += strlen(pat);
	while (p < end && (*p == ' ' || *p == ':'))
		p++;
	if (p >= end || *p != '"')
		return -1;
	for (p++; p < end && *p != '"'; p++) {
		if (*p == '\\' || (unsigned char)*p < 0x20 || k + 1 >= max)
			return -1;
		out[k++] = *p;
	}
	if (p >= end)
		return -1;
	out[k] = 0;
	return 0;
}

static int json_true(const char *j, size_t n, const char *key)
{
	char pat[40];
	snprintf(pat, sizeof pat, "\"%s\":true", key);
	return memmem(j, n, pat, strlen(pat)) != NULL;
}

static char *b64(const unsigned char *d, int n, char *out)
{
	EVP_EncodeBlock((unsigned char *)out, d, n);
	return out;
}

static const char *hdr(const char *req, const char *name)
{
	static char v[512];
	const char *p = req;
	size_t nl = strlen(name);
	while ((p = strstr(p, "\r\n"))) {
		p += 2;
		if (!strncasecmp(p, name, nl) && p[nl] == ':') {
			const char *s = p + nl + 1, *e;
			while (*s == ' ' || *s == '\t')
				s++;
			e = strstr(s, "\r\n");
			if (!e || (size_t)(e - s) >= sizeof v)
				return NULL;
			memcpy(v, s, (size_t)(e - s));
			v[e - s] = 0;
			while (e > s && (v[e - s - 1] == ' ' || v[e - s - 1] == '\t'))
				v[--e - s] = 0;
			return v;
		}
	}
	return NULL;
}

/* host of "host", "host:port", "[v6]:port", lower case */
static void host_only(const char *in, char *out, size_t max)
{
	size_t k = 0;
	if (*in == '[') {
		in++;
		while (*in && *in != ']' && k + 1 < max)
			out[k++] = (char)tolower((unsigned char)*in++);
	} else
		while (*in && *in != ':' && *in != '/' && k + 1 < max)
			out[k++] = (char)tolower((unsigned char)*in++);
	out[k] = 0;
}

static void http_answer(const char *status, const char *type, const char *body)
{
	char h[640];
	snprintf(h, sizeof h,
		 "HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %u\r\nConnection: close\r\nCache-Control: no-store\r\n"
		 "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n"
		 "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-UeJpp8lLTgYsMNCzVK0rBMNvUKXQE4ABErEjjukWo+I='; frame-ancestors 'none'\r\n\r\n",
		 status, type, (unsigned)strlen(body));
	ep_write_all(&ws, h, strlen(h));
	ep_write_all(&ws, body, strlen(body));
}

/* The page a person sees when opening this port in the browser: Firefox keeps a certificate
 * exception per port, so the console page sends people here once. */
static const char ACCEPTED[] = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">"
			       "<title>iDRAC console relay</title><style>body{font:16px system-ui,sans-serif;margin:3em auto;max-width:36em;padding:0 1em}</style>"
			       "</head><body><h1>Console relay</h1><p>The browser accepts the certificate of this port now. Close this tab and go "
			       "back to the console page: it connects by itself.</p>"
			       /* tells the console page that opened this tab, which then connects at once (CSP: by its hash) */
			       "<script>if(opener){opener.postMessage(\"idrac6-relay-accepted\",\"*\");setTimeout(close,1500)}</script></body></html>\n";

/* Reads the HTTP request and upgrades it. Returns 1 console, 2 media, 3 setting, 0 answered and done. */
static int ws_accept(void)
{
	char req[8192], key[128], acc[64], origin[256], host[256];
	unsigned char sha[20];
	size_t n = 0;
	const char *v, *proto;
	int kind;
	while (n < sizeof req - 1) {
		int k = ws.ssl ? SSL_read(ws.ssl, req + n, 1) : (int)read(ws.fd, req + n, 1);
		if (k <= 0)
			return 0;
		n++;
		req[n] = 0;
		if (n >= 4 && !memcmp(req + n - 4, "\r\n\r\n", 4))
			break;
	}
	if (n >= sizeof req - 1)
		return 0;
	if (strncmp(req, "GET ", 4)) {
		http_answer("405 Method Not Allowed", "text/plain", "");
		return 0;
	}
	if (strncmp(req + 4, "/ws ", 4) && strncmp(req + 4, "/ws?", 4)) {
		if (!strncmp(req + 4, "/ ", 2))
			http_answer("200 OK", "text/html; charset=utf-8", ACCEPTED);
		else
			http_answer("404 Not Found", "text/plain", "not found\n");
		return 0;
	}
	/* The page is the iDRAC's (any port of the same host): never another site's. */
	v = hdr(req, "Host");
	if (!v)
		goto refuse;
	host_only(v, host, sizeof host);
	v = hdr(req, "Origin");
	if (!v || strncmp(v, opt_plain ? "http://" : "https://", opt_plain ? 7 : 8))
		goto refuse;
	host_only(strstr(v, "://") + 3, origin, sizeof origin);
	if (!*host || strcmp(host, origin))
		goto refuse;
	v = hdr(req, "Upgrade");
	if (!v || strcasecmp(v, "websocket"))
		goto refuse;
	v = hdr(req, "Sec-WebSocket-Version");
	if (!v || strcmp(v, "13"))
		goto refuse;
	v = hdr(req, "Sec-WebSocket-Protocol");
	if (!v)
		goto refuse;
	if (!strcmp(v, CONSOLE_PROTO))
		kind = 1, proto = CONSOLE_PROTO;
	else if (!strcmp(v, MEDIA_PROTO))
		kind = 2, proto = MEDIA_PROTO;
	else if (!strcmp(v, CONFIG_PROTO) && opt_port_file)
		kind = 3, proto = CONFIG_PROTO;
	else
		goto refuse;
	/* Dell's session cookie (cookies go to every port of a host): for the setting only */
	session_id[0] = 0;
	if (kind == 3 && (v = hdr(req, "Cookie")) && (v = strstr(v, "_appwebSessionId_="))) {
		size_t k = 0;
		for (v += 18; isxdigit((unsigned char)v[k]) && k + 1 < sizeof session_id; k++)
			session_id[k] = v[k];
		session_id[k] = 0;
	}
	v = hdr(req, "Sec-WebSocket-Key");
	if (!v || strlen(v) > 60)
		goto refuse;
	snprintf(key, sizeof key, "%s258EAFA5-E914-47DA-95CA-C5AB0DC85B11", v);
	EVP_Digest(key, strlen(key), sha, NULL, EVP_sha1(), NULL);
	b64(sha, 20, acc);
	snprintf(req, sizeof req,
		 "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n"
		 "Sec-WebSocket-Protocol: %s\r\n\r\n",
		 acc, proto);
	if (ep_write_all(&ws, req, strlen(req)))
		return 0;
	return kind;
refuse:
	say(LOG_NOTICE, "WebSocket refused: wrong host, origin or protocol");
	http_answer("403 Forbidden", "text/plain", "wrong host, origin or protocol\n");
	return 0;
}

/* The first message: the login, as text. Blocking, under the socket time-out. */
static int ws_first(char *out, size_t max)
{
	int op = 0, r;
	for (;;) {
		r = ws_next(&op);
		if (r < 0)
			return -1;
		if (r > 0) {
			if (op != 1 || msg.len >= max)
				return -1;
			memcpy(out, buf_data(&msg), msg.len);
			out[msg.len] = 0;
			msg_done();
			return 0;
		}
		if (ws.eof)
			return -1;
		ep_flush(&ws);
		{
			unsigned char tmp[1024];
			int k = ws.ssl ? SSL_read(ws.ssl, tmp, sizeof tmp) : (int)read(ws.fd, tmp, sizeof tmp);
			if (k <= 0)
				return -1;
			buf_add(&ws.in, tmp, (size_t)k);
		}
	}
}

static void ws_end(const char *reason, int retry)
{
	char m[96];
	snprintf(m, sizeof m, "{\"t\":\"end\",\"reason\":\"%s\",\"retry\":%s}", reason, retry ? "true" : "false");
	ws_text(m);
}

/* ------------------------------------------------------------------ console */

static struct ep cmd = {"command", -1, NULL, {0}, {0}, 0, 0, 0, 0}, vid = {"video", -1, NULL, {0}, {0}, 0, 0, 0, 0};

static void beef(unsigned type, const unsigned char *payload, size_t n)
{
	unsigned char h[8];
	memcpy(h, "BEEF", 4);
	put16(h + 4, type);
	put16(h + 6, (unsigned)(8 + n));
	buf_add(&cmd.out, h, 8);
	buf_add(&cmd.out, payload, n);
}

static void beef8(unsigned type, unsigned char b0, unsigned char b1)
{
	unsigned char p[8] = {b0, b1, 0, 0, 0, 0, 0, 0};
	beef(type, p, 8);
}

static unsigned char keys[32]; /* usages held down by the page */
static unsigned buttons, mouse_x, mouse_y, relative_used;
static char server_id[64];
static size_t server_id_len;

/* Video acks: sent once the message that needs one has left for the browser. */
struct ack {
	uint64_t at;
	struct ep *on;
};
static struct ack acks[4096];
static unsigned ack_head, ack_tail;

static void video_ack_to(struct ep *on)
{
	static const unsigned char a[16] = {'B', 'E', 'E', 'F', 0, 0, 0, 16, 1, 0, 0, 0, 0, 0, 0, 0};
	buf_add(&on->out, a, 16);
}

static void video_to_page(const unsigned char *m, size_t n, struct ep *from)
{
	unsigned t = m[5];
	int needs = (t >= 0x80 && t <= 0x83) || t == 0x8a || t == 0x85 || (t == 0x86 && n > 16 && (m[16] & 1));
	ws_frame(2, m, n);
	if (needs) {
		if (ack_head - ack_tail >= 4096)
			video_ack_to(from); /* far more than the 1 MiB queued allows */
		else {
			acks[ack_head % 4096].at = ws.out.total + ws.out.len;
			acks[ack_head % 4096].on = from;
			ack_head++;
		}
	}
}

static void acks_due(void)
{
	while (ack_tail != ack_head && ws.out.total >= acks[ack_tail % 4096].at) {
		video_ack_to(acks[ack_tail % 4096].on);
		ack_tail++;
	}
}

static const char *END_REASON[] = {"error", "admin", "reboot", "local", "upgrade", "last", "exclusive", "idle"};

/* Messages of the command channel. Returns 0, or -1 when the session ends. */
static int from_command(void)
{
	while (cmd.in.len >= 8) {
		unsigned char *m = buf_data(&cmd.in);
		unsigned type = be16(m + 4), len = be16(m + 6);
		const unsigned char *p = m + 8;
		char t[200];
		if (memcmp(m, "BEEF", 4) || len < 8)
			return -1;
		if (cmd.in.len < len)
			return 0;
		switch (type) {
		case 0x8100:
			if (len >= 9) {
				snprintf(t, sizeof t, "{\"t\":\"leds\",\"num\":%s,\"caps\":%s,\"scroll\":%s}", p[0] & 2 ? "true" : "false",
					 p[0] & 4 ? "true" : "false", p[0] & 1 ? "true" : "false");
				ws_text(t);
			}
			break;
		case 0x8201:
			beef8(0x0301, 0, 0);
			break;
		case 0x8301:
			ws_end(len >= 9 && p[0] >= 1 && p[0] <= 7 ? END_REASON[p[0]] : "error", 0);
			say(LOG_INFO, "the console server ends the session (%u)", len >= 9 ? p[0] : 0);
			return -1;
		case 0x8430:
		case 0x8432: {
			unsigned o = type == 0x8430 ? 2 : 0, idl;
			if (type == 0x8430 && (len < 10 || !be16(p)))
				break;
			if (len < 8 + o + 2)
				break;
			idl = be16(p + o);
			if (idl < sizeof server_id && len >= 8 + o + 2 + idl + 2) {
				memcpy(server_id, p + o + 2, idl);
				server_id_len = idl;
				snprintf(t, sizeof t, "{\"t\":\"power\",\"state\":%u}", be16(p + o + 2 + idl) & 3);
				ws_text(t);
			}
			break;
		}
		case 0x8431:
			if (len >= 10 && be16(p) < sizeof server_id && len >= 10 + be16(p)) {
				server_id_len = be16(p);
				memcpy(server_id, p + 2, server_id_len);
			}
			break;
		case 0x8434:
			if (len >= 8 + 64) {
				char u[33], w[33];
				memcpy(u, p, 32);
				u[32] = 0;
				memcpy(w, p + 32, 32);
				w[32] = 0;
				for (char *c = u; *c; c++)
					if (*c < 0x21 || *c > 0x7e || *c == '"' || *c == '\\')
						*c = '?';
				for (char *c = w; *c; c++)
					if (*c < 0x21 || *c > 0x7e || *c == '"' || *c == '\\')
						*c = '?';
				snprintf(t, sizeof t, "{\"t\":\"vm\",\"user\":\"%s\",\"password\":\"%s\"}", u, w);
				ws_text(t);
				OPENSSL_cleanse(t, sizeof t);
				OPENSSL_cleanse(w, sizeof w);
			}
			break;
		case 0x8401:
			if (len >= 11) {
				char u[64];
				size_t k = 0;
				for (unsigned i = 3; i < len - 8 && k + 1 < sizeof u; i++)
					if (p[i] >= 0x20 && p[i] < 0x7f && p[i] != '"' && p[i] != '\\')
						u[k++] = (char)p[i];
				u[k] = 0;
				snprintf(t, sizeof t, "{\"t\":\"share\",\"id\":%u,\"user\":\"%s\"}", be16(p), u);
				ws_text(t);
			}
			break;
		case 0x8304:
			ws_text("{\"t\":\"share\",\"id\":-1}");
			break;
		default:
			if ((type & 0xff00) == 0x8600) {
				/* video on the command channel: given to the page as a video message */
				m[4] = 0;
				m[5] = 0x80 | (type & 0xff);
				video_to_page(m, len, &cmd);
			}
			break;
		}
		buf_eat(&cmd.in, len);
	}
	return 0;
}

static int from_video(void)
{
	while (vid.in.len >= 8) {
		unsigned char *m = buf_data(&vid.in);
		unsigned len = be16(m + 6);
		if (len < 8)
			return -1;
		if (vid.in.len < len)
			return 0;
		if (m[5] == 0x84) {
			beef8(0x030e, 1, 1);
			{
				unsigned char a[8] = {4, 0, 3, 0, 0, 0, 0, 0}; /* 1024 x 768, as the original */
				beef(0x0302, a, 8);
			}
			beef8(0x0304, 0, 0);
		}
		video_to_page(m, len, &vid);
		buf_eat(&vid.in, len);
	}
	return 0;
}

static void key(unsigned usage, int down)
{
	unsigned char p[8] = {0, (unsigned char)!down, (unsigned char)(usage >> 8), (unsigned char)usage, 0, 0, 0, 0};
	if (usage < 256) {
		if (down)
			keys[usage >> 3] |= (unsigned char)(1 << (usage & 7));
		else
			keys[usage >> 3] &= (unsigned char)~(1 << (usage & 7));
	}
	beef(0x0200, p, 8);
}

static void release_all(void)
{
	for (unsigned u = 0; u < 256; u++)
		if (keys[u >> 3] & (1 << (u & 7)))
			key(u, 0);
	if (buttons) {
		unsigned char p[8] = {0, 0, 0, 0, 0, 0, 0, 0};
		if (!relative_used) {
			put16(p + 2, mouse_x);
			put16(p + 4, mouse_y);
		}
		beef(relative_used ? 0x0209 : 0x0201, p, 8);
		buttons = 0;
	}
}

/* Input from the page, at the exact lengths of docs/console.md. */
static int from_page(const unsigned char *b, size_t n, int view_only)
{
	unsigned char p[8] = {0};
	if (!n)
		return -1;
	if (view_only && (b[0] <= 4 || b[0] == 6 || b[0] == 7 || b[0] == 9))
		return 0; /* input is refused: ignored, the page knows */
	switch (b[0]) {
	case 1:
		if (n != 4)
			return -1;
		key(be16(b + 2), b[1] != 0);
		return 0;
	case 2:
	case 3:
		if (n != 7)
			return -1;
		p[1] = b[1] & 7;
		memcpy(p + 2, b + 2, 4);
		p[6] = (b[6] & 0x80) ? 0xff : 0; /* wheel: signed byte to signed 16 bits */
		p[7] = b[6];
		buttons = b[1] & 7;
		if (b[0] == 2) {
			mouse_x = be16(b + 2);
			mouse_y = be16(b + 4);
		} else
			relative_used = 1;
		beef(b[0] == 2 ? 0x0201 : 0x0209, p, 8);
		return 0;
	case 4:
		if (n != 2)
			return -1;
		beef8(0x0208, b[1] ? 1 : 0, 0);
		return 0;
	case 5:
		if (n != 1)
			return -1;
		beef8(0x0301, 0, 0);
		return 0;
	case 6:
		if (n != 1)
			return -1;
		release_all();
		return 0;
	case 7:
		if (n != 1)
			return -1;
		beef8(0x0202, 0, 0);
		return 0;
	case 8: /* credentials for virtual media */
		if (n != 1)
			return -1;
		{
			unsigned char q[8] = {0, 0, 0, 0x1e, 0, 0, 0, 0};
			beef(0x0427, q, 8);
		}
		return 0;
	case 9: /* power: 1 on, 2 off, 3 cycle, 4 reset, 5 graceful shutdown */
		if (n != 2 || b[1] < 1 || b[1] > 5)
			return -1;
		if (!server_id_len) {
			ws_text("{\"t\":\"power\",\"error\":true}");
			return 0;
		}
		{
			unsigned char q[2 + sizeof server_id + 1];
			put16(q, (unsigned)server_id_len);
			memcpy(q + 2, server_id, server_id_len);
			q[2 + server_id_len] = b[1];
			beef(0x0424, q, 3 + server_id_len);
			say(LOG_INFO, "power action %u asked", b[1]);
		}
		return 0;
	case 10: /* answer to a sharing request: 1 reject, 2 approve, 3 view only */
		if (n != 4 || b[1] < 1 || b[1] > 3)
			return -1;
		p[0] = b[1];
		p[2] = b[2];
		p[3] = b[3];
		beef(0x0413, p, 8);
		return 0;
	}
	return -1;
}

static int pump(struct ep **eps, int k, int timeout_ms, const short *want)
{
	struct pollfd pf[3];
	for (int i = 0; i < k; i++) {
		pf[i].fd = eps[i]->fd;
		pf[i].events = ep_events(eps[i], want[i]);
		pf[i].revents = 0;
	}
	return poll(pf, (nfds_t)k, timeout_ms);
}

static void console_session(SSL_CTX *cctx, const char *login, size_t ln)
{
	char user[100], pass[100];
	unsigned char m[217], r[8], *p;
	uint32_t random32, session;
	int port = kvm_port(), view_only = 0, share = json_true(login, ln, "share");
	uint64_t last_keep;
	unsigned len;
	if (json_str(login, ln, "user", user, sizeof user) || json_str(login, ln, "passwd", pass, sizeof pass) || strlen(user) > 96 ||
	    strlen(pass) > 96) {
		ws_end("error", 0);
		return;
	}
	if (apcp_open(&cmd, cctx, port, 3, 5)) {
		ws_end("error", 1);
		return;
	}
	memcpy(m, "BEEF", 4);
	put16(m + 4, 0x0102);
	put16(m + 6, 217);
	memset(m + 8, 0, 209);
	m[8] = (unsigned char)strlen(user);
	memcpy(m + 9, user, strlen(user));
	m[105] = (unsigned char)strlen(pass);
	memcpy(m + 106, pass, strlen(pass));
	m[210] = 1; /* port; channel 0 */
	RAND_bytes((unsigned char *)&random32, 4);
	random32 %= 10000000;
	put32(m + 212, random32);
	m[216] = (unsigned char)share;
	OPENSSL_cleanse(pass, sizeof pass);
	if (ep_write_all(&cmd, m, 217)) {
		ws_end("error", 1);
		return;
	}
	OPENSSL_cleanse(m, sizeof m);
	/* the answer: messages other than the login answer may come first */
	for (;;) {
		if (ep_read_exact(&cmd, r, 8) || memcmp(r, "BEEF", 4) || be16(r + 6) < 8) {
			say(LOG_ERR, "no login answer from the console server");
			ws_end("error", 1);
			return;
		}
		len = be16(r + 6) - 8;
		p = malloc(len + 1);
		if (!p || ep_read_exact(&cmd, p, len)) {
			ws_end("error", 1);
			return;
		}
		if (be16(r + 4) == 0x8305 || be16(r + 4) == 0x8300)
			break;
		free(p);
	}
	{
		int v2 = be16(r + 4) == 0x8305;
		unsigned status = len ? p[0] : 99, flags = v2 ? (len >= 10 ? be16(p + 8) : 0) : (len >= 4 ? p[3] : 0);
		session = len >= 8 ? be32(p + 4) : 0;
		free(p);
		if (status) {
			const char *why = status == 1 || status == 2 ? "login" : status == 3 ? "denied" : status == 4 || status == 12 || status == 8 ? "busy"
					  : status == 15 || status == 16 ? "denied" : "error";
			say(LOG_NOTICE, "console login refused, status %u", status);
			ws_end(why, 0);
			return;
		}
		view_only = (flags & 0x60) == 0x60;
		if (flags & 1)
			say(LOG_INFO, "video comes on the command channel");
		ws_text("{\"t\":\"hello\",\"v\":1,\"name\":\"\"}");
		if (view_only)
			ws_text("{\"t\":\"view_only\",\"on\":true}");
		if (!(flags & 1)) {
			unsigned char a[16] = {0, 0, 0, 0, 1, 1, 0, 16};
			put32(a + 8, random32);
			put32(a + 12, session);
			if (apcp_open(&vid, cctx, port, 4, 5) || ep_write_all(&vid, a, 16)) {
				ws_end("error", 1);
				return;
			}
		} else {
			beef8(0x030e, 1, 1);
			{
				unsigned char a[8] = {4, 0, 3, 0, 0, 0, 0, 0};
				beef(0x0302, a, 8);
			}
			beef8(0x0304, 0, 0);
		}
	}
	say(LOG_INFO, "console session open%s", view_only ? ", view only" : "");
	beef8(0x0400, 0, 0);
	beef8(0x0420, 0, 0);
	last_keep = now_ms();
	set_nonblock(ws.fd, 1);
	set_nonblock(cmd.fd, 1);
	if (vid.fd >= 0)
		set_nonblock(vid.fd, 1);
	for (;;) {
		struct ep *eps[3] = {&ws, &cmd, &vid};
		short want[3];
		int k = vid.fd >= 0 ? 3 : 2, op;
		/* the browser sets the pace of the video */
		int room = ws.out.len < (1u << 20);
		ep_read(&ws, 4096);
		ep_read(&cmd, ws.out.len < (2u << 20) ? 65536 + 8 : 0);
		if (vid.fd >= 0)
			ep_read(&vid, room ? 65536 + 8 : 0);
		for (;;) {
			int r2 = ws_next(&op);
			if (r2 < 0) {
				say(LOG_NOTICE, "bad WebSocket frame from the page");
				goto out;
			}
			if (!r2)
				break;
			if (op != 2 || from_page(buf_data(&msg), msg.len, view_only)) {
				say(LOG_NOTICE, "message refused from the page");
				msg_done();
				goto out;
			}
			msg_done();
		}
		if (from_command() || from_video())
			goto out_flush;
		if (now_ms() - last_keep >= 10000) {
			beef8(0x0400, 0, 0);
			beef8(0x0420, 0, 0);
			last_keep = now_ms();
		}
		ep_flush(&ws);
		acks_due();
		ep_flush(&cmd);
		if (vid.fd >= 0)
			ep_flush(&vid);
		if (ws.eof || ws.err || !ws_alive()) {
			say(LOG_INFO, "the page closed");
			goto out;
		}
		if (cmd.eof || cmd.err || (vid.fd >= 0 && (vid.eof || vid.err))) {
			say(LOG_INFO, "the console server closed the connection");
			ws_end("error", 1);
			goto out_flush;
		}
		want[0] = 1;
		want[1] = ws.out.len < (2u << 20);
		want[2] = room;
		if (pump(eps, k, 1000, want) < 0 && errno != EINTR)
			goto out;
	}
out_flush:
	/* what is queued for the page (an end message) */
	set_nonblock(ws.fd, 0);
	ep_flush(&ws);
out:
	release_all();
	set_nonblock(cmd.fd, 0);
	ep_flush(&cmd);
	say(LOG_INFO, "console session closed");
}

/* ------------------------------------------------------------------ virtual media */

static struct ep vm = {"media", -1, NULL, {0}, {0}, 0, 0, 0, 0};

#define AVMP_MAX (1u << 20)

static int media_type_ok(unsigned t)
{
	/* GET_VDISK_INFO, VDISK_REQUEST, VDISK_REQUEST2, VDISK_RELEASE, VDISK_READ_DATA, HEARTBEAT,
	 * CLIENT_STATUS, USB_RESET */
	return t == 512 || t == 528 || t == 529 || t == 544 || t == 768 || t == 1024 || t == 1040 || t == 1056;
}

static void media_session(SSL_CTX *cctx, const char *login, size_t ln)
{
	char user[100], pass[100];
	unsigned char m[153];
	int port = kvm_port(), op;
	uint64_t last_out;
	if (json_str(login, ln, "user", user, sizeof user) || json_str(login, ln, "password", pass, sizeof pass) || strlen(user) > 96 ||
	    strlen(pass) > 32) {
		ws_end("error", 0);
		return;
	}
	if (apcp_open(&vm, cctx, port, 2, 1)) {
		ws_end("error", 1);
		return;
	}
	memset(m, 0, sizeof m);
	memcpy(m, "AVMP", 4);
	put32(m + 4, 153);
	put16(m + 8, 256);
	m[12] = (unsigned char)strlen(user);
	memcpy(m + 13, user, strlen(user));
	memcpy(m + 109, pass, strlen(pass));
	OPENSSL_cleanse(pass, sizeof pass);
	if (ep_write_all(&vm, m, 153)) {
		ws_end("error", 1);
		return;
	}
	OPENSSL_cleanse(m, sizeof m);
	say(LOG_INFO, "media session open");
	ws_text("{\"t\":\"hello\",\"v\":1}");
	last_out = now_ms();
	set_nonblock(ws.fd, 1);
	set_nonblock(vm.fd, 1);
	for (;;) {
		struct ep *eps[2] = {&ws, &vm};
		short want[2];
		int r;
		ep_read(&ws, vm.out.len < AVMP_MAX ? AVMP_MAX + 64 : 0);
		ep_read(&vm, ws.out.len < AVMP_MAX ? AVMP_MAX + 16 : 0);
		while ((r = ws_next(&op)) > 0) {
			unsigned char *b = buf_data(&msg);
			if (op != 2 || msg.len < 12 || memcmp(b, "AVMP", 4) || be32(b + 4) != msg.len || !media_type_ok(be16(b + 8))) {
				say(LOG_NOTICE, "packet refused from the page");
				goto out;
			}
			buf_add(&vm.out, b, msg.len);
			msg_done();
			last_out = now_ms();
		}
		if (r < 0) {
			say(LOG_NOTICE, "bad WebSocket frame from the page");
			goto out;
		}
		while (vm.in.len >= 10) {
			unsigned char *b = buf_data(&vm.in);
			uint32_t len = be32(b + 4);
			if (memcmp(b, "AVMP", 4) || len < 10 || len > AVMP_MAX + 32) {
				say(LOG_ERR, "bad packet from the media server");
				ws_end("error", 1);
				goto out_flush;
			}
			if (vm.in.len < len)
				break;
			ws_frame(2, b, len);
			buf_eat(&vm.in, len);
		}
		/* heartbeat when nothing was sent for 10 s, even if the page's timers sleep */
		if (now_ms() - last_out >= 10000) {
			unsigned char hb[12] = {'A', 'V', 'M', 'P', 0, 0, 0, 12, 4, 0, 0, 0};
			buf_add(&vm.out, hb, 12);
			last_out = now_ms();
		}
		ep_flush(&ws);
		ep_flush(&vm);
		if (ws.eof || ws.err || !ws_alive()) {
			say(LOG_INFO, "the page closed");
			goto out;
		}
		if (vm.eof || vm.err) {
			say(LOG_INFO, "the media server closed the connection");
			ws_end("error", 1);
			goto out_flush;
		}
		want[0] = vm.out.len < AVMP_MAX;
		want[1] = ws.out.len < AVMP_MAX;
		if (pump(eps, 2, 1000, want) < 0 && errno != EINTR)
			goto out;
	}
out_flush:
	set_nonblock(ws.fd, 0);
	ep_flush(&ws);
out:
	/* the drives are released by the server when the connection ends */
	say(LOG_INFO, "media session closed");
}

/* ------------------------------------------------------------------ Dell's settings, our port */

static int truthy(const char *v)
{
	return !strcmp(v, "true") || !strcmp(v, "1");
}

/* Before TLS: the virtual console enabled in Dell's settings, and the client inside Dell's IP range
 * filter when it is on (Dell applies it with iptables too; this holds if the rules are lost). The
 * command prints: console-enabled range-enabled range-address range-mask. */
static int peer_allowed(int fd)
{
	char b[256], kvm[16], en[16], addr[64] = "", mask[64] = "";
	struct sockaddr_storage ss;
	socklen_t sl = sizeof ss;
	struct in_addr a, m;
	uint32_t ip = 0;
	int v4 = 0, lo = 0;
	if (!opt_policy_cmd)
		return 1;
	if (cmd_out(opt_policy_cmd, b, sizeof b) <= 0 || sscanf(b, "%15s %15s %63s %63s", kvm, en, addr, mask) < 2) {
		say(LOG_WARNING, "Dell's settings not read: connection refused");
		return 0;
	}
	if (!truthy(kvm)) {
		say(LOG_NOTICE, "the virtual console is disabled: connection refused");
		return 0;
	}
	if (!truthy(en))
		return 1;
	if (getpeername(fd, (struct sockaddr *)&ss, &sl))
		return 0;
	if (ss.ss_family == AF_INET) {
		ip = ntohl(((struct sockaddr_in *)&ss)->sin_addr.s_addr);
		v4 = 1;
	} else if (ss.ss_family == AF_INET6) {
		const struct in6_addr *x = &((struct sockaddr_in6 *)&ss)->sin6_addr;
		if (IN6_IS_ADDR_V4MAPPED(x)) {
			ip = be32(x->s6_addr + 12);
			v4 = 1;
		} else
			lo = IN6_IS_ADDR_LOOPBACK(x);
	}
	if (v4)
		lo = ip >> 24 == 127;
	if (lo)
		return 1;
	if (v4 && inet_pton(AF_INET, addr, &a) == 1 && inet_pton(AF_INET, mask, &m) == 1 &&
	    (ip & ntohl(m.s_addr)) == (ntohl(a.s_addr) & ntohl(m.s_addr)))
		return 1;
	say(LOG_NOTICE, "client outside the IP range filter: connection refused");
	return 0;
}

/* The ports of Dell's services (web, SSH, Telnet, console, remote syslog), which ours must not take. */
static int dell_ports(int *p, int max)
{
	char b[256], *s = b, *e;
	int n = 0;
	if (!opt_dell_ports_cmd || cmd_out(opt_dell_ports_cmd, b, sizeof b) <= 0)
		return 0;
	while (n < max) {
		long v = strtol(s, &e, 10);
		if (e == s)
			break;
		if (v > 0 && v < 65536)
			p[n++] = (int)v;
		s = e;
	}
	return n;
}

static int in_list(int v, const int *p, int n)
{
	for (int i = 0; i < n; i++)
		if (p[i] == v)
			return 1;
	return 0;
}

static int port_file_read(void)
{
	FILE *f;
	int p = 0;
	if (!opt_port_file || !(f = fopen(opt_port_file, "r")))
		return default_port;
	if (fscanf(f, "%d", &p) != 1 || p < 1 || p > 65535) {
		say(LOG_WARNING, "%s does not hold a port: %d used", opt_port_file, default_port);
		p = default_port;
	}
	fclose(f);
	return p;
}

/* A small file, replaced whole (written aside, then renamed). */
static int file_put(const char *path, const char *text, int sync)
{
	char tmp[600];
	FILE *f;
	int bad;
	snprintf(tmp, sizeof tmp, "%s.new", path);
	f = fopen(tmp, "w");
	if (!f)
		return -1;
	bad = fputs(text, f) < 0;
	bad |= fflush(f) != 0;
	if (sync)
		bad |= fsync(fileno(f)) != 0;
	bad |= fclose(f) != 0;
	if (bad || rename(tmp, path)) {
		unlink(tmp);
		return -1;
	}
	return 0;
}

/* The port in use, for the web pages: Dell's (functions.js) and ours read it as a static file. */
static void status_write(void)
{
	char t[96];
	if (!opt_status_file)
		return;
	snprintf(t, sizeof t, "{\"port\":%d,\"configured\":%d}\n", cur_port, conf_port);
	if (file_put(opt_status_file, t, 0))
		say(LOG_WARNING, "cannot write %s", opt_status_file);
}

static int listen_on(const char *spec);

static int bind_port(int port)
{
	char spec[160];
	int fd;
	if (*listen_host) {
		snprintf(spec, sizeof spec, "%s:%d", listen_host, port);
		return listen_on(spec);
	}
	snprintf(spec, sizeof spec, "[::]:%d", port);
	fd = listen_on(spec);
	if (fd < 0) {
		snprintf(spec, sizeof spec, "0.0.0.0:%d", port); /* a kernel without IPv6 */
		fd = listen_on(spec);
	}
	return fd;
}

/* Listen on the first port from the configured one that is free and none of Dell's. The current
 * one is kept when it comes first. Called at start, when the setting changes, and every 15 s: a
 * Dell port set to ours (RACADM knows nothing of it) makes the relay move, and it comes back to the
 * configured port when that is free again. */
/* A service of Dell's set to the relay's port (RACADM) was restarted by Dell while the relay held the
 * port, and failed: once the port is left, the command (--moved-cmd PORT) starts it again. */
static void moved_hook(int port)
{
	char c[600];
	pid_t pid;
	if (!opt_moved_cmd)
		return;
	snprintf(c, sizeof c, "%s %d", opt_moved_cmd, port);
	/* twice, so that the command is no child of ours (the children are counted) */
	pid = fork();
	if (pid == 0) {
		setsid();
		if (fork() == 0) {
			execl("/bin/sh", "sh", "-c", c, (char *)NULL);
			_exit(127);
		}
		_exit(0);
	}
	if (pid > 0)
		waitpid(pid, NULL, 0);
}

static int choose(int *fd)
{
	int d[16], n = dell_ports(d, 16), p = conf_port;
	for (int i = 0; i < 200; i++, p = p >= 65535 ? 1024 : p + 1) {
		int nfd, left;
		if (in_list(p, d, n))
			continue;
		if (*fd >= 0 && p == cur_port)
			return 0;
		nfd = bind_port(p);
		if (nfd < 0)
			continue;
		left = *fd >= 0 && in_list(cur_port, d, n) ? cur_port : 0;
		if (*fd >= 0)
			close(*fd);
		*fd = nfd;
		cur_port = p;
		if (left) {
			say(LOG_WARNING, "port %d is now a port of Dell's: left to it", left);
			moved_hook(left);
		}
		if (p != conf_port)
			say(LOG_WARNING, "port %d is taken or is a port of Dell's: listening on %d", conf_port, p);
		else
			say(LOG_INFO, "listening on port %d", p);
		status_write();
		return 0;
	}
	return -1;
}

/* Does Dell's web server say that this session may configure the iDRAC? userpriv.jsesp, a page of
 * Dell's, prints the rights of the session that asks for it (or sends to the login page). */
static int may_configure(void)
{
	char req[256], resp[16384];
	size_t n = 0;
	int ok = 0;
	struct ep e = {"web server", -1, NULL, {0}, {0}, 0, 0, 0, 0};
	SSL_CTX *c;
	if (!*session_id)
		return 0;
	c = client_ctx();
	if (!c)
		return 0;
	e.fd = tcp_connect("127.0.0.1", cmd_port(opt_web_port_cmd, 443, "web"));
	if (e.fd >= 0) {
		e.ssl = SSL_new(c);
		SSL_set_fd(e.ssl, e.fd);
		snprintf(req, sizeof req, "GET /userpriv.jsesp HTTP/1.0\r\nHost: 127.0.0.1\r\nCookie: _appwebSessionId_=%s\r\n\r\n", session_id);
		if (SSL_connect(e.ssl) == 1 && !ep_write_all(&e, req, strlen(req))) {
			int k;
			while (n + 1 < sizeof resp && (k = SSL_read(e.ssl, resp + n, (int)(sizeof resp - 1 - n))) > 0)
				n += (size_t)k;
			resp[n] = 0;
			ok = !strncmp(resp, "HTTP/1.", 7) && !strncmp(resp + 8, " 200", 4) && strstr(resp, "CAN_LOGIN      = true;") &&
			     strstr(resp, "CAN_CFG_IDRAC  = true;");
		}
	}
	ep_close(&e);
	SSL_CTX_free(c);
	return ok;
}

static void config_answer(int port, const char *error)
{
	char m[96];
	if (error)
		snprintf(m, sizeof m, "{\"t\":\"port\",\"error\":\"%s\"}", error);
	else
		snprintf(m, sizeof m, "{\"t\":\"port\",\"ok\":true,\"port\":%d}", port);
	ws_text(m);
}

/* {"t":"port","port":N}: the new port, written in the file, and the listening process told. */
static void config_session(const char *m, size_t n)
{
	char t[16];
	const char *v = memmem(m, n, "\"port\":", 7);
	long port = v ? strtol(v + 7, NULL, 10) : 0;
	int d[16], nd, fd;
	if (json_str(m, n, "t", t, sizeof t) || strcmp(t, "port") || port < 1 || port > 65535)
		return config_answer(0, "range");
	if (!may_configure()) {
		say(LOG_NOTICE, "port setting refused: no web session that may configure the iDRAC");
		return config_answer(0, "rights");
	}
	nd = dell_ports(d, 16);
	if (in_list((int)port, d, nd))
		return config_answer(0, "dell");
	if (port != cur_port) {
		fd = bind_port((int)port);
		if (fd < 0)
			return config_answer(0, "busy");
		close(fd);
	}
	{
		char text[16];
		snprintf(text, sizeof text, "%ld\n", port);
		if (file_put(opt_port_file, text, 1)) {
			say(LOG_ERR, "cannot write %s", opt_port_file);
			return config_answer(0, "write");
		}
	}
	say(LOG_NOTICE, "port set to %ld", port);
	config_answer((int)port, NULL);
	kill(getppid(), SIGHUP);
}

/* ------------------------------------------------------------------ one connection */

static void serve(int fd, SSL_CTX *sctx)
{
	SSL_CTX *cctx = client_ctx();
	char login[600], kindname[16];
	int kind;
	ws.fd = fd;
	set_timeouts(fd, 30);
	if (!cctx || !peer_allowed(fd))
		return;
	if (sctx) {
		ws.ssl = SSL_new(sctx);
		SSL_set_fd(ws.ssl, fd);
		if (SSL_accept(ws.ssl) != 1) {
			tls_errors("browser");
			say(LOG_DEBUG, "TLS from the browser failed");
			return;
		}
	}
	kind = ws_accept();
	if (!kind)
		return;
	ws_last_in = ws_last_ping = now_ms();
	ws_max = 600;
	if (ws_first(login, sizeof login)) {
		say(LOG_NOTICE, "no login message from the page");
		return;
	}
	if (kind == 3) {
		config_session(login, strlen(login));
	} else if (json_str(login, strlen(login), "t", kindname, sizeof kindname) || strcmp(kindname, "login")) {
		ws_end("error", 0);
	} else if (kind == 1) {
		ws_max = 64;
		console_session(cctx, login, strlen(login));
	} else {
		ws_max = AVMP_MAX + 32;
		media_session(cctx, login, strlen(login));
	}
	OPENSSL_cleanse(login, sizeof login);
	set_nonblock(ws.fd, 0);
	set_timeouts(ws.fd, 5);
	ws_frame(8, "\x03\xe8", 2);
	ep_flush(&ws);
	ep_close(&ws);
	ep_close(&cmd);
	ep_close(&vid);
	ep_close(&vm);
}

/* ------------------------------------------------------------------ listener */

static int listen_on(const char *spec)
{
	char host[128];
	const char *colon = strrchr(spec, ':');
	struct addrinfo hints, *res, *a;
	int fd = -1, one = 1;
	if (!colon || (size_t)(colon - spec) >= sizeof host)
		return -1;
	memcpy(host, spec, (size_t)(colon - spec));
	host[colon - spec] = 0;
	if (host[0] == '[') {
		memmove(host, host + 1, strlen(host));
		host[strlen(host) - 1] = 0;
	}
	memset(&hints, 0, sizeof hints);
	hints.ai_socktype = SOCK_STREAM;
	hints.ai_flags = AI_PASSIVE | AI_NUMERICHOST;
	if (getaddrinfo(*host ? host : NULL, colon + 1, &hints, &res))
		return -1;
	for (a = res; a; a = a->ai_next) {
		fd = socket(a->ai_family, a->ai_socktype, a->ai_protocol);
		if (fd < 0)
			continue;
		setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
		if (!bind(fd, a->ai_addr, a->ai_addrlen) && !listen(fd, 8))
			break;
		close(fd);
		fd = -1;
	}
	freeaddrinfo(res);
	return fd;
}

static int loopback(const char *spec)
{
	return !strncmp(spec, "127.", 4) || !strncmp(spec, "[::1]:", 6) || !strncmp(spec, "localhost:", 10);
}

static volatile sig_atomic_t hup;
static void on_hup(int sig)
{
	(void)sig;
	hup = 1;
}

/* once a minute at most */
static int hup_retry_log(void)
{
	static uint64_t t;
	if (now_ms() - t < 60000)
		return 0;
	t = now_ms();
	return 1;
}

static const char USAGE[] =
	"usage: idrac6-relay [options]\n"
	"  --listen ADDR:PORT   where the browser connects (default [::]:5901, then 0.0.0.0:5901)\n"
	"  --port-file FILE     the port setting (default 5901); written by the setting connection\n"
	"  --status-file FILE   where the port in use is written, as JSON, for the web pages\n"
	"  --dell-ports-cmd CMD command that prints the ports of Dell's services, never taken\n"
	"  --policy-cmd CMD     command that prints: console-enabled range-enabled address mask\n"
	"  --web-port-cmd CMD   command that prints the HTTPS port of the web server (default 443)\n"
	"  --moved-cmd CMD      run as CMD PORT when the relay leaves PORT to a service of Dell's\n"
	"  --cert FILE --key FILE  certificate and key in PEM (the iDRAC's web certificate)\n"
	"  --plain              no TLS; only with a loopback listen address (development)\n"
	"  --target HOST        the iDRAC whose console server is used (default 127.0.0.1)\n"
	"  --kvm-port N         its console port (default 5900)\n"
	"  --kvm-port-cmd CMD   command that prints the console port, run for each connection\n"
	"  --max N              connections at a time (default 4)\n"
	"  --syslog             log to syslog instead of standard error\n"
	"  -v                   more log\n";

int main(int argc, char **argv)
{
	int lfd, children = 0;
	SSL_CTX *sctx = NULL;
	struct sigaction sa;
	for (int i = 1; i < argc; i++) {
		const char *a = argv[i], *v = i + 1 < argc ? argv[i + 1] : NULL;
		if (!strcmp(a, "--plain"))
			opt_plain = 1;
		else if (!strcmp(a, "--syslog"))
			opt_syslog = 1;
		else if (!strcmp(a, "-v"))
			opt_verbose = 1;
		else if (!strcmp(a, "--version")) {
			printf("idrac6-relay %s, %s\n", VERSION, OpenSSL_version(OPENSSL_VERSION));
			return 0;
		} else if (v && !strcmp(a, "--listen"))
			opt_listen = v, i++;
		else if (v && !strcmp(a, "--cert"))
			opt_cert = v, i++;
		else if (v && !strcmp(a, "--key"))
			opt_key = v, i++;
		else if (v && !strcmp(a, "--target"))
			opt_target = v, i++;
		else if (v && !strcmp(a, "--kvm-port"))
			opt_kvm_port = atoi(v), i++;
		else if (v && !strcmp(a, "--kvm-port-cmd"))
			opt_port_cmd = v, i++;
		else if (v && !strcmp(a, "--max"))
			opt_max = atoi(v), i++;
		else if (v && !strcmp(a, "--port-file"))
			opt_port_file = v, i++;
		else if (v && !strcmp(a, "--status-file"))
			opt_status_file = v, i++;
		else if (v && !strcmp(a, "--dell-ports-cmd"))
			opt_dell_ports_cmd = v, i++;
		else if (v && !strcmp(a, "--policy-cmd"))
			opt_policy_cmd = v, i++;
		else if (v && !strcmp(a, "--web-port-cmd"))
			opt_web_port_cmd = v, i++;
		else if (v && !strcmp(a, "--moved-cmd"))
			opt_moved_cmd = v, i++;
		else {
			fputs(USAGE, stderr);
			return 2;
		}
	}
	if (opt_syslog)
		openlog("idrac6-relay", LOG_PID, LOG_DAEMON);
	if (opt_listen) {
		const char *colon = strrchr(opt_listen, ':');
		long p = colon ? strtol(colon + 1, NULL, 10) : 0;
		if (!colon || (size_t)(colon - opt_listen) >= sizeof listen_host || p < 1 || p > 65535) {
			fputs("--listen: ADDR:PORT\n", stderr);
			return 2;
		}
		memcpy(listen_host, opt_listen, (size_t)(colon - opt_listen));
		listen_host[colon - opt_listen] = 0;
		default_port = (int)p;
	}
	if (opt_plain ? !opt_listen || !loopback(opt_listen) : !opt_cert || !opt_key) {
		fputs(opt_plain ? "--plain needs a loopback --listen address\n" : "--cert and --key are needed\n", stderr);
		return 2;
	}
	memset(&sa, 0, sizeof sa);
	sa.sa_handler = SIG_IGN;
	sigaction(SIGPIPE, &sa, NULL);
	/* The pool of the kernel is empty at boot: wait here for it, not in a connection. */
	{
		unsigned char x[16];
		RAND_bytes(x, sizeof x);
	}
	if (!opt_plain) {
		/* checked once at start; each connection reads the files again (a new certificate) */
		sctx = server_ctx();
		if (!sctx)
			return 1;
		SSL_CTX_free(sctx);
		sctx = NULL;
	}
	sa.sa_handler = on_hup;
	sigaction(SIGHUP, &sa, NULL);
	conf_port = port_file_read();
	lfd = -1;
	if (choose(&lfd)) {
		say(LOG_ERR, "cannot listen from port %d on", conf_port);
		return 1;
	}
	say(LOG_INFO, "port %d, console server %s, %s", cur_port, opt_target, opt_plain ? "no TLS" : "TLS");
	for (uint64_t last = now_ms();;) {
		struct pollfd pf = {lfd, POLLIN, 0};
		int fd;
		pid_t pid;
		while (waitpid(-1, NULL, WNOHANG) > 0)
			children--;
		if (hup || now_ms() - last >= 15000) {
			if (hup) {
				hup = 0;
				conf_port = port_file_read();
				say(LOG_INFO, "port setting: %d", conf_port);
			}
			last = now_ms();
			if (choose(&lfd) && hup_retry_log())
				say(LOG_ERR, "no free port from %d on", conf_port);
			status_write();
			if (lfd < 0) {
				sleep(1);
				continue;
			}
			pf.fd = lfd;
		}
		if (poll(&pf, 1, 1000) <= 0)
			continue;
		fd = accept(lfd, NULL, NULL);
		if (fd < 0)
			continue;
		if (children >= opt_max) {
			say(LOG_NOTICE, "too many connections");
			close(fd);
			continue;
		}
		pid = fork();
		if (pid == 0) {
			close(lfd);
			if (!opt_plain) {
				sctx = server_ctx();
				if (!sctx)
					_exit(1);
			}
			serve(fd, sctx);
			_exit(0);
		}
		if (pid > 0)
			children++;
		close(fd);
	}
}
