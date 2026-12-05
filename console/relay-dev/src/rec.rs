//! Recording files: the magic "I6REC001", then for each message a timestamp in ms (u64),
//! a length (u32) and the message as received. Little endian.

use crate::Res;
use std::path::Path;

pub const MAGIC: &[u8; 8] = b"I6REC001";
/// Far above any message of the protocol.
const MAX_ENTRY: usize = 1 << 20;

pub struct Entry {
    pub ms: u64,
    pub data: Vec<u8>,
}

pub fn read(path: &Path) -> Res<Vec<Entry>> {
    parse(&std::fs::read(path)?)
}

pub fn parse(b: &[u8]) -> Res<Vec<Entry>> {
    let mut rest = b.strip_prefix(MAGIC).ok_or("not a recording (no I6REC001)")?;
    let mut out: Vec<Entry> = Vec::new();
    while let Some((h, tail)) = rest.split_first_chunk::<12>() {
        let ms = u64::from_le_bytes(h[..8].try_into()?);
        let len = u32::from_le_bytes(h[8..].try_into()?) as usize;
        if len > MAX_ENTRY {
            return Err(format!("message {} is {len} bytes long", out.len()).into());
        }
        // A recording may have been cut while it was written.
        let Some(data) = tail.get(..len) else { break };
        out.push(Entry { ms, data: data.to_vec() });
        rest = &tail[len..];
    }
    Ok(out)
}

pub fn write(entries: &[Entry]) -> Vec<u8> {
    let mut v = MAGIC.to_vec();
    for e in entries {
        v.extend(e.ms.to_le_bytes());
        v.extend((e.data.len() as u32).to_le_bytes());
        v.extend(&e.data);
    }
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_truncation() {
        let a = write(&[Entry { ms: 0, data: vec![1, 2, 3] }, Entry { ms: 1 << 40, data: vec![] }]);
        assert_eq!(a.len(), 8 + 12 + 3 + 12);
        let r = parse(&a).unwrap();
        assert_eq!((r.len(), r[0].data.as_slice(), r[1].ms), (2, &[1u8, 2, 3][..], 1 << 40));
        for n in 8..a.len() {
            assert!(parse(&a[..n]).unwrap().len() < 2);
        }
        assert!(parse(b"I6REC002").is_err());
        let mut huge = MAGIC.to_vec();
        huge.extend([0; 8]);
        huge.extend([0xFF; 4]);
        assert!(parse(&huge).is_err());
    }
}
