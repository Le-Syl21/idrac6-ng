// Keyboard, mouse and touch on the server screen, as the messages of docs/console.md.
import { HID, isModifier } from "./keys.js";

export class Input {
  // send(Uint8Array), release(): give the keyboard back, changed(): held keys changed
  constructor(canvas, { send, release, changed }) {
    Object.assign(this, { canvas, sendRaw: send, release, changed });
    this.held = new Set();
    this.enabled = true;
    this.buttons = 0;
    this.move = null;
    this.wheel = 0;
    this.relative = false;
    this.w = this.h = 0;
    this.pendingCtrl = null;
    this.windows = /Win/.test(navigator.platform);
    this.mac = /Mac|iP/.test(navigator.platform);
    this.keys();
    this.mouse();
    this.touch();
  }

  send(...bytes) {
    if (this.enabled) this.sendRaw(Uint8Array.from(bytes));
  }

  // ---- keyboard

  key(usage, down) {
    if (!this.enabled || down === this.held.has(usage)) return;
    this.held[down ? "add" : "delete"](usage);
    this.send(1, down ? 1 : 0, usage >> 8, usage & 255);
    this.changed();
  }

  releaseAll(quiet = false) {
    clearTimeout(this.pendingCtrl?.timer);
    this.pendingCtrl = null;
    if (quiet) {
      this.held.clear();
      this.changed();
    }
    for (const u of [...this.held].reverse()) this.key(u, false);
    if (this.buttons && !quiet) {
      this.buttons = 0;
      this.flushMouse(true);
    }
    this.buttons = 0;
  }

  keys() {
    const c = this.canvas;
    c.addEventListener("keydown", (e) => {
      const usage = HID[e.code];
      if (usage === undefined) return;
      e.preventDefault();
      if (e.repeat) return; // the server repeats a held key by itself
      // Windows announces AltGr as ControlLeft then AltRight at once: only AltGr is real.
      if (this.windows && e.code === "ControlLeft") {
        this.pendingCtrl = { at: e.timeStamp, timer: setTimeout(() => this.flushCtrl(), 15) };
        return;
      }
      if (this.pendingCtrl) {
        if (e.code === "AltRight" && e.timeStamp - this.pendingCtrl.at < 5) {
          clearTimeout(this.pendingCtrl.timer);
          this.pendingCtrl = null;
        } else this.flushCtrl();
      }
      this.key(usage, true);
      const has = (a, b) => this.held.has(a) || this.held.has(b);
      if (has(0xe0, 0xe4) && has(0xe1, 0xe5) && has(0xe2, 0xe6) && isModifier(usage)) {
        this.releaseAll();
        this.release();
      }
    });
    c.addEventListener("keyup", (e) => {
      const usage = HID[e.code];
      if (usage === undefined) return;
      e.preventDefault();
      if (e.code === "ControlLeft") this.flushCtrl();
      // Windows swallows the press of Print Screen, macOS the releases under Command.
      if (e.code === "PrintScreen" && !this.held.has(usage)) this.key(usage, true);
      this.key(usage, false);
      if (this.mac && (usage === 0xe3 || usage === 0xe7)) for (const u of [...this.held]) if (!isModifier(u)) this.key(u, false);
    });
    c.addEventListener("blur", () => this.releaseAll());
    addEventListener("blur", () => {
      this.releaseAll();
      this.send(4, 0);
    });
    addEventListener("focus", () => this.send(4, 1));
    document.addEventListener("visibilitychange", () => document.hidden && this.releaseAll());
  }

  flushCtrl() {
    if (!this.pendingCtrl) return;
    clearTimeout(this.pendingCtrl.timer);
    this.pendingCtrl = null;
    this.key(HID.ControlLeft, true);
  }

  // Press and release a combination; resolves when done.
  async chord(usages, pause = 20) {
    const wait = () => new Promise((r) => setTimeout(r, pause));
    const mine = usages.filter((u) => !this.held.has(u));
    for (const u of mine) this.key(u, true);
    await wait();
    for (const u of [...mine].reverse()) this.key(u, false);
    await wait();
  }

  // ---- mouse

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    const at = (v, start, len, n) => Math.max(0, Math.min(n - 1, Math.floor(((v - start) / len) * n)));
    return [at(e.clientX, r.left, r.width, this.w), at(e.clientY, r.top, r.height, this.h)];
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  // Moves go out once per displayed frame, presses and releases at once.
  queueMove(e) {
    if (!this.w) return;
    if (this.locked) {
      if (!e.movementX && !e.movementY) return;
      const m = this.move?.rel ? this.move : { rel: true, x: 0, y: 0 };
      m.x += e.movementX;
      m.y += e.movementY;
      this.move = m;
    } else if (!this.relative) {
      const [x, y] = this.point(e);
      this.move = { rel: false, x, y };
      this.last = [x, y];
    } else return;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      if (this.move) this.flushMouse();
    });
  }

  flushMouse(always = false, wheel = 0) {
    const m = this.move;
    this.move = null;
    if (!m && !always && !wheel) return;
    const rel = m ? m.rel : this.locked;
    const [x, y] = m ? [m.x, m.y] : rel ? [0, 0] : (this.last ?? [0, 0]);
    const n = (v) => Math.max(-32768, Math.min(rel ? 32767 : 65535, Math.round(v)));
    this.send(rel ? 3 : 2, this.buttons, (n(x) >> 8) & 255, n(x) & 255, (n(y) >> 8) & 255, n(y) & 255, wheel & 255);
  }

  setButton(bit, down) {
    this.buttons = down ? this.buttons | bit : this.buttons & ~bit;
    this.flushMouse(true);
  }

  mouse() {
    const c = this.canvas;
    const bit = (b) => [1, 4, 2][b] ?? 0;
    c.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return;
      e.preventDefault();
      c.focus({ preventScroll: true });
      if (this.relative && !this.locked) {
        c.requestPointerLock?.();
        return;
      }
      if (!this.locked) c.setPointerCapture(e.pointerId);
      this.queueMove(e);
      this.setButton(bit(e.button), true);
    });
    // Further buttons of a pressed mouse arrive as moves.
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      this.queueMove(e);
      if (e.button >= 0 && (!this.relative || this.locked)) this.setButton(bit(e.button), !!(e.buttons & [1, 4, 2][e.button]));
    });
    const up = (e) => {
      if (e.pointerType === "touch" || !this.buttons) return;
      this.queueMove(e);
      this.setButton(bit(e.button), false);
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", () => {
      if (this.buttons) {
        this.buttons = 0;
        this.flushMouse(true);
      }
    });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.scroll(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY);
    }, { passive: false });
    document.addEventListener("pointerlockchange", () => {
      if (this.locked) this.send(7);
      this.buttons = 0;
    });
  }

  // A notch is 100 units or so; the protocol counts +1 away from the user.
  scroll(delta) {
    this.wheel += delta;
    while (Math.abs(this.wheel) >= 50) {
      const s = Math.sign(this.wheel);
      this.flushMouse(true, -s);
      this.wheel -= s * 100;
      if (Math.sign(this.wheel) !== s) this.wheel = 0;
    }
  }

  // ---- touch: tap clicks, a drag drags, a long press is the right button, two fingers
  // move the picture when it is larger than the window, else turn the wheel.

  touch() {
    const c = this.canvas;
    const fingers = new Map();
    let one = null;
    const stop = () => {
      clearTimeout(one?.timer);
      one = null;
    };
    c.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      e.preventDefault();
      c.focus({ preventScroll: true });
      c.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, e);
      if (fingers.size > 1) {
        if (one?.drag) this.setButton(1, false);
        stop();
        return;
      }
      const start = { x: e.clientX, y: e.clientY, e, drag: false, long: false };
      one = start;
      start.timer = setTimeout(() => {
        if (one !== start || start.drag) return;
        start.long = true;
        this.queueMove(start.e);
        this.setButton(2, true);
        this.setButton(2, false);
        navigator.vibrate?.(15);
      }, 550);
    });
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch" || !fingers.has(e.pointerId)) return;
      const prev = fingers.get(e.pointerId);
      fingers.set(e.pointerId, e);
      if (fingers.size === 2) {
        const dx = (e.clientX - prev.clientX) / 2, dy = (e.clientY - prev.clientY) / 2;
        const well = c.parentElement;
        if (well.scrollHeight > well.clientHeight + 1 || well.scrollWidth > well.clientWidth + 1) well.scrollBy(-dx, -dy);
        else this.scroll(-dy * 3);
        return;
      }
      if (!one || one.long) return;
      if (!one.drag && Math.hypot(e.clientX - one.x, e.clientY - one.y) > 10) {
        one.drag = true;
        clearTimeout(one.timer);
        this.queueMove(one.e);
        this.setButton(1, true);
      }
      if (one.drag) this.queueMove(e);
    });
    const end = (e) => {
      if (e.pointerType !== "touch" || !fingers.delete(e.pointerId) || !one) return;
      if (one.drag) {
        this.queueMove(e);
        this.setButton(1, false);
      } else if (!one.long && e.type === "pointerup") {
        this.queueMove(e);
        this.setButton(1, true);
        this.setButton(1, false);
      }
      stop();
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
  }
}
