// Copyright (c) 2026 Skylar Sadlier (AKA skylord123)
// SPDX-License-Identifier: MIT
//
// From idrac6-rs (src/kvm/proto.rs, commit f6164188), see
// console/LICENSES/idrac6-rs.MIT.txt. Changes: only the video channel, fed with byte
// slices instead of a socket, buffer limited to one message.

//! Message framing of the video channel: an 8 byte header (type in byte 5, big endian
//! length in bytes 6 and 7, which counts the header) and the payload.

use crate::Error;

pub const HEADER_LEN: usize = 8;
/// The original viewer refuses anything larger.
pub const MAX_MESSAGE_LEN: usize = 15000;

/// Server to client message types of the video channel.
pub mod ty {
    pub const VIDEO_DVC_FIRST: u8 = 0x81;
    pub const VIDEO_DVC_LAST: u8 = 0x83;
    pub const VIDEO_CONNECT_STATUS: u8 = 0x84;
    pub const VIDEO_STOPPED: u8 = 0x85;
    pub const VIDEO_ASPEED: u8 = 0x86;
    pub const VIDEO_TEXT: u8 = 0x87;
    pub const VIDEO_DVC_RGB23: u8 = 0x8A;
}

/// A whole message as it travels on the video channel.
pub fn message(kind: u8, payload: &[u8]) -> Vec<u8> {
    let len = (HEADER_LEN + payload.len()).min(MAX_MESSAGE_LEN) as u16;
    let mut v = vec![0, 0, 0, 0, 0, kind];
    v.extend_from_slice(&len.to_be_bytes());
    v.extend_from_slice(&payload[..len as usize - HEADER_LEN]);
    v
}

#[derive(Default)]
pub struct FrameReader {
    /// The message being received, never more than one.
    buf: Vec<u8>,
}

impl FrameReader {
    /// The next message's type and payload, taking what it needs from `input`.
    pub fn next(&mut self, input: &mut &[u8]) -> Result<Option<(u8, Vec<u8>)>, Error> {
        if !self.take(HEADER_LEN, input) {
            return Ok(None);
        }
        let len = u16::from_be_bytes([self.buf[6], self.buf[7]]) as usize;
        if !(HEADER_LEN..=MAX_MESSAGE_LEN).contains(&len) {
            return Err(Error::Framing);
        }
        if !self.take(len, input) {
            return Ok(None);
        }
        // Video sent on the command channel has types 0x86nn, where nn is the video type
        // without its top bit.
        let kind = if self.buf[4] == 0x86 { self.buf[5] | 0x80 } else { self.buf[5] };
        let payload = self.buf.split_off(HEADER_LEN);
        self.buf.clear();
        Ok(Some((kind, payload)))
    }

    /// Fill the buffer up to `n` bytes; false if the input ran out first.
    fn take(&mut self, n: usize, input: &mut &[u8]) -> bool {
        let need = n.saturating_sub(self.buf.len()).min(input.len());
        let (head, rest) = input.split_at(need);
        self.buf.extend_from_slice(head);
        *input = rest;
        self.buf.len() >= n
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_at_any_point() {
        let data = [message(0x81, &[1, 2, 3]), message(0x85, &[]), message(0x86, &[9; 100])].concat();
        for step in 1..data.len() {
            let mut r = FrameReader::default();
            let mut got = Vec::new();
            for mut part in data.chunks(step) {
                while let Some(m) = r.next(&mut part).unwrap() {
                    got.push(m);
                }
            }
            assert_eq!(got, [(0x81, vec![1, 2, 3]), (0x85, vec![]), (0x86, vec![9; 100])]);
        }
    }

    #[test]
    fn refuses_bad_lengths() {
        for len in [0u16, 7, 15001, 65535] {
            let mut h = [0u8; 8];
            h[6..].copy_from_slice(&len.to_be_bytes());
            assert_eq!(FrameReader::default().next(&mut &h[..]), Err(Error::Framing));
        }
    }

    #[test]
    fn command_channel_types() {
        let mut m = message(0x01, &[]);
        m[4] = 0x86;
        assert_eq!(FrameReader::default().next(&mut &m[..]), Ok(Some((0x81, vec![]))));
        // Scaling (0x8203) is not video.
        m[4] = 0x82;
        m[5] = 0x03;
        assert_eq!(FrameReader::default().next(&mut &m[..]), Ok(Some((0x03, vec![]))));
    }
}
