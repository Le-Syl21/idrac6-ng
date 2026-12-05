//! Decoders for the video channel of the iDRAC6 virtual console.
//!
//! [`Decoder`] takes the bytes of the video channel, splits them into messages and keeps
//! the picture. Everything it reads comes from the network: errors are values, and what
//! it allocates is bounded by [`MAX_DIM`] and the limits in the codec modules.

pub mod aspeed;
pub mod dvc;
#[cfg(feature = "encode")]
pub mod encode;
pub mod proto;
#[cfg(target_arch = "wasm32")]
mod wasm;

use proto::{FrameReader, ty};

/// Largest width and height accepted. The iDRAC6 graphics stop well below.
pub const MAX_DIM: usize = 2048;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    /// A message length outside the protocol's limits: the stream is lost, reconnect.
    Framing,
    ShortPacket,
    BadSize,
    Corrupt,
    FrameTooLong,
}

/// Opaque RGBA in memory order, from 0xRRGGBB.
pub const fn rgba(rgb: u32) -> u32 {
    0xFF00_0000 | (rgb & 0xFF) << 16 | rgb & 0xFF00 | rgb >> 16 & 0xFF
}

/// A rectangle, exclusive end.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x0: usize,
    pub y0: usize,
    pub x1: usize,
    pub y1: usize,
}

/// The picture, RGBA, row by row: what a canvas `ImageData` takes.
#[derive(Clone, Default)]
pub struct Framebuffer {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u32>,
    dirty: Option<Rect>,
}

impl Framebuffer {
    /// Returns true when the size changed (the picture is then black).
    pub fn resize(&mut self, width: usize, height: usize) -> bool {
        if self.width == width && self.height == height {
            return false;
        }
        self.width = width;
        self.height = height;
        self.pixels = vec![0xFF00_0000; width * height];
        self.dirty = None;
        self.mark(0, 0, width, height);
        true
    }

    pub fn mark(&mut self, x0: usize, y0: usize, x1: usize, y1: usize) {
        self.dirty = Some(match self.dirty {
            None => Rect { x0, y0, x1, y1 },
            Some(r) => Rect { x0: r.x0.min(x0), y0: r.y0.min(y0), x1: r.x1.max(x1), y1: r.y1.max(y1) },
        });
    }

    /// What changed since the last call.
    pub fn take_dirty(&mut self) -> Option<Rect> {
        self.dirty.take()
    }
}

/// What the server last said about its video.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
#[repr(u8)]
pub enum VideoState {
    #[default]
    Waiting = 0,
    Active = 1,
    Calibrating = 2,
    NoSignal = 3,
    OutOfRange = 4,
    /// Blocked by the local administrator, or a reason that is not known.
    Stopped = 5,
    /// A picture in a form this decoder does not know (text mode messages).
    Unsupported = 6,
}

#[derive(Default)]
pub struct Decoder {
    reader: FrameReader,
    pub fb: Framebuffer,
    dvc: dvc::DvcDecoder,
    aspeed: aspeed::FrameAssembler,
    pub state: VideoState,
    /// Messages that could not be decoded. The page asks for a full picture when it grows.
    pub errors: u32,
}

impl Decoder {
    pub fn new() -> Self {
        Self::default()
    }

    /// Feed bytes of the video channel, whole messages or not.
    pub fn push(&mut self, mut bytes: &[u8]) -> Result<(), Error> {
        while let Some(msg) = self.reader.next(&mut bytes)? {
            self.message(msg.0, msg.1);
        }
        Ok(())
    }

    fn message(&mut self, kind: u8, payload: Vec<u8>) {
        let r = match kind {
            ty::VIDEO_DVC_FIRST..=ty::VIDEO_DVC_LAST | ty::VIDEO_DVC_RGB23 => {
                self.state = VideoState::Active;
                self.dvc.push_packet(kind, &payload, &mut self.fb).map(drop)
            }
            ty::VIDEO_ASPEED => {
                self.state = VideoState::Active;
                self.aspeed.push(&payload, &mut self.fb).map(drop)
            }
            ty::VIDEO_STOPPED => {
                self.state = match payload.first().copied().unwrap_or(0) {
                    0 => VideoState::Calibrating,
                    1 => VideoState::NoSignal,
                    2 => VideoState::OutOfRange,
                    _ => VideoState::Stopped,
                };
                Ok(())
            }
            ty::VIDEO_TEXT => {
                self.state = VideoState::Unsupported;
                Ok(())
            }
            _ => Ok(()),
        };
        if r.is_err() {
            self.errors = self.errors.wrapping_add(1);
        }
    }
}
