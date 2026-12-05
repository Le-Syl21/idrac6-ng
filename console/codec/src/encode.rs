// Copyright (c) 2026 Skylar Sadlier (AKA skylord123)
// SPDX-License-Identifier: MIT
//
// From idrac6-rs (src/video/dvc.rs, commit f6164188), see
// console/LICENSES/idrac6-rs.MIT.txt. Changes: takes plain pixels; the delta and ASPEED encoders
// below are new.

//! Encoders that make test streams. Pixels are 0xRRGGBB.

use crate::aspeed::{self, code};
use crate::proto::message;

/// Data bytes per message, like the iDRAC6 (8192 with both headers).
pub const CHUNK: usize = 8172;

/// Encode a whole picture (0xRRGGBB pixels, `w` wide) as 15 bit DVC
/// opcodes, split into packet bodies of at most `max` bytes at opcode
/// boundaries. Fed as one frame (begin on the first, end on the last), it
/// draws the same picture. Used to start a recording with the screen as it
/// is, without asking the server for a full refresh.
pub fn encode_frame(px: &[u32], w: usize, max: usize) -> Vec<Vec<u8>> {
    let mut out = vec![Vec::new()];
    let mut emit = |op: &[u8]| {
        if out.last().unwrap().len() + op.len() > max {
            out.push(Vec::new());
        }
        out.last_mut().unwrap().extend_from_slice(op);
    };
    let mut i = 0;
    while i < px.len() {
        let run = |from: usize| px[i..].iter().zip(&px[from..]).take_while(|(a, b)| a == b).count();
        let left = if i > 0 { run(i - 1) } else { 0 };
        let above = if i >= w { run(i - w) } else { 0 };
        if left == 0 && above == 0 {
            let c = px[i];
            let v = (c >> 9 & 0x7C00) | (c >> 6 & 0x3E0) | (c >> 3 & 0x1F);
            emit(&[0x80 | (v >> 8) as u8, v as u8]);
            i += 1;
            continue;
        }
        let (class, n) = if above >= left { (0x40, above) } else { (0x20, left) };
        // Runs are never longer than a screen (2^25 pixels max), and two
        // runs of the same kind never follow each other, so the
        // continuation bytes are unambiguous.
        let mut op = vec![class | (n & 0x1F) as u8];
        let mut rest = n >> 5;
        while rest > 0 {
            op.push(class | (rest & 0x1F) as u8);
            rest >>= 5;
        }
        emit(&op);
        i += n;
    }
    out
}

fn run_op(out: &mut Vec<u8>, class: u8, n: usize) {
    out.push(class | (n & 0x1F) as u8);
    let mut rest = n >> 5;
    while rest > 0 {
        out.push(class | (rest & 0x1F) as u8);
        rest >>= 5;
    }
}

/// Encode what changed from `old` to `new` (same size): skips, left runs and pixels.
pub fn encode_delta(old: &[u32], new: &[u32]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < new.len() {
        let same = old[i..].iter().zip(&new[i..]).take_while(|(a, b)| a == b).count();
        if same > 0 {
            run_op(&mut out, 0x00, same);
            i += same;
            if i == new.len() {
                break;
            }
        }
        let left = if i > 0 { new[i..].iter().take_while(|&&c| c == new[i - 1]).count() } else { 0 };
        if left > 1 {
            run_op(&mut out, 0x20, left);
            i += left;
        } else {
            let v = (new[i] >> 9 & 0x7C00) | (new[i] >> 6 & 0x3E0) | (new[i] >> 3 & 0x1F);
            out.extend_from_slice(&[0x80 | (v >> 8) as u8, v as u8]);
            i += 1;
        }
    }
    out
}

fn sub_header(w: usize, h: usize, flags: u8) -> Vec<u8> {
    let mut p = vec![0xDE, 0xAD, 0xBE, 0xEF, 0, 0, 0, 0, flags, 0, 0, 0];
    p[4..6].copy_from_slice(&(h as u16).to_be_bytes());
    p[6..8].copy_from_slice(&(w as u16).to_be_bytes());
    p
}

/// Wrap opcode data as the Video Packets of one frame, cut anywhere.
pub fn dvc_messages(w: usize, h: usize, data: &[u8], chunk: usize) -> Vec<Vec<u8>> {
    let parts: Vec<&[u8]> = if data.is_empty() { vec![&[]] } else { data.chunks(chunk).collect() };
    let last = parts.len() - 1;
    let mut out = Vec::new();
    for (i, part) in parts.into_iter().enumerate() {
        let mut p = sub_header(w, h, (i == 0) as u8 | ((i == last) as u8) << 1 | if last > 0 { 4 } else { 0 });
        p.extend_from_slice(part);
        out.push(message(0x81, &p));
    }
    out
}

/// Wrap an ASPEED frame as its messages.
pub fn aspeed_messages(w: usize, h: usize, data: &[u8], chunk: usize) -> Vec<Vec<u8>> {
    data.chunks(chunk)
        .enumerate()
        .map(|(i, part)| {
            let mut p = sub_header(w, h, (i == 0) as u8);
            p.extend_from_slice(part);
            message(0x86, &p)
        })
        .collect()
}

/// Packs bits MSB first into little-endian 32-bit words.
#[derive(Default)]
struct Bits {
    out: Vec<u8>,
    cur: u32,
    n: u32,
}

impl Bits {
    fn put(&mut self, value: u32, bits: u32) {
        for i in (0..bits).rev() {
            self.cur = self.cur << 1 | (value >> i & 1);
            self.n += 1;
            if self.n == 32 {
                self.out.extend_from_slice(&self.cur.to_le_bytes());
                self.cur = 0;
                self.n = 0;
            }
        }
    }

    fn finish(mut self) -> Vec<u8> {
        while self.n > 0 {
            self.put(0, 1);
        }
        // The decoder looks two words ahead.
        self.out.extend_from_slice(&[0; 8]);
        self.out
    }
}

struct Huff([(u32, u32); 256]);

impl Huff {
    fn new(bits: &[u8; 17], vals: &[u8]) -> Self {
        let mut t = [(0, 0); 256];
        let (mut code, mut k) = (0u32, 0);
        for (len, &count) in bits.iter().enumerate().skip(1) {
            for _ in 0..count {
                t[vals[k] as usize] = (code, len as u32);
                code += 1;
                k += 1;
            }
            code <<= 1;
        }
        Huff(t)
    }

    fn put(&self, b: &mut Bits, sym: u8) {
        let (code, len) = self.0[sym as usize];
        assert!(len > 0, "symbol {sym:#x} has no code");
        b.put(code, len);
    }
}

fn magnitude(b: &mut Bits, v: i32, size: u32) {
    if size > 0 {
        b.put(if v < 0 { (v + (1 << size) - 1) as u32 } else { v as u32 }, size);
    }
}

fn size_of(v: i32) -> u32 {
    32 - v.unsigned_abs().leading_zeros()
}

fn fdct(px: &[f32; 64], quant: &[u8; 64]) -> [i32; 64] {
    use std::f32::consts::{FRAC_1_SQRT_2, PI};
    let mut out = [0; 64];
    for v in 0..8 {
        for u in 0..8 {
            let mut s = 0.0;
            for y in 0..8 {
                for x in 0..8 {
                    s += (px[y * 8 + x] - 128.0)
                        * ((2 * x + 1) as f32 * u as f32 * PI / 16.0).cos()
                        * ((2 * y + 1) as f32 * v as f32 * PI / 16.0).cos();
                }
            }
            let c = |k: usize| if k == 0 { FRAC_1_SQRT_2 } else { 1.0 };
            out[v * 8 + u] = (s * c(u) * c(v) / 4.0 / quant[v * 8 + u] as f32).round() as i32;
        }
    }
    out
}

/// BT.601 studio swing, what the decoder's conversion undoes.
fn ycc(rgb: u32) -> [f32; 3] {
    let (r, g, b) = ((rgb >> 16 & 255) as f32, (rgb >> 8 & 255) as f32, (rgb & 255) as f32);
    [
        16.0 + 0.257 * r + 0.504 * g + 0.098 * b,
        128.0 - 0.148 * r - 0.291 * g + 0.439 * b,
        128.0 + 0.439 * r - 0.368 * g - 0.071 * b,
    ]
}

/// Encode a picture as one ASPEED frame. Blocks of up to 4 colours are sent as VQ blocks,
/// others as JPEG blocks. With `old`, blocks that did not change are skipped. Sizes are
/// rounded down to 8 pixels.
pub fn encode_aspeed(px: &[u32], w: usize, h: usize, old: Option<&[u32]>) -> Vec<u8> {
    let (dcl, acl) =
        (Huff::new(&aspeed::DC_LUM_BITS, &aspeed::DC_LUM_VALS), Huff::new(&aspeed::AC_LUM_BITS, &aspeed::AC_LUM_VALS));
    let (dcc, acc) =
        (Huff::new(&aspeed::DC_CHR_BITS, &aspeed::DC_CHR_VALS), Huff::new(&aspeed::AC_CHR_BITS, &aspeed::AC_CHR_VALS));
    let mut b = Bits::default();
    let mut dc = [0i32; 3];
    let mut skipped = false;
    for by in 0..h / 8 {
        for bx in 0..w / 8 {
            let at = |p: &[u32], i: usize| p[(by * 8 + i / 8) * w + bx * 8 + i % 8];
            if old.is_some_and(|o| (0..64).all(|i| at(o, i) == at(px, i))) {
                skipped = true;
                continue;
            }
            let mut colors: Vec<u32> = Vec::new();
            for i in 0..64 {
                let c = at(px, i);
                if !colors.contains(&c) {
                    colors.push(c);
                }
            }
            let vq = match colors.len() {
                1 => Some(0),
                2 => Some(1),
                3 | 4 => Some(2),
                _ => None,
            };
            let base = match vq {
                Some(k) => code::VQ_NO_SKIP_1_COLOR + k,
                None => code::JPEG_NO_SKIP,
            };
            if skipped {
                b.put(base | 8, 4);
                b.put(bx as u32, 8);
                b.put(by as u32, 8);
                skipped = false;
            } else {
                b.put(base, 4);
            }
            if let Some(k) = vq {
                for n in 0..1usize << k {
                    let c = ycc(colors[n.min(colors.len() - 1)]);
                    b.put(1, 1);
                    b.put(n as u32, 2);
                    for v in c {
                        b.put(v.round().clamp(0.0, 255.0) as u32, 8);
                    }
                }
                if k > 0 {
                    for i in 0..64 {
                        let c = at(px, i);
                        b.put(colors.iter().position(|&x| x == c).unwrap_or(0) as u32, k);
                    }
                }
                continue;
            }
            for (comp, pred) in dc.iter_mut().enumerate() {
                let mut plane = [0f32; 64];
                for (i, p) in plane.iter_mut().enumerate() {
                    *p = ycc(at(px, i))[comp];
                }
                let q =
                    if comp == 0 { &aspeed::QUANT_LUMA[aspeed::LUMA_TABLE] } else { &aspeed::QUANT_CHROMA[aspeed::CHROMA_TABLE] };
                let coef = fdct(&plane, q);
                let mut zz = [0; 64];
                for i in 0..64 {
                    zz[aspeed::ZIGZAG[i] as usize] = coef[i];
                }
                let (hd, ha) = if comp == 0 { (&dcl, &acl) } else { (&dcc, &acc) };
                let diff = zz[0] - *pred;
                *pred = zz[0];
                hd.put(&mut b, size_of(diff) as u8);
                magnitude(&mut b, diff, size_of(diff));
                let mut run = 0;
                for &c in &zz[1..] {
                    if c == 0 {
                        run += 1;
                        continue;
                    }
                    while run > 15 {
                        ha.put(&mut b, 0xF0);
                        run -= 16;
                    }
                    ha.put(&mut b, (run << 4 | size_of(c)) as u8);
                    magnitude(&mut b, c, size_of(c));
                    run = 0;
                }
                if run > 0 {
                    ha.put(&mut b, 0);
                }
            }
        }
    }
    b.put(code::FRAME_END, 4);
    b.finish()
}
