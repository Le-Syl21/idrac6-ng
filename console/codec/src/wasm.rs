//! What the decoder worker calls. One decoder per instance.
//!
//! The page writes bytes at `input()` (at most `input_size()`), calls `push(n)`, then reads
//! the picture at `pixels()` if `take_dirty()` is 1.

use crate::{Decoder, Error, Rect};
use std::cell::RefCell;

const INPUT: usize = 64 * 1024;

struct State {
    dec: Decoder,
    input: Box<[u8]>,
    rect: Rect,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::new(State {
        dec: Decoder::new(),
        input: vec![0; INPUT].into_boxed_slice(),
        rect: Rect { x0: 0, y0: 0, x1: 0, y1: 0 },
    });
}

fn with<R>(f: impl FnOnce(&mut State) -> R) -> R {
    STATE.with_borrow_mut(f)
}

#[unsafe(no_mangle)]
extern "C" fn reset() {
    with(|s| s.dec = Decoder::new());
}

#[unsafe(no_mangle)]
extern "C" fn input() -> *mut u8 {
    with(|s| s.input.as_mut_ptr())
}

#[unsafe(no_mangle)]
extern "C" fn input_size() -> usize {
    INPUT
}

/// 0: fine. 1: the stream is lost, reset and reconnect.
#[unsafe(no_mangle)]
extern "C" fn push(n: usize) -> u32 {
    with(|s| {
        let n = n.min(s.input.len());
        match s.dec.push(&s.input[..n]) {
            Err(Error::Framing) => 1,
            _ => 0,
        }
    })
}

#[unsafe(no_mangle)]
extern "C" fn state() -> u32 {
    with(|s| s.dec.state as u32)
}

#[unsafe(no_mangle)]
extern "C" fn errors() -> u32 {
    with(|s| s.dec.errors)
}

#[unsafe(no_mangle)]
extern "C" fn width() -> usize {
    with(|s| s.dec.fb.width)
}

#[unsafe(no_mangle)]
extern "C" fn height() -> usize {
    with(|s| s.dec.fb.height)
}

#[unsafe(no_mangle)]
extern "C" fn pixels() -> *const u32 {
    with(|s| s.dec.fb.pixels.as_ptr())
}

#[unsafe(no_mangle)]
extern "C" fn take_dirty() -> u32 {
    with(|s| match s.dec.fb.take_dirty() {
        Some(r) => {
            s.rect = r;
            1
        }
        None => 0,
    })
}

#[unsafe(no_mangle)]
extern "C" fn dirty_x0() -> usize {
    with(|s| s.rect.x0)
}

#[unsafe(no_mangle)]
extern "C" fn dirty_y0() -> usize {
    with(|s| s.rect.y0)
}

#[unsafe(no_mangle)]
extern "C" fn dirty_x1() -> usize {
    with(|s| s.rect.x1)
}

#[unsafe(no_mangle)]
extern "C" fn dirty_y1() -> usize {
    with(|s| s.rect.y1)
}
