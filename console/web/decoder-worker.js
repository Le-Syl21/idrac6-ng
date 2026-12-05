// Runs the decoder, and paints when it was given the canvas.
"use strict";

let wasm = null;
let waiting = [];
let ctx = null;
let image = null;
let size = [0, 0];
let state = 0;
let errors = 0;
let scheduled = false;
let lost = false;

const start = fetch("codec.wasm")
  .then((r) => r.arrayBuffer())
  .then((b) => WebAssembly.instantiate(b, {}))
  .then(({ instance }) => {
    wasm = instance.exports;
    postMessage({ t: "ready" });
    const w = waiting;
    waiting = [];
    w.forEach(push);
  })
  .catch((e) => postMessage({ t: "failed", error: String(e) }));

onmessage = ({ data }) => {
  switch (data.t) {
    case "canvas":
      ctx = data.canvas.getContext("2d", { alpha: false });
      break;
    case "data":
      if (wasm) push(data.buf);
      else waiting.push(data.buf);
      break;
    case "reset":
      waiting = [];
      lost = false;
      state = errors = 0;
      if (wasm) wasm.reset();
      break;
  }
};

function push(buf) {
  if (lost) return;
  const bytes = new Uint8Array(buf);
  try {
    const at = wasm.input(), max = wasm.input_size();
    for (let i = 0; i < bytes.length; i += max) {
      const part = bytes.subarray(i, i + max);
      new Uint8Array(wasm.memory.buffer, at, part.length).set(part);
      if (wasm.push(part.length) !== 0) throw new Error("framing");
    }
  } catch (e) {
    // A trap leaves the instance unusable: the page reloads the worker.
    lost = true;
    postMessage({ t: "lost", trap: e instanceof WebAssembly.RuntimeError });
    return;
  }
  if (!scheduled) {
    scheduled = true;
    setTimeout(paint, 12);
  }
}

function paint() {
  scheduled = false;
  if (lost) return;
  const s = wasm.state();
  if (s !== state) postMessage({ t: "state", s: (state = s) });
  const e = wasm.errors();
  if (e !== errors) {
    errors = e;
    postMessage({ t: "bad" });
  }
  if (!wasm.take_dirty()) return;
  const w = wasm.width(), h = wasm.height(), ptr = wasm.pixels();
  if (w !== size[0] || h !== size[1]) {
    size = [w, h];
    image = null;
    if (ctx) {
      ctx.canvas.width = w;
      ctx.canvas.height = h;
    }
    postMessage({ t: "size", w, h });
  }
  // Views die when the memory grows.
  if (!image || image.data.buffer !== wasm.memory.buffer || image.data.byteOffset !== ptr) {
    image = new ImageData(new Uint8ClampedArray(wasm.memory.buffer, ptr, w * h * 4), w, h);
  }
  const x = wasm.dirty_x0(), y = wasm.dirty_y0(), dw = wasm.dirty_x1() - x, dh = wasm.dirty_y1() - y;
  if (ctx) {
    ctx.putImageData(image, 0, 0, x, y, dw, dh);
    postMessage({ t: "frame" });
  } else {
    // The page paints: whole rows of what changed.
    const part = image.data.slice(y * w * 4, (y + dh) * w * 4);
    postMessage({ t: "pixels", w, y, h: dh, buf: part.buffer }, [part.buffer]);
  }
}
