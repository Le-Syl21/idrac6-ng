// The demo's server behind the virtual console: an object that behaves as the console's WebSocket (console.js
// opts.socket) and plays a server in text mode, 80 x 25. It reads the keys the console sends (HID usages, docs/console.md
// "Page to relay") with the keyboard layout chosen for the server, and writes them on its screen. Its screen goes to the
// demo's decoder-worker.js (screen-worker.js), which draws it.
import { defaultLayout, knownLayout, strokes } from '../console/keys.js';

const COLS = 80, ROWS = 25, HOST = 'demo-server';
const SHIFT = new Set([0xe1, 0xe5]), CTRL = new Set([0xe0, 0xe4]), ALT = 0xe2, ALTGR = 0xe6;
const U = { enter: 0x28, esc: 0x29, back: 0x2a, tab: 0x2b, caps: 0x39, del: 0x4c, numlock: 0x53, scroll: 0x47, kpEnter: 0x58 };
const F = (n) => (n <= 12 ? 0x39 + n : 0x5b + n);
// The keypad, Num Lock on.
const KEYPAD = { 0x54: '/', 0x55: '*', 0x56: '-', 0x57: '+', 0x62: '0', 0x63: '.', 0x67: '=' };
for (let i = 1; i <= 9; i++) KEYPAD[0x58 + i] = String(i);

// The server's layout: the console's one setting (console.js), or what older pages kept.
export function serverLayout() {
  const lang = document.documentElement.lang;
  try {
    const get = (k) => knownLayout(localStorage.getItem('console.' + k));
    return get('layout') ?? get('paste') ?? get('legend') ?? defaultLayout(lang);
  } catch {
    return defaultLayout(lang);
  }
}

// strokes() inverted: a sequence of strokes ("mods:usage" joined by spaces) -> character, and the prefixes (dead keys).
const tables = new Map();
const modsOf = (mods) => (mods.some((u) => SHIFT.has(u)) ? 'S' : '') + (mods.includes(ALTGR) ? 'G' : '');
function table(layout) {
  if (!tables.has(layout)) {
    const full = new Map(), prefix = new Set();
    for (const [c, seq] of strokes(layout)) {
      const keys = seq.map(([mods, usage]) => `${modsOf(mods)}:${usage}`);
      const k = keys.join(' ');
      if (!full.has(k)) full.set(k, c);
      for (let i = 1; i < keys.length; i++) prefix.add(keys.slice(0, i).join(' '));
    }
    tables.set(layout, { full, prefix });
  }
  return tables.get(layout);
}

class Screen {
  constructor() { this.clear(); }
  clear() { this.rows = Array.from({ length: ROWS }, () => ' '.repeat(COLS)); this.x = this.y = 0; }
  put(c) {
    if (c === '\n') { this.x = 0; this.y++; } else {
      if (this.x >= COLS) { this.x = 0; this.y++; }
      this.scroll();
      const r = this.rows[this.y];
      this.rows[this.y] = r.slice(0, this.x) + c + r.slice(this.x + 1);
      this.x++;
    }
    this.scroll();
  }
  scroll() { while (this.y >= ROWS) { this.rows.shift(); this.rows.push(' '.repeat(COLS)); this.y--; } }
  write(text) { for (const c of text) this.put(c); }
  back() {
    if (this.x === 0) { if (this.y === 0) return; this.y--; this.x = COLS; }
    this.x--;
    const r = this.rows[this.y];
    this.rows[this.y] = r.slice(0, this.x) + ' ' + r.slice(this.x + 1);
  }
}

const POST = (tag) => [
  '',
  '  Demo Server 510                                   BIOS Version 1.0.0',
  '  (fictitious machine of the idrac6-ng demo)',
  '',
  '  2 x Quad-Core Processor 2.40 GHz, 32768 MB memory',
  `  Service Tag: ${tag}`,
  '',
  '  iDRAC6 Configuration Utility 1.70',
  '  IPv4 address .......... 192.0.2.10',
  '  Press <Ctrl-E> for Remote Access Setup within 5 sec.....',
  '',
  '',
  '  F2 = System Setup           F10 = System Services',
  '  F11 = BIOS Boot Manager     F12 = PXE Boot',
];
const BOOT = [
  'Loading Linux 6.1.0-28-amd64 ...',
  'Loading initial ramdisk ...',
  '[    0.000000] Linux version 6.1.0-28-amd64 (demo)',
  '[    1.204113] megaraid_sas 0000:03:00.0: FW now in Ready state',
  '[    2.511870] bnx2 0000:01:00.0 eno1: Broadcom NetXtreme II BCM5709',
  '[  OK  ] Started systemd-journald.service - Journal Service.',
  '[  OK  ] Reached target local-fs.target - Local File Systems.',
  '[  OK  ] Started networking.service - Raise network interfaces.',
  '[  OK  ] Started ssh.service - OpenBSD Secure Shell server.',
  '[  OK  ] Reached target multi-user.target - Multi-User System.',
];
const HELP = 'Commands of this demo: help, ls, uname -a, date, whoami, hostname, echo, clear, uptime, exit, reboot, poweroff';
const LS = 'backup.sh  notes.txt  www';

class Server {
  readyState = 0;
  binaryType = 'blob';
  onopen = null; onmessage = null; onclose = null;
  #timers = new Set(); #screen = new Screen(); #held = new Set(); #pending = '';
  #caps = false; #num = true; #scroll = false; #on = true; #mode = 'login'; #line = ''; #user = ''; #tty = 1; #inv = [];
  #dirty = false; #since = Date.now();

  constructor(layout) {
    this.layout = layout;
    this.#later(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.({});
    }, 350);
  }

  // ---- what the console sends
  send(m) {
    if (this.readyState !== 1) return;
    if (typeof m === 'string') {
      let j = null; try { j = JSON.parse(m); } catch { /* not ours */ }
      if (j?.t === 'login') this.#hello();
      return;
    }
    const b = new Uint8Array(m instanceof ArrayBuffer ? m : m.buffer, m.byteOffset ?? 0, m.byteLength);
    if (b[0] === 1 && b.length === 4) this.#key(b[1] === 1, (b[2] << 8) | b[3]);
    else if (b[0] === 5) this.#frame(true);
    else if (b[0] === 6) this.#held.clear();
    else if (b[0] === 9 && b.length === 2) this.#power(b[1]);
  }

  close() {
    this.readyState = 3;
    for (const t of this.#timers) clearTimeout(t);
    this.#timers.clear();
  }

  // ---- to the console
  #text(o) { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(o) }); }
  #frame(now = false) {
    if (now) { this.#dirty = false; return this.#emit(); }
    if (this.#dirty) return;
    this.#dirty = true;
    this.#later(() => { this.#dirty = false; this.#emit(); }, 16);
  }
  #emit() {
    if (this.readyState !== 1) return;
    const s = this.#screen;
    const body = this.#on ? { mode: 'text', rows: s.rows, cx: s.x, cy: s.y, cursor: this.#mode !== 'busy', inv: this.#inv } : { mode: 'off' };
    this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(body)).buffer });
  }
  #leds() { this.#text({ t: 'leds', num: this.#num, caps: this.#caps, scroll: this.#scroll }); }
  #later(f, ms) { const t = setTimeout(() => { this.#timers.delete(t); f(); }, ms); this.#timers.add(t); }
  #wait(ms) { return new Promise((ok) => this.#later(ok, ms)); }

  #hello() {
    this.#text({ t: 'hello', v: 1, name: HOST });
    this.#text({ t: 'power', state: this.#on ? 1 : 2 });
    this.#leds();
    this.#loginScreen();
  }

  // ---- screens
  #loginScreen(note = '') {
    const s = this.#screen;
    s.clear(); this.#inv = [];
    s.write(`Debian GNU/Linux 12 ${HOST} tty${this.#tty}\n\n`);
    s.write('idrac6-ng demo: a fictitious server, nothing leaves your browser.\n');
    s.write('Any user name and password will do. Try Keyboard, Shortcuts, Type text, Power.\n\n');
    if (note) s.write(note + '\n\n');
    this.#prompt('login');
  }
  #prompt(mode = this.#mode) {
    this.#mode = mode; this.#line = '';
    if (mode === 'login') this.#screen.write(`${HOST} login: `);
    else if (mode === 'password') this.#screen.write('Password: ');
    else if (mode === 'shell') this.#screen.write(`${this.#user}@${HOST}:~$ `);
    this.#frame();
  }

  async #boot(from = 'reset') {
    const me = (this.#bootId = (this.#bootId || 0) + 1);
    const alive = () => me === this.#bootId && this.readyState === 1;
    const s = this.#screen;
    this.#mode = 'busy';
    if (from === 'shutdown' || from === 'reboot') {
      s.write('\n');
      for (const l of ['[  OK  ] Stopped ssh.service - OpenBSD Secure Shell server.', '[  OK  ] Stopped networking.service - Raise network interfaces.', '[  OK  ] Reached target shutdown.target - System Shutdown.',
        from === 'reboot' ? '[  OK  ] Finished systemd-reboot.service - System Reboot.' : '[  OK  ] Finished systemd-poweroff.service - System Power Off.']) {
        await this.#wait(260); if (!alive()) return;
        s.write(l + '\n'); this.#frame();
      }
      await this.#wait(500); if (!alive()) return;
      if (from === 'shutdown') return this.#off();
    }
    // a few seconds without picture, then the BIOS
    this.#on = false; this.#frame(); this.#text({ t: 'power', state: 1 });
    await this.#wait(1200); if (!alive()) return;
    this.#on = true; s.clear(); this.#inv = [1];
    for (const l of POST('DEMO123')) s.write(l + '\n');
    this.#frame();
    this.#mode = 'post';
    await this.#wait(3500); if (!alive()) return;
    this.#mode = 'busy'; s.clear(); this.#inv = [];
    for (const l of BOOT) {
      await this.#wait(180 + Math.random() * 220); if (!alive()) return;
      s.write(l + '\n'); this.#frame();
    }
    await this.#wait(500); if (!alive()) return;
    this.#since = Date.now(); this.#tty = 1;
    this.#loginScreen();
  }
  #off() {
    this.#bootId = (this.#bootId || 0) + 1;
    this.#on = false; this.#mode = 'busy';
    this.#text({ t: 'power', state: 2 });
    this.#frame();
  }
  #bootId = 0;

  // 09 action: 1 on, 2 off, 3 cycle, 4 reset, 5 graceful shutdown. The console asked first.
  #power(a) {
    if (a === 1) { if (!this.#on && this.#mode === 'busy') void this.#boot('on'); else this.#text({ t: 'power', state: 1 }); }
    else if (a === 2) this.#off();
    else if (a === 3 || a === 4) void this.#boot('reset');
    else if (a === 5) { if (this.#on) void this.#boot('shutdown'); }
  }

  // ---- keys
  #key(down, usage) {
    if (!down) { this.#held.delete(usage); return; }
    this.#held.add(usage);
    if (usage >= 0xe0 && usage <= 0xe7) return;
    const held = [...this.#held];
    const shift = held.some((u) => SHIFT.has(u)), ctrl = held.some((u) => CTRL.has(u)), alt = this.#held.has(ALT), altgr = this.#held.has(ALTGR);
    if (usage === U.caps) { this.#caps = !this.#caps; return this.#leds(); }
    if (usage === U.numlock) { this.#num = !this.#num; return this.#leds(); }
    if (usage === U.scroll) { this.#scroll = !this.#scroll; return this.#leds(); }
    if (!this.#on) return;
    // Ctrl + Alt: Delete restarts, F1 to F7 change the console.
    if (ctrl && alt) {
      if (usage === U.del) { if (this.#mode !== 'busy' && this.#mode !== 'post') void this.#boot('reboot'); return; }
      for (let n = 1; n <= 7; n++) if (usage === F(n) && this.#mode !== 'busy' && this.#mode !== 'post') { this.#tty = n; return this.#loginScreen(); }
      return;
    }
    if (this.#mode === 'post') return this.#postKey(usage, ctrl);
    if (this.#mode === 'busy') return;
    if (ctrl && !altgr) return this.#control(usage);
    if (usage === U.enter || usage === U.kpEnter) return this.#enter();
    if (usage === U.back) {
      if (this.#line) { this.#line = [...this.#line].slice(0, -1).join(''); if (this.#mode !== 'password') this.#screen.back(); this.#frame(); }
      return;
    }
    if (usage === U.tab || alt) return;
    let c = KEYPAD[usage] !== undefined ? (this.#num || !/\d|\./.test(KEYPAD[usage]) ? KEYPAD[usage] : '') : this.#char(usage, shift, altgr);
    if (!c) return;
    if (this.#line.length >= 200) return;
    this.#line += c;
    if (this.#mode !== 'password') this.#screen.write(c);
    this.#frame();
  }

  // What the stroke writes in the server's layout; dead keys wait for the next one.
  #char(usage, shift, altgr) {
    const { full, prefix } = table(this.layout());
    const letter = usage >= 0x04 && usage <= 0x1d;
    const k = `${(shift !== (this.#caps && letter)) ? 'S' : ''}${altgr ? 'G' : ''}:${usage}`;
    const seq = this.#pending ? `${this.#pending} ${k}` : k;
    if (full.has(seq) && !prefix.has(seq)) { this.#pending = ''; return full.get(seq); }
    if (prefix.has(seq)) { this.#pending = seq; return ''; }
    if (this.#pending) { this.#pending = ''; return this.#char(usage, shift, altgr); }
    return full.get(k) ?? '';
  }

  #postKey(usage, ctrl) {
    const what = { [F(2)]: 'System Setup', [F(10)]: 'System Services', [F(11)]: 'BIOS Boot Manager', [F(12)]: 'PXE Boot' }[usage] ?? (ctrl && usage === 0x08 ? 'Remote Access Setup' : '');
    if (!what) return;
    const s = this.#screen;
    s.y = 11; s.x = 0; s.rows[11] = `  Entering ${what}... (not part of the demo: the boot goes on)`.padEnd(COLS);
    this.#frame();
  }

  #control(usage) {
    const s = this.#screen;
    if (usage === 0x06) { s.write('^C\n'); return this.#prompt(); } // C
    if (usage === 0x0f) { const line = this.#line; s.clear(); this.#prompt(); this.#line = line; if (this.#mode !== 'password') s.write(line); return this.#frame(); } // L
    if (usage === 0x07 && !this.#line && this.#mode === 'shell') { s.write('logout\n'); return this.#loginScreen(); } // D
    if (usage === 0x18) { if (this.#mode !== 'password') for (let i = 0; i < [...this.#line].length; i++) s.back(); this.#line = ''; return this.#frame(); } // U
  }

  #enter() {
    const s = this.#screen, line = this.#line;
    s.write('\n');
    if (this.#mode === 'login') {
      if (!line.trim()) return this.#prompt('login');
      this.#user = line.trim().replace(/\s+/g, '_').slice(0, 32);
      return this.#prompt('password');
    }
    if (this.#mode === 'password') {
      s.write(`Linux ${HOST} 6.1.0-28-amd64 #1 SMP Debian 6.1.119-1 x86_64\n\n`);
      s.write('The few commands of this demo answer from your browser: type "help".\n');
      return this.#prompt('shell');
    }
    this.#run(line.trim());
  }

  #run(cmd) {
    const s = this.#screen, [name = '', ...args] = cmd.split(/\s+/);
    const say = (x) => s.write(x + '\n');
    switch (name) {
      case '': break;
      case 'help': say(HELP); break;
      case 'ls': say(LS); break;
      case 'uname': say(args.includes('-a') ? `Linux ${HOST} 6.1.0-28-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.1.119-1 x86_64 GNU/Linux` : 'Linux'); break;
      case 'date': say(new Date().toString().replace(/ \(.*\)$/, '')); break;
      case 'whoami': say(this.#user); break;
      case 'hostname': say(HOST); break;
      case 'echo': say(args.join(' ')); break;
      case 'uptime': { const m = Math.floor((Date.now() - this.#since) / 60000); say(` ${new Date().toTimeString().slice(0, 8)} up ${m} min,  1 user,  load average: 0.08, 0.03, 0.01`); break; }
      case 'clear': s.clear(); break;
      case 'exit': case 'logout': return this.#loginScreen();
      case 'reboot': return void this.#boot('reboot');
      case 'poweroff': case 'halt': case 'shutdown': return void this.#boot('shutdown');
      case 'sudo': say(`[sudo] this demo has no root: try "${args.join(' ') || 'help'}" alone.`); break;
      default: say(`-bash: ${name}: command not found`);
    }
    this.#prompt('shell');
  }
}

// console.js opts.socket: (url, protocol) -> the demo's server. layout(): the keyboard layout of the server.
export const demoSocket = (layout = serverLayout) => () => new Server(layout);
