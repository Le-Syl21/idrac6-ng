// Virtual media: an image file chosen in the browser, seen by the server as a USB CD/DVD or disk.
// The relay only opens the session and carries the packets ("AVMP", vendor/idrac6-rs/docs/virtual-media.md);
// the blocks are read here, from the file, when the server asks for them. Nothing is uploaded.
// Writes to a disk image opened read-write stay in this page (an overlay), and can be saved as a new file.

const T = { LOGIN_STATUS: 0x8100, DISCONNECT: 33040, INFO: 33280, REQUEST_RELEASE: 33344, READ: 33536, WRITE: 33552, DEVICE_STATUS: 33808, CONFIG: 33840 };
const OUT = { INFO: 512, MAP_CD: 528, MAP_DISK: 529, RELEASE: 544, READ_DATA: 768, CLIENT_STATUS: 1040 };
const CHUNK = 256 << 10; // largest packet of data sent at once
const TOC = [0x00, 0x12, 0x01, 0x01, 0x00, 0x14, 0x01, 0x00, 0, 0, 0, 0, 0x00, 0x14, 0xaa, 0x00, 0x00, 0x4a, 0x0c, 0x3c];
const DEVICE_ERRORS = new Set([2, 4, 5, 6, 8, -1]);
const DISCONNECT = ["an administrator", "idle time-out", "the iDRAC restarts", "firmware update", "a local user", "", "the console closed"];

function packet(type, body = []) {
  const b = new Uint8Array(10 + body.length);
  const v = new DataView(b.buffer);
  b.set([0x41, 0x56, 0x4d, 0x50]);
  v.setUint32(4, b.length);
  v.setUint16(8, type);
  b.set(body, 10);
  return b;
}
const u16 = (n) => [n >> 8 & 255, n & 255];
const u32 = (n) => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255];

// Geometry announced for a disk image: a port of LocalDrive.getCHS of the original client, through idrac6-rs.
export function diskGeometry(s0, totalBlocks, floppyMode) {
  const le16 = (o) => s0[o] | s0[o + 1] << 8, le32 = (o) => (s0[o] | s0[o + 1] << 8 | s0[o + 2] << 16 | s0[o + 3] << 24) >>> 0;
  let cyl = 0, heads = 0, sectors = 0, lba = 0, part = totalBlocks;
  if (s0[0] === 0xeb) {
    sectors = le16(24);
    heads = le16(26);
    cyl = sectors && heads ? Math.floor(totalBlocks / (sectors * heads)) : 0;
  } else if (s0[0] !== 0) {
    for (const off of [446, 462, 478, 494]) {
      const start = le32(off + 8), size = le32(off + 12);
      if (start > 0) {
        const hd = s0[off + 5] + 1, spt = s0[off + 6] & 0x3f, end = start + size;
        [lba, part] = [start, size];
        if (end > 16514064) [cyl, heads, sectors] = [16383, 16, 63];
        else if (spt) [cyl, heads, sectors] = [Math.floor(end / hd / spt), hd, spt];
        break;
      }
    }
  }
  const n3 = cyl;
  if (heads && sectors) cyl = Math.floor(totalBlocks / heads / sectors);
  if (cyl < n3) cyl = n3;
  if (totalBlocks > 16450560) [cyl, heads, sectors] = [16383, 16, 63];
  return { bs: 512, blocks: floppyMode ? part : totalBlocks, lba: floppyMode ? lba : 0, cyl: Math.min(cyl, 65535), heads: Math.min(heads, 255), sectors: Math.min(sectors, 255) };
}

const human = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${(n / 1024).toFixed(1)} KiB` : n < 1 << 30 ? `${(n / 1048576).toFixed(1)} MiB` : `${(n / 1073741824).toFixed(2)} GiB`);

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) e[k] = v;
    else if (v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

export class Media {
  constructor(root, { t, url, credentials, ask, settings, floppy = () => null, setFloppy = null, canSetFloppy = () => false }) {
    Object.assign(this, { root, t, url, credentials, ask, settings, floppy, setFloppy, canSetFloppy });
    this.ws = null;
    this.state = "off"; // off, connecting, ready, failed
    this.why = "";
    this.drives = [];
    this.forcedReadOnly = false;
    this.busySetting = false;
    this.queue = Promise.resolve();
    this.slots = {
      cd: { kind: "cd", file: null, ro: true, disk: null, read: 0, written: 0, overlay: new Map(), g: null, msg: "" },
      disk: { kind: "disk", want: null, file: null, ro: true, disk: null, read: 0, written: 0, overlay: new Map(), g: null, msg: "" },
    };
    this.pending = null;
    this.draw();
  }

  busy() { return Object.values(this.slots).some((s) => s.disk !== null || s.overlay.size); }

  shown() { this.draw(); }

  relang() { this.draw(); }

  consoleClosed() { /* the media session goes on by itself */ }

  // A disk image is seen as a floppy or as USB storage after Dell's "Floppy emulation" (vmFloppyEmul): the iDRAC then
  // offers a drive of type 4 (floppy) or 1 (USB disk), as seen in QEMU: emulation on, type 4; off, type 1. The two buttons show the setting; the other one, pressed, is written
  // by attach() before anything is attached. A CD/DVD image is always a CD/DVD.
  mode(slot) { return slot.want ?? this.floppy() ?? null; }

  // ---- drawing
  draw() {
    const t = this.t, s = this.slots;
    const status = { off: t("mOff"), connecting: t("mConnecting"), ready: "", failed: t("mFailed", { why: this.why }) }[this.state];
    const card = (slot, title, hint, accept) => {
      const attached = slot.disk !== null;
      const file = el("input", { type: "file", accept, disabled: attached, "aria-label": `${title}: ${t("mFile")}`, onchange: (e) => { slot.file = e.target.files[0] || null; slot.msg = ""; this.draw(); } });
      const ro = slot.kind === "disk" ? el("label", { class: "ro" }, el("input", { type: "checkbox", checked: slot.ro || this.forcedReadOnly, disabled: attached || this.forcedReadOnly, onchange: (e) => { slot.ro = e.target.checked; } }), " ", t("mReadOnly")) : null;
      const button = attached
        ? el("button", { type: "button", onclick: () => this.detach(slot) }, t("mDetach"))
        : el("button", { type: "button", class: "primary", disabled: !slot.file || this.state === "connecting" || this.busySetting, onclick: () => this.attach(slot) }, t("mAttach"));
      const lines = [];
      if (attached) lines.push(t("mAttached", { name: slot.file.name }), t("mStats", { read: human(slot.read), written: human(slot.written) }));
      else if (slot.file) lines.push(`${slot.file.name}, ${human(slot.file.size)}`);
      if (slot.msg) lines.push(slot.msg);
      if (slot.overlay.size) lines.push(t("mChanged", { n: slot.overlay.size }));
      const save = slot.overlay.size && !attached ? el("button", { type: "button", onclick: () => this.saveChanged(slot) }, t("mSave")) : null;
      let as = null;
      if (slot.kind === "cd") as = el("p", { class: "hint appears" }, t("mAsCd"));
      else {
        const m = this.mode(slot), off = attached || this.busySetting || !this.setFloppy || !this.canSetFloppy();
        const pick = (on) => { if (m === on) return; slot.want = on === this.floppy() ? null : on; slot.msg = ""; this.draw(); this.root.querySelector(`[data-slot="disk"] [data-floppy="${on}"]`)?.focus(); };
        const b = (on, text) => el("button", { type: "button", class: "mode", "data-floppy": String(on), "aria-pressed": String(m === on), disabled: off, onclick: () => pick(on) }, text);
        as = el("div", { class: "modes", role: "group", "aria-label": t("mAsGroup") }, b(true, t("mFloppy")), b(false, t("mUsb")));
      }
      return el("div", { class: "drive", "data-slot": slot.kind },
        el("h3", {}, title), hint ? el("p", { class: "hint" }, hint) : null, file, as, ro,
        el("div", { class: "row" }, button, save), el("p", { class: "state", role: "status" }, lines.join(" · ")));
    };
    const drives = this.state === "ready" && this.drives.length ? el("p", { class: "hint" }, this.drives.map((d) => `${{ 1: "USB", 2: "CD/DVD", 4: "Floppy" }[d.type] || d.type}: ${d.status === 0 ? t("mFree") : t("mBusyDrive")}`).join(", ")) : null;
    const focused = this.root.contains(document.activeElement) ? document.activeElement.closest("[data-slot]")?.dataset.slot : null;
    this.root.replaceChildren(...[
      el("h2", {}, t("media")),
      status ? el("p", { class: "mstatus", role: "status" }, status) : null,
      el("div", { class: "drives" }, card(s.cd, t("mCd"), null, ".iso,application/x-iso9660-image"), card(s.disk, t("mDisk"), t("mDiskHint"), ".img,.ima,.raw,.bin,.vfd")),
      drives,
      el("p", { class: "hint" }, t("mKeep"), this.settings ? [" ", el("a", { href: this.settings }, t("mSettings"))] : null),
    ].filter(Boolean));
    if (focused) this.root.querySelector(`[data-slot="${focused}"] button`)?.focus();
  }

  // ---- session
  async connect() {
    if (this.state === "ready" || this.state === "connecting") return this.ready;
    this.state = "connecting";
    this.draw();
    this.ready = (async () => {
      let c;
      try {
        c = await this.credentials();
      } catch (e) {
        throw this.fail(e.message === "console" ? this.t("nLost") : this.t("mLogin", { n: "-" }));
      }
      return new Promise((ok, no) => {
        const ws = (this.ws = new WebSocket(typeof this.url === "function" ? this.url() : this.url, "idrac6-media.v1"));
        ws.binaryType = "arraybuffer";
        ws.onopen = () => ws.send(JSON.stringify({ t: "login", user: c.user, password: c.password }));
        ws.onmessage = ({ data }) => {
          if (ws !== this.ws) return;
          if (typeof data === "string") {
            let m;
            try { m = JSON.parse(data); } catch { return; }
            if (m.t === "end") this.fail(this.t("end_error"));
            return;
          }
          const p = new Uint8Array(data), v = new DataView(data);
          if (p.length < 10) return;
          const type = v.getUint16(8);
          if (type === T.LOGIN_STATUS) {
            if (p[12] === 0) {
              this.state = "ready";
              this.send(packet(OUT.INFO, [0xff, 0xff]));
              this.draw();
              ok();
            } else no(this.fail(this.t("mLogin", { n: p[12] })));
            return;
          }
          this.packet(type, p, v);
        };
        ws.onclose = () => {
          if (ws !== this.ws) return;
          this.ws = null;
          if (this.state === "connecting") no(this.fail(this.t("nLost")));
          else if (this.state === "ready") this.fail(this.t("nLost"));
        };
      });
    })();
    return this.ready;
  }

  fail(why) {
    this.state = "failed";
    this.why = why;
    for (const s of Object.values(this.slots)) s.disk = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.pending?.reject(new Error(why));
    this.pending = null;
    this.draw();
    return new Error(why);
  }

  send(p) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(p);
  }

  packet(type, p, v) {
    switch (type) {
      case T.INFO: {
        const n = v.getUint16(12);
        this.drives = [];
        for (let i = 0; i < n && 14 + 4 * i + 3 < p.length; i++) this.drives.push({ type: p[14 + 4 * i], status: p[15 + 4 * i] });
        const w = this.pending;
        if (w) {
          this.pending = null;
          w.resolve();
        }
        this.draw();
        break;
      }
      case T.READ:
        this.serialise(() => this.read(v.getUint16(10), v.getUint32(12), v.getUint32(16), v.getUint32(20)));
        break;
      case T.WRITE:
        this.serialise(() => this.write(v.getUint16(10), v.getUint32(12), v.getUint32(16), p.subarray(20)));
        break;
      case T.DEVICE_STATUS: {
        const disk = v.getUint16(10), st = v.getInt32(12);
        if (DEVICE_ERRORS.has(st)) this.lost(disk, this.t("mDevice", { n: st }));
        break;
      }
      case T.REQUEST_RELEASE: {
        const disk = v.getUint16(10);
        this.send(packet(OUT.RELEASE, u16(disk)));
        this.lost(disk, this.t("mRequested"));
        break;
      }
      case T.CONFIG:
        if (p.length >= 21 && v.getUint32(12) === 1) {
          this.forcedReadOnly = p[20] === 1;
          this.draw();
        }
        break;
      case T.DISCONNECT:
        this.fail(DISCONNECT[p[12]] || this.t("end_error"));
        break;
    }
  }

  lost(disk, msg) {
    for (const s of Object.values(this.slots)) {
      if (s.disk === disk) {
        s.disk = null;
        s.msg = msg;
      }
    }
    this.draw();
  }

  // One answer at a time, in the order of the requests.
  serialise(f) {
    this.queue = this.queue.then(f).catch((e) => console.error(e));
  }

  slotOf(disk) { return Object.values(this.slots).find((s) => s.disk === disk); }

  async bytes(slot, from, len) {
    const f = slot.file, end = Math.min(f.size, from + len);
    const out = new Uint8Array(len);
    if (from < end) out.set(new Uint8Array(await f.slice(from, end).arrayBuffer()));
    if (slot.overlay.size) {
      const bs = slot.g.bs;
      for (let b = Math.floor(from / bs); b * bs < from + len; b++) {
        const o = slot.overlay.get(b);
        if (o) out.set(o, b * bs - from);
      }
    }
    return out;
  }

  async read(disk, start, blocks, factor) {
    const slot = this.slotOf(disk);
    const status = (s) => this.send(packet(OUT.CLIENT_STATUS, [...u16(disk), ...u32(s)]));
    if (!slot) return status(2);
    const { bs, lba, blocks: total } = slot.g;
    if (start >= total || blocks * bs > 16 << 20) return status(2);
    const per = Math.max(1, Math.min(factor || blocks, Math.floor(CHUNK / bs)));
    for (let s = start, left = blocks; left > 0; ) {
      const n = Math.min(left, per);
      const data = await this.bytes(slot, (s + lba) * bs, n * bs);
      if (slot.disk !== disk) return;
      this.send(packet(OUT.READ_DATA, [...u16(disk), ...u32(s), ...u32(n), ...data]));
      slot.read += data.length;
      s += n;
      left -= n;
    }
    status(0);
    this.stats();
  }

  async write(disk, start, blocks, data) {
    const slot = this.slotOf(disk);
    const status = (s) => this.send(packet(OUT.CLIENT_STATUS, [...u16(disk), ...u32(s)]));
    if (!slot || slot.ro || slot.kind !== "disk") return status(3);
    const { bs, lba, blocks: total } = slot.g;
    if (data.length < blocks * bs || start + blocks > total) return status(3);
    for (let i = 0; i < blocks; i++) slot.overlay.set(start + lba + i, data.slice(i * bs, (i + 1) * bs));
    slot.written += blocks * bs;
    status(0);
    this.stats();
  }

  stats() {
    if (this.statTimer) return;
    this.statTimer = setTimeout(() => {
      this.statTimer = null;
      for (const s of Object.values(this.slots)) {
        const e = this.root.querySelector(`[data-slot="${s.kind}"] .state`);
        if (e && s.disk !== null) e.textContent = [this.t("mAttached", { name: s.file.name }), this.t("mStats", { read: human(s.read), written: human(s.written) }), s.overlay.size ? this.t("mChanged", { n: s.overlay.size }) : ""].filter(Boolean).join(" · ");
      }
    }, 500);
  }

  // ---- attach, detach
  async info() {
    await this.connect();
    await new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.send(packet(OUT.INFO, [0xff, 0xff]));
    });
  }

  // A free drive for the slot: a CD/DVD drive, or for a disk the type of the floppy setting (null: either).
  driveFor(slot, floppy) {
    const used = new Set(Object.values(this.slots).map((s) => s.disk));
    return this.drives.findIndex((d, n) => d.status === 0 && !used.has(n) && (slot.kind === "cd" ? d.type === 2 : floppy === true ? d.type === 4 : floppy === false ? d.type === 1 : d.type === 1 || d.type === 4));
  }

  // The other floppy mode: Dell's setting written first, then the drive list asked again until the iDRAC offers that
  // type (a new media session if needed, when nothing else is attached). Nothing is attached when it fails.
  async switchMode(slot, on) {
    if (!this.setFloppy || !this.canSetFloppy()) { slot.msg = this.t("mNoRight"); return false; }
    this.busySetting = true;
    slot.msg = this.t("mSetting");
    this.draw();
    try {
      await this.setFloppy(on);
    } catch (e) {
      slot.msg = this.t("mSetFailed", { why: e.message });
      slot.want = null; // the buttons show the setting as read again
      return false;
    } finally {
      this.busySetting = false;
    }
    slot.want = null;
    for (let i = 0; i < 20; i++) {
      try {
        if (i === 10 && !Object.values(this.slots).some((s) => s.disk !== null)) { this.close(); this.state = "off"; }
        await this.info();
      } catch { /* said by the session */ }
      if (this.driveFor(slot, on) >= 0) { slot.msg = ""; return true; }
      await new Promise((z) => setTimeout(z, 1000));
    }
    slot.msg = this.t(on ? "mNoFloppy" : "mNoUsb");
    return false;
  }

  async attach(slot) {
    slot.msg = "";
    const want = slot.kind === "disk" ? slot.want : null;
    if (want !== null && want !== this.floppy()) {
      const done = await this.switchMode(slot, want);
      this.draw();
      if (!done) return;
    }
    try {
      await this.info();
    } catch {
      return;
    }
    const i = this.driveFor(slot, want);
    if (i < 0) {
      slot.msg = this.t("mNoDrive");
      return this.draw();
    }
    const f = slot.file;
    if (slot.kind === "cd") {
      const blocks = Math.ceil(f.size / 2048);
      if (!blocks || blocks > 0xffffffff) return this.refuse(slot);
      slot.g = { bs: 2048, blocks, lba: 0 };
      this.send(packet(OUT.MAP_CD, [...u16(i), ...u32(2048), ...u32(blocks), 1, Math.min(blocks, 255), ...u16(TOC.length), ...TOC]));
    } else {
      const total = Math.floor(f.size / 512);
      if (total < 1 || total > 0xffffffff) return this.refuse(slot);
      const s0 = new Uint8Array(await f.slice(0, 512).arrayBuffer());
      const g = (slot.g = diskGeometry(s0, total, this.drives[i].type === 4));
      const ro = slot.ro || this.forcedReadOnly ? 1 : 0;
      slot.ro = !!ro;
      this.send(packet(OUT.MAP_DISK, [...u16(i), ...u32(512), ...u32(g.blocks), ro, Math.min(g.blocks, 255), ...u16(g.cyl), g.heads, g.sectors]));
    }
    slot.disk = i;
    slot.read = slot.written = 0;
    if (slot.kind === "disk") slot.overlay = new Map();
    this.draw();
  }

  refuse(slot) {
    slot.msg = this.t("mTooBig");
    this.draw();
  }

  async detach(slot) {
    if (slot.disk === null) return;
    if (!(await this.ask(this.t("mDetachAsk", { name: slot.file.name })))) return;
    if (slot.disk === null) return;
    this.send(packet(OUT.RELEASE, u16(slot.disk)));
    slot.disk = null;
    this.draw();
  }

  // The image with the blocks the server changed, as a new file.
  saveChanged(slot) {
    const bs = slot.g.bs, keys = [...slot.overlay.keys()].sort((a, b) => a - b), parts = [];
    let at = 0;
    for (const k of keys) {
      if (k * bs > at) parts.push(slot.file.slice(at, k * bs));
      parts.push(slot.overlay.get(k));
      at = (k + 1) * bs;
    }
    if (at < slot.file.size) parts.push(slot.file.slice(at));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(parts));
    a.download = slot.file.name.replace(/(\.\w+)?$/, "-changed$1");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  close() {
    for (const s of Object.values(this.slots)) if (s.disk !== null) this.send(packet(OUT.RELEASE, u16(s.disk)));
    const ws = this.ws;
    this.ws = null;
    this.state = "off";
    if (ws) setTimeout(() => ws.close(1000), 100);
  }
}
