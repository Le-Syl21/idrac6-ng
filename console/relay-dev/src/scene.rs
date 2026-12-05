//! Synthetic recordings: a boot screen at 640x480, then a login screen and a picture at
//! 1024x768, in both codecs. Drawn here, with a 3x5 font made for it.

use crate::Res;
use crate::rec::{self, Entry};
use idrac6_video::{encode, rgba};
use std::path::Path;

const CHARS: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:-/()[]=_%#$>";
/// Five rows of three pixels, top row in the high bits.
#[rustfmt::skip]
const GLYPHS: [u16; 50] = [
    0b010101111101101, 0b110101110101110, 0b011100100100011, 0b110101101101110, 0b111100110100111, 0b111100110100100,
    0b011100101101011, 0b101101111101101, 0b111010010010111, 0b001001001101010, 0b101101110101101, 0b100100100100111,
    0b101111111101101, 0b110101101101101, 0b010101101101010, 0b110101110100100, 0b010101101110011, 0b110101110101101,
    0b011100010001110, 0b111010010010010, 0b101101101101111, 0b101101101101010, 0b101101111111101, 0b101101010101101,
    0b101101010010010, 0b111001010100111, 0b111101101101111, 0b010110010010111, 0b110001010100111, 0b110001010001110,
    0b101101111001001, 0b111100110001110, 0b011100111101111, 0b111001010010010, 0b111101111101111, 0b111101111001110,
    0b000000000000010, 0b000010000010000, 0b000000111000000, 0b001001010100100, 0b001010010010001, 0b100010010010100,
    0b110100100100110, 0b011001001001011, 0b000111000111000, 0b000000000000111, 0b101001010100101, 0b101111101111101,
    0b011110010011110, 0b100010001010100,
];

struct Pic {
    w: usize,
    h: usize,
    px: Vec<u32>,
}

impl Pic {
    fn new(w: usize, h: usize, c: u32) -> Self {
        Pic { w, h, px: vec![c; w * h] }
    }

    fn rect(&mut self, x: usize, y: usize, w: usize, h: usize, c: u32) {
        for row in y..(y + h).min(self.h) {
            self.px[row * self.w + x.min(self.w)..row * self.w + (x + w).min(self.w)].fill(c);
        }
    }

    /// 8x16 cells, glyphs of 6x10 pixels.
    fn text(&mut self, x: usize, y: usize, s: &str, c: u32) {
        for (n, ch) in s.chars().enumerate() {
            let Some(g) = CHARS.find(ch.to_ascii_uppercase()) else { continue };
            for bit in 0..15 {
                if GLYPHS[g] >> (14 - bit) & 1 != 0 {
                    self.rect(x + n * 8 + bit % 3 * 2, y + 3 + bit / 3 * 2, 2, 2, c);
                }
            }
        }
    }
}

fn boot(step: usize) -> Pic {
    let mut p = Pic::new(640, 480, 0);
    let (grey, white, blue) = (0xA8A8A8, 0xF8F8F8, 0x0000A8);
    p.rect(0, 0, 640, 24, blue);
    p.text(16, 4, "SYNTHETIC BOOT SCREEN  640X480", white);
    let lines =
        ["TEST STREAM FOR THE CONSOLE PAGE", "CPU 0: 4 CORES", "CPU 1: 4 CORES", "MEMORY TEST", "DISK 0: OK", "DISK 1: OK"];
    for (i, l) in lines.iter().enumerate().take(step + 1) {
        p.text(16, 48 + i * 24, l, grey);
    }
    p.rect(16, 400, 608, 24, grey);
    p.rect(18, 402, 604, 20, 0);
    p.rect(18, 402, 604 * step / 10, 20, 0x00A800);
    p.text(16, 440, &format!("{}%", step * 10), white);
    p
}

fn login(cursor: bool, typed: &str) -> Pic {
    let mut p = Pic::new(1024, 768, 0);
    p.text(16, 16, "SYNTHETIC LOGIN SCREEN  1024X768", 0xF8F8F8);
    for (i, c) in [0xF80000u32, 0x00F800, 0x0000F8, 0xF8F800, 0x00F8F8, 0xF800F8, 0xF8F8F8].into_iter().enumerate() {
        p.rect(16 + i * 64, 48, 56, 48, c);
    }
    p.text(16, 120, &format!("SERVER LOGIN: {typed}"), 0xA8A8A8);
    if cursor {
        p.rect(16 + (14 + typed.len()) * 8, 132, 8, 3, 0xA8A8A8);
    }
    p
}

fn scenery() -> Pic {
    let mut p = Pic::new(1024, 768, 0);
    for y in 0..768 {
        for x in 0..1024 {
            let (fx, fy) = (x as f32 / 1024.0, y as f32 / 768.0);
            let hill = 0.62 + 0.10 * (fx * 7.0).sin() + 0.05 * (fx * 17.0).cos();
            let c = if fy > hill {
                let k = (fy - hill) * 300.0;
                (30.0 + k * 0.2, 70.0 + k * 0.5, 50.0 + k * 0.1)
            } else {
                let k = fy / hill;
                (40.0 + 190.0 * k, 70.0 + 120.0 * k, 130.0 + 40.0 * k)
            };
            p.px[y * 1024 + x] = ((c.0 as u32) << 16 | (c.1 as u32) << 8 | c.2 as u32) & 0xF8F8F8;
        }
    }
    p.rect(64, 64, 352, 96, 0x182028);
    p.text(88, 104, "SYNTHETIC PICTURE  1024X768", 0xF8F8F8);
    p
}

pub fn generate(dir: &Path) -> Res<()> {
    std::fs::create_dir_all(dir)?;
    let mut shots: Vec<(u64, Pic)> = (0..=10).map(|i| (i as u64 * 200, boot(i))).collect();
    let name = "ROOT";
    for i in 0..=8 {
        shots.push((2500 + i as u64 * 150, login(i % 2 == 0, &name[..i.min(4)])));
    }
    shots.push((4000, scenery()));
    for codec in ["dvc", "aspeed"] {
        let mut out = vec![
            Entry { ms: 0, data: idrac6_video::proto::message(0x84, &[0; 8]) },
            Entry { ms: 2300, data: idrac6_video::proto::message(0x85, &[0; 8]) },
        ];
        let mut old: Option<&Pic> = None;
        for (ms, p) in &shots {
            let same = old.filter(|o| o.w == p.w);
            let msgs = match (codec, same) {
                ("dvc", Some(o)) => encode::dvc_messages(p.w, p.h, &encode::encode_delta(&o.px, &p.px), encode::CHUNK),
                ("dvc", None) => {
                    encode::dvc_messages(p.w, p.h, &encode::encode_frame(&p.px, p.w, 1 << 30).concat(), encode::CHUNK)
                }
                _ => encode::aspeed_messages(
                    p.w,
                    p.h,
                    &encode::encode_aspeed(&p.px, p.w, p.h, same.map(|o| &o.px[..])),
                    encode::CHUNK,
                ),
            };
            out.extend(msgs.into_iter().map(|data| Entry { ms: *ms, data }));
            old = Some(p);
        }
        out.sort_by_key(|e| e.ms);
        std::fs::write(dir.join(format!("{codec}.i6rec")), rec::write(&out))?;
        println!("{codec}.i6rec: {} messages", out.len());
    }
    // What DVC must give, straight from the drawing.
    for (name, ms) in [("boot", 2000), ("login", 3700), ("picture", 4000)] {
        let (_, p) = shots.iter().find(|s| s.0 == ms).ok_or("no such shot")?;
        let mut v = [p.w as u32, p.h as u32].map(u32::to_le_bytes).concat();
        v.extend(p.px.iter().flat_map(|&c| rgba(c).to_le_bytes()));
        std::fs::write(dir.join(format!("{name}.rgba")), v)?;
    }
    Ok(())
}
