//! Just enough HTTP: the page's files, and the WebSocket upgrade.

use crate::Res;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::time::Duration;
use tungstenite::handshake::derive_accept_key;

/// The same headers the real front should send.
const CSP: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: data:; \
    connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

/// Answers the request; Some(stream) when it became a WebSocket.
pub fn handle(mut s: TcpStream, web: &Path, port: u16) -> Res<Option<TcpStream>> {
    s.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut buf = Vec::new();
    while !buf.ends_with(b"\r\n\r\n") {
        let mut b = [0];
        if buf.len() > 16384 || s.read(&mut b)? == 0 {
            return Ok(None);
        }
        buf.push(b[0]);
    }
    let text = String::from_utf8_lossy(&buf).into_owned();
    let mut lines = text.split("\r\n");
    let mut first = lines.next().unwrap_or("").split(' ');
    let (method, target) = (first.next().unwrap_or(""), first.next().unwrap_or(""));
    let header = |name: &str| {
        text.split("\r\n").skip(1).find_map(|l| {
            let (k, v) = l.split_once(':')?;
            k.eq_ignore_ascii_case(name).then(|| v.trim().to_string())
        })
    };
    let path = target.split('?').next().unwrap_or("");
    let hosts = [format!("127.0.0.1:{port}"), format!("localhost:{port}")];
    // Neither a rebound name nor another site's page gets anything.
    if !header("host").is_some_and(|h| hosts.contains(&h)) {
        answer(&mut s, "403 Forbidden", "text/plain", b"wrong host")?;
        return Ok(None);
    }
    if method != "GET" {
        answer(&mut s, "405 Method Not Allowed", "text/plain", b"")?;
        return Ok(None);
    }
    if path == "/ws" {
        let origin_ok = header("origin").is_some_and(|v| hosts.iter().any(|h| v == format!("http://{h}")));
        let proto_ok = header("sec-websocket-protocol").is_some_and(|v| v == "idrac6-console.v1");
        let Some(key) = header("sec-websocket-key").filter(|_| origin_ok && proto_ok) else {
            answer(&mut s, "403 Forbidden", "text/plain", b"wrong origin or protocol")?;
            return Ok(None);
        };
        let accept = derive_accept_key(key.as_bytes());
        write!(
            s,
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
             Sec-WebSocket-Accept: {accept}\r\nSec-WebSocket-Protocol: idrac6-console.v1\r\n\r\n"
        )?;
        return Ok(Some(s));
    }
    let name = if path == "/" { "index.html" } else { &path[1..] };
    // Flat directory, plain names: nothing else is reachable.
    let plain = !name.starts_with('.') && name.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c));
    match std::fs::read(web.join(name)).ok().filter(|_| plain) {
        Some(body) => {
            let mime = match name.rsplit('.').next() {
                Some("html") => "text/html; charset=utf-8",
                Some("js") => "text/javascript; charset=utf-8",
                Some("css") => "text/css; charset=utf-8",
                Some("wasm") => "application/wasm",
                Some("svg") => "image/svg+xml",
                _ => "application/octet-stream",
            };
            answer(&mut s, "200 OK", mime, &body)?;
        }
        None => answer(&mut s, "404 Not Found", "text/plain", b"not found")?,
    }
    Ok(None)
}

fn answer(s: &mut TcpStream, status: &str, mime: &str, body: &[u8]) -> Res<()> {
    write!(
        s,
        "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: {CSP}\r\n\r\n",
        body.len()
    )?;
    s.write_all(body)?;
    Ok(())
}
