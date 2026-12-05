/* Proof: a static OABI program serves HTTPS with a current OpenSSL. One connection at a time. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <openssl/ssl.h>
#include <openssl/err.h>

int main(int argc, char **argv)
{
    int s = socket(AF_INET, SOCK_STREAM, 0), one = 1, n = 0;
    struct sockaddr_in a;
    SSL_CTX *ctx = SSL_CTX_new(TLS_server_method());
    signal(SIGPIPE, SIG_IGN);
    if (argc < 4 || !ctx) return 1;
    SSL_CTX_set_min_proto_version(ctx, TLS1_2_VERSION);
    if (SSL_CTX_use_certificate_chain_file(ctx, argv[2]) != 1 ||
        SSL_CTX_use_PrivateKey_file(ctx, argv[3], SSL_FILETYPE_PEM) != 1) { ERR_print_errors_fp(stderr); return 1; }
    memset(&a, 0, sizeof a);
    a.sin_family = AF_INET; a.sin_port = htons(atoi(argv[1])); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
    if (bind(s, (struct sockaddr *)&a, sizeof a) || listen(s, 8)) { perror("listen"); return 1; }
    printf("ready: %s\n", OpenSSL_version(OPENSSL_VERSION)); fflush(stdout);
    for (;;) {
        char in[2048], body[256], out[512];
        int c = accept(s, NULL, NULL);
        SSL *ssl = SSL_new(ctx);
        SSL_set_fd(ssl, c);
        if (SSL_accept(ssl) == 1 && SSL_read(ssl, in, sizeof in) > 0) {
            snprintf(body, sizeof body, "%s %s, request %d\n", SSL_get_version(ssl), SSL_get_cipher(ssl), ++n);
            snprintf(out, sizeof out, "HTTP/1.1 200 OK\r\nContent-Length: %u\r\nConnection: close\r\n\r\n%s", (unsigned)strlen(body), body);
            SSL_write(ssl, out, strlen(out));
            SSL_shutdown(ssl);
        } else ERR_print_errors_fp(stderr);
        SSL_free(ssl); close(c);
    }
}
