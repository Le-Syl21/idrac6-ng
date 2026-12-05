// The port of the console relay (docs/console.md). The relay writes the port it listens on, and the one that is
// set, in /public/relay.json: it may have moved off the set one when a service of Dell's took it. Its setting is
// written through the relay itself, for a web session that may configure the iDRAC (the relay asks Dell's server).
export const RELAY_DEFAULT = 5901;
const PROTO = 'idrac6-config.v1';
const okPort = (p) => Number.isInteger(p) && p > 0 && p < 65536;
let known = null;

// The last state read, or null: for the checks of the forms, which cannot wait.
export const relayKnown = () => known;

// { port, configured }, or null when the file cannot be read (relay stopped, or a page served elsewhere).
export async function relayState() {
  try {
    const r = await fetch('/public/relay.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) return (known = null);
    const j = await r.json();
    return (known = okPort(j.port) && okPort(j.configured) ? { port: j.port, configured: j.configured } : null);
  } catch { return (known = null); }
}

export const relayUrl = (port) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${port}/ws`;

// Sends the new port to the relay that listens on `on`. Resolves { port } or { error }: rights, dell, busy, range,
// write (the relay's words), or closed (no answer). Then the relay listens on the new port, or the next free one.
export function setRelayPort(on, port, timeout = 20000) {
  return new Promise((resolve) => {
    let ws, done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(timer); try { ws?.close(); } catch { /* closed */ } resolve(r); };
    const timer = setTimeout(() => end({ error: 'closed' }), timeout);
    try { ws = new WebSocket(relayUrl(on), PROTO); } catch { end({ error: 'closed' }); return; }
    ws.onopen = () => ws.send(JSON.stringify({ t: 'port', port }));
    ws.onmessage = (e) => {
      let m = null; try { m = JSON.parse(e.data); } catch { /* not ours */ }
      if (m?.t !== 'port') return end({ error: 'closed' });
      end(m.ok && okPort(m.port) ? { port: m.port } : { error: /^\w{1,16}$/.test(m.error || '') ? m.error : 'closed' });
    };
    ws.onerror = ws.onclose = () => end({ error: 'closed' });
  });
}
