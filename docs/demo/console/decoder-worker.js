// The demo's decoder-worker.js: the same messages as the real one (console/web/decoder-worker.js), but what comes is the
// screen of the demo's server (console-server.js) as JSON, not the iDRAC's video. Draws 80 x 25 text in 720 x 400.
"use strict";

const W = 720, H = 400, CW = 9, CH = 16;
const FG = "#c0c0c0", BG = "#000000", BAR = "#0000a8", BARFG = "#ffffff";
const FONT = "15px 'DejaVu Sans Mono', 'Liberation Mono', Menlo, Consolas, monospace";
let ctx = null, own = null, screen = null, state = 0, sized = false, blink = true, timer = 0;

onmessage = ({ data }) => {
  switch (data.t) {
    case "canvas":
      ctx = data.canvas.getContext("2d", { alpha: false });
      break;
    case "data":
      take(data.buf);
      break;
    case "reset":
      screen = null;
      state = 0;
      break;
  }
};
postMessage({ t: "ready" });

function take(buf) {
  let s;
  try {
    s = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    postMessage({ t: "bad" });
    return;
  }
  screen = s;
  const now = s.mode === "text" ? 1 : 3; // Live, or NoSignal
  if (now !== state) postMessage({ t: "state", s: (state = now) });
  blink = true;
  clearInterval(timer);
  if (now === 1 && s.cursor) timer = setInterval(() => { blink = !blink; paint(); }, 530);
  paint();
}

function paint() {
  if (!screen) return;
  // Without the canvas (?paint=page), draw here and hand the rows over.
  const c = ctx ?? (own ??= typeof OffscreenCanvas === "function" ? new OffscreenCanvas(W, H).getContext("2d", { alpha: false }) : null);
  if (!c) {
    postMessage({ t: "failed", error: "no OffscreenCanvas in this browser" });
    return;
  }
  if (!sized) {
    sized = true;
    c.canvas.width = W;
    c.canvas.height = H;
    postMessage({ t: "size", w: W, h: H });
  }
  c.fillStyle = BG;
  c.fillRect(0, 0, W, H);
  if (screen.mode === "text") {
    c.font = FONT;
    c.textBaseline = "top";
    const inv = new Set(screen.inv || []);
    screen.rows.forEach((row, y) => {
      if (inv.has(y)) {
        c.fillStyle = BAR;
        c.fillRect(0, y * CH, W, CH);
      }
      c.fillStyle = inv.has(y) ? BARFG : FG;
      for (let x = 0; x < row.length; x++) if (row[x] !== " ") c.fillText(row[x], x * CW, y * CH + 1, CW);
    });
    if (screen.cursor && blink) {
      c.fillStyle = FG;
      c.fillRect(Math.min(screen.cx, 79) * CW, screen.cy * CH + CH - 3, CW, 2);
    }
  }
  if (ctx) postMessage({ t: "frame" });
  else {
    const img = c.getImageData(0, 0, W, H);
    postMessage({ t: "pixels", w: W, y: 0, h: H, buf: img.data.buffer }, [img.data.buffer]);
  }
}
