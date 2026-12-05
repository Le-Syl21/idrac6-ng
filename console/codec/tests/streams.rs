//! Whole streams through [`Decoder`], and hostile input.
#![cfg(feature = "encode")]

use idrac6_video::{Decoder, MAX_DIM, VideoState, encode, proto::message, rgba};

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
}

/// Flat areas, stripes, a gradient and noise, in colours both codecs keep.
fn picture(w: usize, h: usize, seed: u64) -> Vec<u32> {
    let mut rng = Rng(seed);
    (0..w * h)
        .map(|i| {
            let (x, y) = (i % w, i / w);
            let c = match y * 4 / h {
                0 => 0x102840,
                1 if x / 16 % 2 == 0 => 0xF8F8F8,
                1 => 0x000000,
                2 => ((x * 255 / w) as u32) << 16 | ((y * 255 / h) as u32) << 8 | 0x80,
                _ => rng.next() as u32,
            };
            c & 0xF8F8F8
        })
        .collect()
}

#[test]
fn dvc_exact_across_a_resolution_change() {
    let mut d = Decoder::new();
    for (w, h, seed) in [(640, 480, 1), (1024, 768, 2), (720, 400, 3), (640, 480, 4)] {
        let a = picture(w, h, seed);
        let data = encode::encode_frame(&a, w, encode::CHUNK).concat();
        for m in encode::dvc_messages(w, h, &data, encode::CHUNK) {
            d.push(&m).unwrap();
        }
        assert_eq!((d.fb.width, d.fb.height), (w, h));
        assert!(d.fb.pixels.iter().zip(&a).all(|(p, q)| *p == rgba(*q)));
        assert!(d.fb.take_dirty().is_some());

        // An update, then one that changes nothing.
        let mut b = a.clone();
        for y in 100..140 {
            b[y * w + 50..y * w + 200].fill(0x80F808);
        }
        for m in encode::dvc_messages(w, h, &encode::encode_delta(&a, &b), 97) {
            d.push(&m).unwrap();
        }
        assert!(d.fb.pixels.iter().zip(&b).all(|(p, q)| *p == rgba(*q)));
        let r = d.fb.take_dirty().unwrap();
        assert_eq!((r.y0, r.y1), (100, 140));
        for m in encode::dvc_messages(w, h, &encode::encode_delta(&b, &b), 97) {
            d.push(&m).unwrap();
        }
        assert_eq!(d.fb.take_dirty(), None);
    }
    assert_eq!(d.errors, 0);
    assert_eq!(d.state, VideoState::Active);
}

fn psnr(d: &Decoder, want: &[u32]) -> f64 {
    let mut e = 0.0;
    for (p, q) in d.fb.pixels.iter().zip(want) {
        for (i, s) in [(0, 16), (8, 8), (16, 0)] {
            let x = (p >> i & 255) as f64 - (q >> s & 255) as f64;
            e += x * x;
        }
    }
    10.0 * (255.0 * 255.0 / (e / (want.len() * 3) as f64)).log10()
}

#[test]
fn aspeed_close_to_the_source_whatever_the_message_size() {
    for (w, h, seed) in [(640, 480, 1), (1024, 768, 2)] {
        let mut a = picture(w, h, seed);
        // No noise: JPEG is not meant for it.
        a[w * h * 3 / 4..].fill(0x2050A0);
        let data = encode::encode_aspeed(&a, w, h, None);
        let mut first: Option<Vec<u32>> = None;
        for chunk in [8172, 1000, 101, 13] {
            let mut d = Decoder::new();
            let msgs = encode::aspeed_messages(w, h, &data, chunk);
            for m in &msgs {
                d.push(m).unwrap();
            }
            assert_eq!(d.errors, 0);
            assert!(psnr(&d, &a) > 30.0, "{}", psnr(&d, &a));
            match &first {
                None => first = Some(d.fb.pixels.clone()),
                Some(f) => assert!(*f == d.fb.pixels),
            }
        }
        // Update of some blocks.
        let mut d = Decoder::new();
        let mut b = a.clone();
        for y in 16..64 {
            b[y * w + 80..y * w + 160].fill(0xF80000);
        }
        for m in encode::aspeed_messages(w, h, &data, 8172) {
            d.push(&m).unwrap();
        }
        d.fb.take_dirty();
        for m in encode::aspeed_messages(w, h, &encode::encode_aspeed(&b, w, h, Some(&a)), 8172) {
            d.push(&m).unwrap();
        }
        let r = d.fb.take_dirty().unwrap();
        assert_eq!((r.x0, r.y0, r.x1, r.y1), (80, 16, 160, 64));
        assert!(psnr(&d, &b) > 30.0);
    }
}

#[test]
fn video_stopped_states() {
    let mut d = Decoder::new();
    for (code, want) in
        [(0, VideoState::Calibrating), (1, VideoState::NoSignal), (2, VideoState::OutOfRange), (3, VideoState::Stopped)]
    {
        d.push(&message(0x85, &[code, 0, 0, 0, 0, 0, 0, 0])).unwrap();
        assert_eq!(d.state, want);
    }
    d.push(&message(0x84, &[0; 8])).unwrap();
    d.push(&message(0x87, &[0; 12])).unwrap();
    assert_eq!(d.state, VideoState::Unsupported);
}

fn valid_streams() -> Vec<Vec<u8>> {
    let (w, h) = (96, 64);
    let a = picture(w, h, 7);
    let dvc = encode::dvc_messages(w, h, &encode::encode_frame(&a, w, 4000).concat(), 700).concat();
    let asp = encode::aspeed_messages(w, h, &encode::encode_aspeed(&a, w, h, None), 500).concat();
    let mut grey = dvc.clone();
    // Same bytes read as the other DVC kinds.
    for i in 0..grey.len() - 8 {
        if grey[i..i + 5] == [0; 5] && grey[i + 5] == 0x81 {
            grey[i + 5] = 0x83;
        }
    }
    vec![dvc, asp, grey]
}

#[test]
fn truncated_and_flipped_streams() {
    let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
    for s in valid_streams() {
        for cut in 0..s.len().min(600) {
            let _ = Decoder::new().push(&s[..cut]);
        }
        for _ in 0..1500 {
            let mut t = s.clone();
            t.truncate(rng.below(t.len()) + 1);
            for _ in 0..1 + rng.below(6) {
                let i = rng.below(t.len());
                t[i] = rng.next() as u8;
            }
            let mut d = Decoder::new();
            let step = 1 + rng.below(3000);
            for part in t.chunks(step) {
                if d.push(part).is_err() {
                    break;
                }
            }
            assert!(d.fb.pixels.len() <= MAX_DIM * MAX_DIM);
            assert_eq!(d.fb.pixels.len(), d.fb.width * d.fb.height);
        }
    }
}

#[test]
fn random_messages_of_every_type() {
    let mut rng = Rng(0x0123_4567_89AB_CDEF);
    let mut d = Decoder::new();
    for i in 0..6000 {
        let len = rng.below(if i % 10 == 0 { 14000 } else { 200 });
        let mut p: Vec<u8> = (0..len).map(|_| rng.next() as u8).collect();
        if len >= 12 {
            let dim = |r: &mut Rng| match r.below(8) {
                0 => r.next() as u16,
                1 => 0,
                _ => 8 + r.below(300) as u16,
            };
            p[4..6].copy_from_slice(&dim(&mut rng).to_be_bytes());
            p[6..8].copy_from_slice(&dim(&mut rng).to_be_bytes());
        }
        d.push(&message(0x80 + rng.below(16) as u8, &p)).unwrap();
        if let Some(r) = d.fb.take_dirty() {
            assert!(r.x0 < r.x1 && r.y0 < r.y1 && r.x1 <= d.fb.width && r.y1 <= d.fb.height, "{r:?}");
        }
    }
}

#[test]
fn random_bytes() {
    let mut rng = Rng(42);
    for _ in 0..500 {
        let p: Vec<u8> = (0..rng.below(4000)).map(|_| rng.next() as u8).collect();
        let _ = Decoder::new().push(&p);
    }
}

/// Input made to be slow: none of it may take more than a moment.
#[test]
fn hostile_work_is_bounded() {
    let t = std::time::Instant::now();
    let header = |flags: u8| {
        let mut p = vec![0u8; 12];
        p[4..6].copy_from_slice(&(MAX_DIM as u16).to_be_bytes());
        p[6..8].copy_from_slice(&(MAX_DIM as u16).to_be_bytes());
        p[8] = flags;
        p
    };
    let mut d = Decoder::new();
    // A black screen, then masks at its end: each scans back over it all.
    for k in 0..20 {
        let mut p = header(3);
        p.extend([0x1F, 0x1F, 0x1F, 0x1F, 0x03]);
        if k % 2 == 0 {
            p.truncate(12);
            p.extend([0x3F, 0x3F, 0x3F, 0x3F, 0x23]);
        }
        p.resize(14000, 0x60);
        d.push(&message(0x81, &p)).unwrap();
    }
    eprintln!("masks: {:?}", t.elapsed());
    // Frames that never end, with and without data.
    for _ in 0..100_000 {
        d.push(&message(0x81, &header(0))).unwrap();
    }
    for _ in 0..1000 {
        let mut p = header(0);
        p.resize(14000, 0);
        d.push(&message(0x81, &p)).unwrap();
    }
    eprintln!("no end: {:?}", t.elapsed());
    for i in 0..20_000u32 {
        let mut p = header((i == 0) as u8);
        p.extend([0, 0, 0, 0x50]);
        d.push(&message(0x86, &p)).unwrap();
    }
    eprintln!("small: {:?}", t.elapsed());
    for i in 0..1000 {
        let mut p = header((i == 0) as u8);
        p.resize(14000, 0x55);
        let _ = d.push(&message(0x86, &p));
    }
    assert!(t.elapsed().as_secs() < 60, "{:?}", t.elapsed());
    eprintln!("hostile input: {:?}", t.elapsed());
}
