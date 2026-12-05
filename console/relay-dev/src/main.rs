//! Development relay: replays a recording of the video channel to the console page over
//! the WebSocket format of docs/console.md, and prints the input it gets back. It only
//! listens on 127.0.0.1 and never opens a connection of its own.

mod http;
mod rec;
mod scene;

use idrac6_video::{Decoder, encode, rgba};
use std::io::{ErrorKind, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tungstenite::protocol::{Role, WebSocketConfig};
use tungstenite::{Message, WebSocket};

type Res<T> = Result<T, Box<dyn std::error::Error>>;

const USAGE: &str = "usage:
  relay-dev serve FILE.i6rec [--web DIR] [--port N] [--speed X] [--until MS] [--drop-after MS]
      replay the recording on http://127.0.0.1:8606/
      --until: only the first MS of the recording; --drop-after: cut the first connection
  relay-dev gen DIR
      write synthetic recordings, with the pictures they must give
  relay-dev picture FILE.i6rec OUT.rgba [--until MS]
      write the decoded picture: width and height (u32 little endian), then RGBA";

struct Opts {
    web: PathBuf,
    port: u16,
    speed: f64,
    until: u64,
    drop_after: Option<u64>,
}

fn main() -> Res<()> {
    let mut args = std::env::args().skip(1);
    let mut pos = Vec::new();
    let mut o = Opts { web: "web".into(), port: 8606, speed: 1.0, until: u64::MAX, drop_after: None };
    while let Some(a) = args.next() {
        if !a.starts_with("--") {
            pos.push(a);
            continue;
        }
        let v = args.next().ok_or(USAGE)?;
        match a.as_str() {
            "--web" => o.web = v.into(),
            "--port" => o.port = v.parse()?,
            "--speed" => o.speed = v.parse()?,
            "--until" => o.until = v.parse()?,
            "--drop-after" => o.drop_after = Some(v.parse()?),
            _ => return Err(USAGE.into()),
        }
    }
    match pos.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["serve", file] => serve(file, o),
        ["gen", dir] => scene::generate(Path::new(dir)),
        ["picture", file, out] => {
            let mut d = Decoder::new();
            for e in rec::read(Path::new(file))?.iter().filter(|e| e.ms <= o.until) {
                d.push(&e.data).map_err(|e| format!("{e:?}"))?;
            }
            let mut v = [d.fb.width as u32, d.fb.height as u32].map(u32::to_le_bytes).concat();
            v.extend(d.fb.pixels.iter().flat_map(|p| p.to_le_bytes()));
            std::fs::write(out, v)?;
            println!("{}x{}, {} errors, {:?}", d.fb.width, d.fb.height, d.errors, d.state);
            Ok(())
        }
        _ => Err(USAGE.into()),
    }
}

fn serve(file: &str, o: Opts) -> Res<()> {
    let mut entries = rec::read(Path::new(file))?;
    entries.retain(|e| e.ms <= o.until);
    let listener = TcpListener::bind(("127.0.0.1", o.port))?;
    println!("{} messages; http://127.0.0.1:{}/", entries.len(), o.port);
    let shared = Arc::new((entries, o, AtomicBool::new(false)));
    for stream in listener.incoming() {
        let shared = shared.clone();
        std::thread::spawn(move || {
            let (entries, o, dropped) = &*shared;
            let r = stream.map_err(Into::into).and_then(|s| match http::handle(s, &o.web, o.port)? {
                Some(ws) => replay(ws, entries, o, dropped),
                None => Ok(()),
            });
            if let Err(e) = r {
                say(&format!("connection: {e}"));
            }
        });
    }
    Ok(())
}

fn say(line: &str) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{line}").and_then(|_| out.flush());
}

fn replay(stream: TcpStream, entries: &[rec::Entry], o: &Opts, dropped: &AtomicBool) -> Res<()> {
    stream.set_nodelay(true)?;
    stream.set_read_timeout(Some(Duration::from_millis(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(10)))?;
    // Input messages are a few bytes.
    let cfg = WebSocketConfig::default().max_message_size(Some(64)).max_frame_size(Some(64));
    let mut ws = WebSocket::from_raw_socket(stream, Role::Server, Some(cfg));
    say("open");
    ws.send(Message::text(r#"{"t":"hello","v":1,"name":"Replay"}"#))?;
    let start = Instant::now();
    let mut next = 0;
    let mut screen = Decoder::new();
    let mut leds = 0u8;
    loop {
        let now = start.elapsed();
        if o.drop_after.is_some_and(|ms| now.as_millis() as u64 >= ms) && !dropped.swap(true, Ordering::SeqCst) {
            say("dropped on purpose");
            return Ok(());
        }
        let at = (now.as_millis() as f64 * o.speed) as u64;
        while let Some(e) = entries.get(next).filter(|e| e.ms <= at) {
            let _ = screen.push(&e.data);
            ws.send(Message::binary(e.data.clone()))?;
            next += 1;
            if next == entries.len() {
                say("end of recording");
            }
        }
        match ws.read() {
            Ok(Message::Binary(b)) => {
                say(&describe(&b));
                match b[..] {
                    [1, 1, 0, code @ (0x39 | 0x47 | 0x53)] => {
                        leds ^= match code {
                            0x53 => 1,
                            0x39 => 2,
                            _ => 4,
                        };
                        let on = |bit| leds & bit != 0;
                        let m = format!(r#"{{"t":"leds","num":{},"caps":{},"scroll":{}}}"#, on(1), on(2), on(4));
                        ws.send(Message::text(m))?;
                    }
                    [5] => refresh(&mut ws, &screen)?,
                    _ => {}
                }
            }
            Ok(Message::Close(_)) => {}
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {}
            Err(tungstenite::Error::ConnectionClosed) => {
                say("closed");
                return Ok(());
            }
            Err(e) => return Err(e.into()),
        }
    }
}

/// What a server does on Screen Refresh: a full picture.
fn refresh(ws: &mut WebSocket<TcpStream>, screen: &Decoder) -> Res<()> {
    let fb = &screen.fb;
    if fb.width == 0 {
        return Ok(());
    }
    let rgb: Vec<u32> = fb.pixels.iter().map(|&p| rgba(p) & 0xFF_FFFF).collect();
    let data = encode::encode_frame(&rgb, fb.width, encode::CHUNK).concat();
    for m in encode::dvc_messages(fb.width, fb.height, &data, encode::CHUNK) {
        ws.send(Message::binary(m))?;
    }
    Ok(())
}

fn describe(b: &[u8]) -> String {
    let u = |i: usize| u16::from_be_bytes([b[i], b[i + 1]]);
    match b {
        [1, down, ..] if b.len() == 4 => format!("key {} 0x{:02x}", if *down != 0 { "down" } else { "up" }, u(2)),
        [2, buttons, ..] if b.len() == 7 => format!("mouse abs {} {} buttons {buttons} wheel {}", u(2), u(4), b[6] as i8),
        [3, buttons, ..] if b.len() == 7 => {
            format!("mouse rel {} {} buttons {buttons} wheel {}", u(2) as i16, u(4) as i16, b[6] as i8)
        }
        [4, on] => format!("focus {on}"),
        [5] => "refresh".into(),
        [6] => "release all".into(),
        [7] => "mouse origin".into(),
        _ => format!("unknown {b:02x?}"),
    }
}
