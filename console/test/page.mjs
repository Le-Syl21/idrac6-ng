// Runs the page against the replayer in a real browser. See docs/console.md.
// env: RELAY (binary), WEB, DATA (made by `relay-dev gen`), OUT (screenshots), BROWSER
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
const pw = createRequire(process.env.NODE_MODULES + "/x.js")("playwright");

const { RELAY, WEB, DATA, OUT, BROWSER = "chromium" } = process.env;
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 8700;

function serve(file, ...args) {
  port++;
  const p = spawn(RELAY, ["serve", file, "--web", WEB, "--port", String(port), ...args]);
  const r = { url: `http://127.0.0.1:${port}/`, log: [], kill: () => p.kill() };
  let rest = "";
  p.stdout.on("data", (d) => {
    const lines = (rest + d).split("\n");
    rest = lines.pop();
    r.log.push(...lines);
  });
  p.stderr.on("data", (d) => console.log("relay:", String(d).trim()));
  r.until = async (line, ms = 8000) => {
    for (let i = 0; i < ms / 25; i++) {
      if (r.log.includes(line)) return true;
      await sleep(25);
    }
    return false;
  };
  return r;
}

function reference(path) {
  const b = readFileSync(path);
  return { w: b.readUInt32LE(0), h: b.readUInt32LE(4), px: b.subarray(8) };
}

// Differing pixels between the canvas of the page and a reference.
async function compare(page, ref) {
  let n;
  for (let i = 0; i < 12 && n !== 0; i++) {
    await page.waitForTimeout(250);
    n = await compareOnce(page, ref);
  }
  return n;
}
async function compareOnce(page, ref) {
  const { w, h, data } = await page.evaluate(() => {
    const s = document.getElementById("screen");
    const c = document.createElement("canvas");
    c.width = s.width;
    c.height = s.height;
    const x = c.getContext("2d");
    x.drawImage(s, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let out = "";
    for (let i = 0; i < d.length; i += 8192) out += String.fromCharCode(...d.subarray(i, i + 8192));
    return { w: c.width, h: c.height, data: btoa(out) };
  });
  if (w !== ref.w || h !== ref.h) return `size ${w}x${h}`;
  const got = Buffer.from(data, "base64");
  let n = 0;
  for (let i = 0; i < ref.px.length; i += 4) if (got.readUInt32LE(i) !== ref.px.readUInt32LE(i)) n++;
  return n;
}

const browser = await pw[BROWSER].launch({ args: BROWSER === "chromium" ? ["--no-sandbox"] : [] });
async function open(url, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR", acceptDownloads: true, ...opt });
  const page = await ctx.newPage();
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !(BROWSER === "webkit" && m.text().startsWith("Refused to apply a stylesheet")) /* Playwright's own, for screenshots */ && check(false, "console: " + m.text()));
  page.on("pageerror", (e) => check(false, "page error: " + e.message));
  page.on("request", (r) => check(/^(http|ws):\/\/127\.0\.0\.1|^blob:|^data:/.test(r.url()) || false, "request " + r.url().slice(0, 60)));
  await page.goto(url);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${BROWSER}-${name}.png` });

// ---- pictures
const oracle = (file, until) => {
  const out = `/tmp/ref-${until}.rgba`;
  execFileSync(RELAY, ["picture", file, out, "--until", String(until)]);
  return reference(out);
};
for (const codec of ["dvc", "aspeed"]) {
  for (const [name, until] of [["boot", 2000], ["login", 3700], ["picture", 9999]]) {
    for (const mode of ["", "?paint=page"]) {
      const r = serve(`${DATA}/${codec}.i6rec`, "--until", String(until), "--speed", "4");
      await sleep(150);
      const page = await open(r.url + mode);
      await r.until("end of recording");
      const ref = codec === "dvc" ? reference(`${DATA}/${name}.rgba`) : oracle(`${DATA}/aspeed.i6rec`, until);
      const n = await compare(page, ref);
      check(n === 0, `${codec} ${name} ${mode || "worker"} ${ref.w}x${ref.h}: ${n} pixels differ`);
      const said = await page.locator("#lcd-size").textContent();
      check(said === `${ref.w} × ${ref.h}`, `size shown: ${said}`);
      if (!mode) await shot(page, `${codec}-${name}`);
      await page.context().close();
      r.kill();
    }
  }
}

// ---- input
{
  const r = serve(`${DATA}/dvc.i6rec`, "--speed", "20");
  await sleep(150);
  const page = await open(r.url);
  await r.until("end of recording");
  await page.waitForTimeout(300);
  check(await r.until("focus 1"), "focus announced");
  const keys = () => r.log.filter((l) => l.startsWith("key"));
  const since = async (f, wait = 300) => {
    const n = keys().length;
    await f();
    await page.waitForTimeout(wait);
    return keys().slice(n).join(", ");
  };
  const expect = (got, want, what) => check(got === want, `${what}: ${got}`);
  await page.locator("#screen").click({ position: { x: 10, y: 10 } });

  // A French keyboard: the key gives its position, not its letter.
  const azerty = (code, key) => (t) => page.evaluate(([c, k, t]) => document.getElementById("screen").dispatchEvent(new KeyboardEvent(t, { code: c, key: k, bubbles: true, cancelable: true })), [code, key, t]);
  for (const [code, key, hid] of [["KeyQ", "a", "0x14"], ["Semicolon", "m", "0x33"], ["Digit2", "é", "0x1f"], ["IntlBackslash", "<", "0x64"], ["KeyM", ",", "0x10"]]) {
    const send = azerty(code, key);
    expect(await since(async () => { await send("keydown"); await send("keyup"); }), `key down ${hid}, key up ${hid}`, `AZERTY ${key}`);
  }
  // Real key presses of the browser, Tab included.
  expect(await since(() => page.keyboard.press("Tab")), "key down 0x2b, key up 0x2b", "Tab goes to the server");
  expect(await since(() => page.keyboard.press("F5")), "key down 0x3e, key up 0x3e", "F5 goes to the server");
  expect(await since(() => page.keyboard.press("Control+KeyC")), "key down 0xe0, key down 0x06, key up 0x06, key up 0xe0", "Ctrl+C");
  expect(await since(async () => { for (let i = 0; i < 4; i++) await page.keyboard.down("KeyW"); await page.keyboard.up("KeyW"); }), "key down 0x1a, key up 0x1a", "repeats are the server's");
  expect(await since(async () => { await page.keyboard.down("KeyD"); await page.keyboard.down("ShiftLeft"); await page.evaluate(() => document.activeElement.blur()); }),
    "key down 0x07, key down 0xe1, key up 0xe1, key up 0x07", "blur releases");
  await page.keyboard.up("KeyD");
  await page.keyboard.up("ShiftLeft");
  await page.locator("#screen").focus();
  await page.keyboard.press("CapsLock");
  await page.waitForTimeout(150);
  check((await page.locator("#lcd-extra").textContent()).includes("Maj"), "Caps Lock light shown");
  await page.keyboard.press("CapsLock");
  expect(await since(() => page.keyboard.press("Control+Alt+Shift")), "key down 0xe0, key down 0xe2, key down 0xe1, key up 0xe1, key up 0xe2, key up 0xe0", "escape chord");
  check(await page.evaluate(() => document.activeElement.id === "b-osk"), "escape chord gives the keyboard back");

  // Mouse.
  const box = await page.locator("#screen").boundingBox();
  const mouse = async (f) => {
    const n = r.log.length;
    await f();
    await page.waitForTimeout(200);
    return r.log.slice(n).filter((l) => l.startsWith("mouse"));
  };
  let m = await mouse(() => page.mouse.move(box.x + box.width / 2, box.y + box.height / 2));
  check(/^mouse abs 51[12] 38[345] buttons 0 wheel 0$/.test(m.at(-1)), "mouse centre: " + m.at(-1));
  m = await mouse(() => page.mouse.click(box.x + 2, box.y + 2, { button: "right" }));
  check(m.some((l) => /buttons 2/.test(l)) && /buttons 0/.test(m.at(-1)), "right click: " + m.join(", "));
  m = await mouse(() => page.mouse.wheel(0, 100));
  check(m.length === 1 && /wheel -1$/.test(m[0]), "wheel: " + m.join(", "));
  m = await mouse(async () => { await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down(); await page.mouse.down({ button: "right" }); await page.mouse.up({ button: "right" }); await page.mouse.up(); });
  const masks = m.map((l) => l.match(/buttons (\d)/)[1]).filter((v, i, a) => v !== a[i - 1]).join("");
  check(/^0?1310$/.test(masks), "two buttons together: " + masks);
  await page.locator("#b-mouse").click();
  if (await page.evaluate(() => new Promise((ok) => setTimeout(() => ok(!!document.pointerLockElement), 400)))) {
    check(await r.until("mouse origin"), "pointer lock: origin sent");
    m = await mouse(async () => { await page.mouse.move(400, 300); await page.mouse.move(430, 310); });
    check(m.length > 0 && m.every((l) => l.startsWith("mouse rel")), "relative: " + m.join(", "));
    m = await mouse(async () => { await page.mouse.down(); await page.mouse.up(); });
    const b = m.map((l) => l.match(/buttons (\d)/)[1]).filter((v, i, a) => v !== a[i - 1]).join("");
    check(/^0?10$/.test(b), "relative click: " + m.join(", "));
    await page.evaluate(() => document.exitPointerLock());
  } else console.log("--   pointer lock not granted in this browser");
  await page.locator("#b-mouse").click();

  // On-screen keyboard.
  await page.locator("#b-osk").click();
  const osk = (c) => page.locator(`#osk [data-code="${c}"]`);
  expect((await osk("KeyQ").textContent())[0], "A", "legend of KeyQ");
  expect(await osk("Digit0").textContent(), "à0@", "legend of Digit0");
  await page.locator("#screen").focus();
  expect(await since(() => osk("KeyQ").click()), "key down 0x14, key up 0x14", "on-screen A");
  check(await page.evaluate(() => document.activeElement.id === "screen"), "the screen keeps the focus");
  expect(await since(async () => { await osk("ControlLeft").click(); await osk("AltLeft").click(); await page.waitForTimeout(100); await shot(page, "osk-latched"); await osk("F2").click(); }),
    "key down 0xe0, key down 0xe2, key down 0x3b, key up 0x3b, key up 0xe0, key up 0xe2", "latched Ctrl Alt, F2");
  expect(await since(async () => { await osk("MetaLeft").click(); await osk("MetaLeft").click(); }), "key down 0xe3, key up 0xe3", "Win alone");
  expect(await since(async () => { await osk("AltRight").click(); await osk("Digit0").click(); }), "key down 0xe6, key down 0x27, key up 0x27, key up 0xe6", "AltGr à");
  await osk("KeyA").focus();
  expect(await since(() => page.keyboard.press("Enter")), "key down 0x04, key up 0x04", "on-screen key pressed from a keyboard");
  await page.locator("#s-layout").selectOption("us");
  expect(await osk("KeyQ").textContent(), "Q", "QWERTY legend");
  check(await osk("IntlBackslash").count() === 0, "no ISO key in QWERTY");
  await shot(page, "osk-qwerty");
  await page.locator("#s-layout").selectOption("bepo");
  expect((await osk("KeyQ").textContent())[0], "B", "BÉPO legend");
  check((await osk("BracketLeft").textContent()).includes("Z"), "BÉPO Z");
  await shot(page, "osk-bepo");
  await page.locator("#s-layout").selectOption("br");
  check(await osk("IntlRo").count() === 1, "ABNT2 key left of right Shift");
  await page.locator("#s-layout").selectOption("de");
  expect((await osk("KeyY").textContent())[0], "Z", "QWERTZ legend");
  check(await page.locator("#paste-layout").inputValue() === "de", "one layout for keys and typed text");
  await page.locator("#b-osk").click();

  // Shortcuts.
  await page.locator("#b-macros").click();
  await shot(page, "macros");
  expect(await since(() => page.getByRole("button", { name: "Ctrl + Alt + Suppr" }).click(), 500),
    "key down 0xe0, key down 0xe2, key down 0x4c, key up 0x4c, key up 0xe2, key up 0xe0", "Ctrl+Alt+Del");

  // Typed text, in several layouts.
  await page.locator("#b-paste").click();
  await page.locator("#paste-layout").selectOption("fr");
  await page.locator("#paste-text").fill("aé€ê日");
  check((await page.locator("#paste-warn").textContent()).includes("日"), "character without a key is announced");
  await shot(page, "paste");
  const typed = await since(async () => { await page.locator("#paste-go").click(); await page.waitForTimeout(900); });
  expect(typed, "key down 0x14, key up 0x14, key down 0x1f, key up 0x1f, key down 0xe6, key down 0x08, key up 0x08, key up 0xe6, key down 0x2f, key up 0x2f, key down 0x08, key up 0x08", "French text");
  await page.locator("#paste-layout").selectOption("us");
  await page.locator("#paste-text").fill("aZ|\n");
  expect(await since(async () => { await page.locator("#paste-go").click(); await page.waitForTimeout(900); }),
    "key down 0x04, key up 0x04, key down 0xe1, key down 0x1d, key up 0x1d, key up 0xe1, key down 0xe1, key down 0x31, key up 0x31, key up 0xe1, key down 0x28, key up 0x28", "US text");
  await page.locator("#paste-layout").selectOption("bepo");
  await page.locator("#paste-text").fill("bê");
  expect(await since(async () => { await page.locator("#paste-go").click(); await page.waitForTimeout(900); }),
    "key down 0x14, key up 0x14, key down 0x64, key up 0x64", "BÉPO text");
  check(await page.locator("#s-layout").inputValue() === "bepo", "the toolbar follows the dialog");
  await page.locator("#paste-cancel").click();

  // Views.
  await page.locator("#b-actual").click();
  let s = await page.locator("#screen").boundingBox();
  check(s.width === 1024 && s.height === 768, `1:1 is ${s.width}x${s.height}`);
  await page.locator("#b-fit").click();
  s = await page.locator("#screen").boundingBox();
  const st = await page.locator("#stage").boundingBox();
  check(s.width <= st.width && s.height <= st.height && Math.abs(s.width / s.height - 4 / 3) < 0.01, `fit is ${s.width}x${s.height}`);
  await page.locator("#b-full").click();
  await page.waitForTimeout(400);
  check(await page.evaluate(() => !!document.fullscreenElement), "full screen");
  await page.evaluate(() => document.exitFullscreen());

  // Files.
  const before = r.log.length;
  await page.locator("#b-refresh").click();
  await page.waitForTimeout(200);
  check(r.log.slice(before).includes("refresh"), "redraw asked");
  let [d] = await Promise.all([page.waitForEvent("download"), page.locator("#b-shot").click()]);
  await d.saveAs(`${OUT}/${BROWSER}-download.png`);
  const png = readFileSync(`${OUT}/${BROWSER}-download.png`);
  check(png.readUInt32BE(16) === 1024 && png.readUInt32BE(20) === 768, `screenshot ${d.suggestedFilename()} ${png.length} bytes`);
  await page.context().close();
  r.kill();
}

// ---- recording, across the resolution change
{
  const r = serve(`${DATA}/dvc.i6rec`);
  await sleep(150);
  const page = await open(r.url);
  await page.waitForTimeout(600);
  await page.locator("#b-record").click();
  await page.waitForTimeout(1200);
  await shot(page, "recording");
  await r.until("end of recording");
  await page.waitForTimeout(800);
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), page.locator("#b-record").click()]);
  if (!d) console.log("--   no film in this browser:", await page.locator("#notice-text").textContent(), await page.evaluate(() => typeof MediaRecorder));
  else {
  await d.saveAs(`${OUT}/${BROWSER}-film.webm`);
  const size = statSync(`${OUT}/${BROWSER}-film.webm`).size;
  // Played back: it must be a video that has pictures in it.
  const b64 = readFileSync(`${OUT}/${BROWSER}-film.webm`).toString("base64");
  const ctx = await browser.newContext();
  const viewer = await ctx.newPage();
  const v = await viewer.evaluate(async (b) => {
    const e = document.createElement("video");
    e.muted = true;
    e.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: "video/webm" }));
    await e.play();
    await new Promise((ok) => ((e.onended = ok), setTimeout(ok, 8000)));
    const c = document.createElement("canvas");
    c.width = e.videoWidth;
    c.height = e.videoHeight;
    c.getContext("2d").drawImage(e, 0, 0);
    const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < px.length; i += 4) seen.add(px[i] << 16 | px[i + 1] << 8 | px[i + 2]);
    return { w: c.width, h: c.height, t: e.currentTime, colours: seen.size };
  }, b64).catch((e) => ({ error: e.message }));
  check(size > 10000 && v.w > 0 && v.t > 2 && v.colours > 100, `film ${d.suggestedFilename()} ${size} bytes ${JSON.stringify(v)}`);
  await ctx.close();
  }
  await page.context().close();
  r.kill();
}

// ---- lost connection, then back
{
  const r = serve(`${DATA}/dvc.i6rec`, "--speed", "8", "--drop-after", "900");
  await sleep(150);
  const page = await open(r.url);
  await r.until("dropped on purpose");
  await page.waitForTimeout(300);
  check((await page.locator("#lcd").getAttribute("data-mood")) === "fault", "loss shown");
  await shot(page, "lost");
  await page.waitForTimeout(2600);
  check(r.log.filter((l) => l === "open").length === 2, "reconnected by itself");
  const n = await compare(page, reference(`${DATA}/picture.rgba`));
  check(n === 0, `picture after reconnecting: ${n} pixels differ`);
  await page.context().close();
  r.kill();
}

// ---- looks
for (const [name, opt] of [
  ["dark", { colorScheme: "dark" }],
  ["light-en", { colorScheme: "light", locale: "en-GB" }],
  ["laptop", { viewport: { width: 1024, height: 640 } }],
  ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 }],
  ["phone-dark", { viewport: { width: 360, height: 640 }, hasTouch: true, deviceScaleFactor: 2, colorScheme: "dark" }],
]) {
  const r = serve(`${DATA}/dvc.i6rec`, "--speed", "20", "--until", name === "laptop" ? "2000" : "9999");
  await sleep(150);
  const page = await open(r.url, opt);
  await r.until("end of recording");
  await page.waitForTimeout(400);
  await shot(page, name);
  await page.locator("#b-osk").click();
  await page.waitForTimeout(200);
  await shot(page, name + "-osk");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(over <= 0, `${name}: no sideways overflow (${over})`);
  if (name.startsWith("phone")) {
    const smallest = await page.evaluate(() => Math.min(...[...document.querySelectorAll("#tools button")].filter((b) => b.offsetParent).map((b) => Math.min(b.offsetWidth, b.offsetHeight))));
    check(smallest >= 40, `${name}: smallest tool ${smallest} px`);
    await page.getByRole("button", { name: /F1–F12/ }).click();
    await shot(page, name + "-fn");
    await page.locator("#b-osk").click();
    await shot(page, name + "-tools");
    const b = await page.locator("#screen").boundingBox();
    const n = r.log.length;
    await page.touchscreen.tap(b.x + b.width / 4, b.y + b.height / 4);
    await page.waitForTimeout(200);
    const got = r.log.slice(n).filter((l) => l.startsWith("mouse"));
    check(got.length === 2 && /^mouse abs 25\d 1[89]\d buttons 1/.test(got[0]) && /buttons 0/.test(got[1]), "tap: " + got.join(", "));
    if (BROWSER === "chromium") {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
      const at = (fx, fy) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });
      let k = r.log.length;
      await touch("touchStart", [at(0.2, 0.2)]);
      await page.waitForTimeout(750);
      await touch("touchEnd", []);
      await page.waitForTimeout(150);
      let l = r.log.slice(k).filter((x) => x.startsWith("mouse")).map((x) => x.match(/buttons (\d)/)[1]).join("");
      check(/^0?20$/.test(l), "long press: buttons " + l);
      k = r.log.length;
      await touch("touchStart", [at(0.2, 0.2)]);
      for (const f of [0.3, 0.5, 0.7]) { await touch("touchMove", [at(f, f)]); await page.waitForTimeout(40); }
      await touch("touchEnd", []);
      await page.waitForTimeout(150);
      const dr = r.log.slice(k).filter((x) => x.startsWith("mouse"));
      l = dr.map((x) => x.match(/buttons (\d)/)[1]).join("");
      check(/^0?1+0$/.test(l) && /abs 71\d 53\d buttons 0/.test(dr.at(-1)), "drag: " + dr.join(", "));
    }
  }
  await page.context().close();
  r.kill();
}

await browser.close();
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
