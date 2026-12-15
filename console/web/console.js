// The console: picture, input, tools, power, sharing, and the virtual media panel. Mounted in the
// standalone page (app.js, for the replayer) or in the web pages of the iDRAC (webui, page "console").
//
// opts.connect({ share }) -> { url, login }: where the relay is and the one-time tokens it gets.
// It may throw an error with a code: "expired", "denied" (no right), others are retried.
// opts.embedded: inside the web pages (language and colours are theirs; a full window mode).
// opts.certUrl: a page of the relay port, for a browser that does not accept its certificate yet.
// opts.mediaUrl: the relay's address for virtual media (no panel without it). Both are read when needed: the
// caller may change them (the relay's port is a setting).
// opts.mediaSettings: where the media settings are. opts.floppy: Dell's "Floppy emulation" (true, false, or null when
// unknown), read each time the media panel is drawn.
// opts.setFloppy(on): writes that setting (throws an Error whose message says why); opts.canSetFloppy(): whether
// the user may.
// opts.socket(url, protocol): the console's connection, a WebSocket by default; the demo of the web pages gives an object
// that behaves as one (readyState, binaryType, send, close, onopen, onmessage, onclose) and plays a server.
import { t, applyTexts } from "./i18n.js";
import { LAYOUTS, MACROS, defaultLayout, knownLayout, plain, strokes } from "./keys.js";
import { Input } from "./input.js";
import { Osk } from "./osk.js";
import { Recorder } from "./record.js";
import { Media } from "./media.js";

const ICONS = `<svg hidden>
  <symbol id="i-keyboard" viewBox="0 0 20 20"><path d="M2 5h16v10H2zM5 8h.01M8 8h.01M11 8h.01M14 8h.01M5 12h.01M8 12h4M15 12h.01"/></symbol>
  <symbol id="i-chord" viewBox="0 0 20 20"><path d="M3 4h6v6H3zM11 10h6v6h-6zM9 7h5v3"/></symbol>
  <symbol id="i-paste" viewBox="0 0 20 20"><path d="M7 4H4v13h12V4h-3M7 2.5h6v3H7zM7 10h6M7 13h4"/></symbol>
  <symbol id="i-pointer" viewBox="0 0 20 20"><path d="M5 3l10 8-4.5.7L13 17l-2 .9-2.4-5.2L5.5 15.5z"/></symbol>
  <symbol id="i-fit" viewBox="0 0 20 20"><path d="M2 4h16v12H2zM6 10H4.5M14 10h1.5M6 8l-2 2 2 2M14 8l2 2-2 2"/></symbol>
  <symbol id="i-actual" viewBox="0 0 20 20"><path d="M2 4h16v12H2zM6 7.5L7 7v6M13 7.5L14 7v6M10 8.5v.01M10 11.5v.01"/></symbol>
  <symbol id="i-full" viewBox="0 0 20 20"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/></symbol>
  <symbol id="i-window" viewBox="0 0 20 20"><path d="M2 3h16v14H2zM2 6.5h16M6 10l-2 2 2 2M14 10l2 2-2 2"/></symbol>
  <symbol id="i-shot" viewBox="0 0 20 20"><path d="M2 6h4l1.5-2h5L14 6h4v10H2zM13 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/></symbol>
  <symbol id="i-record" viewBox="0 0 20 20"><path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z"/><circle cx="10" cy="10" r="3" fill="currentColor"/></symbol>
  <symbol id="i-disc" viewBox="0 0 20 20"><path d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM12 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM10 4.5a5.5 5.5 0 0 0-5.5 5.5"/></symbol>
  <symbol id="i-power" viewBox="0 0 20 20"><path d="M10 2.5v7M6 5a6.5 6.5 0 1 0 8 0"/></symbol>
  <symbol id="i-layout" viewBox="0 0 20 20"><path d="M2 15.5L5.5 4.5h1L10 15.5M3.3 11.5h5.4M12 9c1.6-1.2 5-1 5 1.6v4.9M17 12c-2.3-.7-5.3-.4-5.3 1.8 0 1.9 3.1 2.2 5.3.2"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 20 20"><path d="M16.5 10a6.5 6.5 0 1 1-2.2-4.9M16 2.5v3.8h-3.8"/></symbol>
</svg>`;

const MARKUP = `${ICONS}
<h1 class="sr" data-i18n="title"></h1>
<main id="stage" class="fit">
  <div id="well">
    <canvas id="screen" tabindex="0" role="application" data-i18n-label="screenLabel" aria-describedby="hint" hidden></canvas>
  </div>
  <div id="notice" role="status" aria-live="polite">
    <p id="notice-text"></p>
    <p id="notice-cert" hidden><a id="cert-link" target="idrac6-relay" rel="opener" data-i18n="certOpen"></a></p>
    <button id="reconnect" type="button" data-i18n="reconnectNow" hidden></button>
    <button id="share-ask" type="button" data-i18n="shareAsk" hidden></button>
  </div>
  <p id="hint" class="sr" data-i18n="escapeHint"></p>
</main>
<section id="osk" data-i18n-label="keyboard" hidden></section>
<section id="media" data-i18n-label="media" hidden></section>
<footer id="rail">
  <div id="lcd" data-mood="wait">
    <span id="lcd-state"></span>
    <span id="lcd-size"></span>
    <span id="lcd-extra"></span>
  </div>
  <div id="tools" role="toolbar" data-i18n-label="tools">
    <button type="button" id="b-osk" aria-pressed="false" aria-controls="osk"><svg><use href="#i-keyboard"/></svg><span data-i18n="keyboard"></span></button>
    <button type="button" id="b-macros" aria-expanded="false" aria-controls="m-macros"><svg><use href="#i-chord"/></svg><span data-i18n="shortcuts"></span></button>
    <button type="button" id="b-paste"><svg><use href="#i-paste"/></svg><span data-i18n="pasteText"></span></button>
    <label class="pick"><svg><use href="#i-layout"/></svg><select id="s-layout" data-i18n-label="serverLayout"></select></label>
    <button type="button" id="b-mouse" aria-pressed="false"><svg><use href="#i-pointer"/></svg><span data-i18n="captureMouse"></span></button>
    <span class="gap"></span>
    <button type="button" id="b-media" aria-pressed="false" aria-controls="media"><svg><use href="#i-disc"/></svg><span data-i18n="media"></span></button>
    <button type="button" id="b-power" aria-expanded="false" aria-controls="m-power"><svg><use href="#i-power"/></svg><span data-i18n="power"></span></button>
    <span class="gap"></span>
    <button type="button" id="b-fit" aria-pressed="true"><svg><use href="#i-fit"/></svg><span data-i18n="fit"></span></button>
    <button type="button" id="b-actual" aria-pressed="false"><svg><use href="#i-actual"/></svg><span data-i18n="actual"></span></button>
    <button type="button" id="b-window" aria-pressed="false" hidden><svg><use href="#i-window"/></svg><span data-i18n="window"></span></button>
    <button type="button" id="b-full" aria-pressed="false"><svg><use href="#i-full"/></svg><span data-i18n="fullScreen"></span></button>
    <button type="button" id="b-refresh"><svg><use href="#i-refresh"/></svg><span data-i18n="refresh"></span></button>
    <span class="gap"></span>
    <button type="button" id="b-shot"><svg><use href="#i-shot"/></svg><span data-i18n="screenshot"></span></button>
    <button type="button" id="b-record" aria-pressed="false"><svg><use href="#i-record"/></svg><span id="record-label" data-i18n="record"></span></button>
    <span class="gap own-pref"></span>
    <label class="pick own-pref"><select id="s-lang" data-i18n-label="language"><option value="en" lang="en">English</option><option value="fr" lang="fr">Français</option><option value="de" lang="de">Deutsch</option><option value="es" lang="es">Español</option><option value="ja" lang="ja">日本語</option><option value="zh" lang="zh">中文</option></select></label>
    <label class="pick own-pref"><select id="s-theme" data-i18n-label="theme"><option value="auto" data-i18n="themeAuto"></option><option value="light" data-i18n="themeLight"></option><option value="dark" data-i18n="themeDark"></option></select></label>
  </div>
</footer>
<div id="m-macros" class="i6c-menu" data-i18n-label="shortcuts" role="group" hidden></div>
<div id="m-power" class="i6c-menu" data-i18n-label="power" role="group" hidden>
  <button type="button" data-power="1" data-i18n="pwOn"></button>
  <button type="button" data-power="5" data-i18n="pwGraceful"></button>
  <button type="button" data-power="2" data-i18n="pwOff"></button>
  <button type="button" data-power="4" data-i18n="pwReset"></button>
  <button type="button" data-power="3" data-i18n="pwCycle"></button>
</div>
<dialog id="d-paste" aria-labelledby="paste-title">
  <form method="dialog">
    <h2 id="paste-title" data-i18n="pasteText"></h2>
    <p data-i18n="pasteHelp"></p>
    <textarea id="paste-text" rows="6" data-i18n-label="pasteField" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
    <div class="row">
      <label><span data-i18n="serverLayout"></span><select id="paste-layout"></select></label>
      <label><span data-i18n="speed"></span><select id="paste-speed"><option value="20" data-i18n="speedNormal"></option><option value="60" data-i18n="speedSlow"></option></select></label>
    </div>
    <p id="paste-warn" role="status"></p>
    <progress id="paste-progress" max="1" value="0" data-i18n-label="pasteText" hidden></progress>
    <div class="row end">
      <button type="button" id="paste-cancel" data-i18n="close"></button>
      <button type="button" id="paste-go" class="primary" data-i18n="typeIt"></button>
    </div>
  </form>
</dialog>
<dialog id="d-ask" aria-labelledby="ask-text">
  <form method="dialog">
    <p id="ask-text"></p>
    <div class="row end">
      <button value="no" data-i18n="cancel" autofocus></button>
      <button value="yes" class="primary" id="ask-yes" data-i18n="goOn"></button>
    </div>
  </form>
</dialog>
<dialog id="d-share" aria-labelledby="share-title">
  <form method="dialog">
    <h2 id="share-title" data-i18n="shareTitle"></h2>
    <p id="share-text"></p>
    <div class="row end">
      <button value="1" data-i18n="shareReject"></button>
      <button value="3" data-i18n="shareView"></button>
      <button value="2" class="primary" data-i18n="shareApprove"></button>
    </div>
  </form>
</dialog>`;

// Asks a question in a dialog; true if the person goes on. Cancel is the default.
export function askIn(dialog, text) {
  dialog.querySelector("#ask-text").textContent = text;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((ok) => dialog.addEventListener("close", () => ok(dialog.returnValue === "yes"), { once: true }));
}

export function mountConsole(root, opts) {
  const embedded = !!opts.embedded;
  root.classList.add("i6c");
  if (embedded) root.classList.add("embedded");
  root.append(document.createRange().createContextualFragment(MARKUP));
  const $ = (id) => root.querySelector("#" + id);
  const stage = $("stage"), well = $("well"), lcd = $("lcd");
  let canvas = $("screen");
  for (const e of root.querySelectorAll(".own-pref")) e.hidden = embedded;
  $("b-window").hidden = !embedded;

  // ---- settings kept between visits
  const store = {
    get: (k) => {
      try {
        return localStorage.getItem("console." + k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem("console." + k, v);
      } catch {
        // private mode: the choice lasts for this visit
      }
    },
  };
  const lang = opts.lang ?? "en";
  // The server's keyboard layout: the legends of the on-screen keyboard and what "Paste text" types.
  let kbLayout = knownLayout(store.get("layout")) ?? knownLayout(store.get("paste")) ?? knownLayout(store.get("legend")) ?? defaultLayout(lang);

  // ---- state
  let ws = null;
  let phase = "connecting"; // connecting, open, lost, ended
  let video = 0; // VideoState of the decoder
  let size = [0, 0];
  let leds = {};
  let viewOnly = false;
  let power = 0; // 1 on, 2 off
  let endReason = "error";
  let retryAt = 0, retries = 0, retryTimer = null, unopened = 0;
  let decoderFailed = false;
  let recorder = null;
  let closed = false;
  let vmWaiting = [];

  // ---- picture
  let worker;
  let fallback = null; // 2d context when the page has to paint

  function startWorker() {
    worker?.terminate();
    if (worker) {
      // The canvas belonged to the old worker.
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
      fallback = null;
      makeInput();
    }
    worker = new Worker(new URL("decoder-worker.js", import.meta.url));
    worker.onmessage = ({ data }) => fromWorker(data);
    worker.onerror = () => {
      decoderFailed = true;
      show();
    };
    let off = null;
    // ?paint=page is there to test the fallback.
    if (canvas.transferControlToOffscreen && "OffscreenCanvas" in window && !location.search.includes("paint=page")) {
      try {
        off = canvas.transferControlToOffscreen();
      } catch {
        off = null;
      }
    }
    if (off) worker.postMessage({ t: "canvas", canvas: off }, [off]);
    else fallback = canvas.getContext("2d", { alpha: false });
  }

  let lastRefresh = 0;

  function fromWorker(m) {
    switch (m.t) {
      case "failed":
        decoderFailed = true;
        console.error(m.error);
        show();
        break;
      case "state":
        video = m.s;
        show();
        break;
      case "bad":
        // Ask for a whole picture, not more often than the iDRAC can send one.
        if (Date.now() - lastRefresh > 10000) refresh();
        break;
      case "lost":
        if (m.trap) startWorker();
        ws?.close(4000);
        break;
      case "size":
        size = [m.w, m.h];
        input.w = m.w;
        input.h = m.h;
        if (fallback) {
          canvas.width = m.w;
          canvas.height = m.h;
        }
        layout();
        show();
        break;
      case "pixels":
        fallback?.putImageData(new ImageData(new Uint8ClampedArray(m.buf), m.w, m.h), 0, m.y);
      // falls through
      case "frame":
        if (recorder) recorder.dirty = true;
        break;
    }
  }

  function refresh() {
    lastRefresh = Date.now();
    raw(Uint8Array.of(5));
  }

  // ---- connection
  function raw(bytes) {
    if (ws?.readyState === WebSocket.OPEN && phase === "open") ws.send(bytes);
  }

  // A TLS port whose certificate is not accepted: the socket never opens.
  const certBlocked = () => !!opts.certUrl && unopened >= 2;
  const certRetry = () => {
    if (phase === "lost" && certBlocked() && !closed) connect(false);
  };
  // The relay's page, opened from the notice, says when the browser took the certificate.
  const onRelayMessage = (e) => {
    if (opts.certUrl && e.origin === new URL(opts.certUrl).origin && e.data === "idrac6-relay-accepted") {
      retries = 0;
      certRetry();
    }
  };
  addEventListener("message", onRelayMessage);
  // Back on this tab: maybe it was accepted another way.
  const onBack = () => {
    if (document.visibilityState === "visible") certRetry();
  };
  document.addEventListener("visibilitychange", onBack);
  addEventListener("focus", onBack);

  function retryLater() {
    const wait = Math.min(15, 2 ** retries++);
    retryAt = Date.now() + wait * 1000;
    retryTimer = setTimeout(() => connect(false), wait * 1000);
  }

  async function connect(share) {
    clearTimeout(retryTimer);
    if (closed) return;
    retryAt = 0;
    phase = "connecting";
    video = 0;
    viewOnly = false;
    input.enabled = true;
    worker.postMessage({ t: "reset" });
    const me = {};
    ws = me;
    show();
    let target;
    try {
      target = await opts.connect({ share: !!share });
    } catch (e) {
      if (ws !== me || closed) return;
      ws = null;
      if (e.code === "expired" || e.code === "denied") {
        endReason = e.code === "expired" ? "login" : "denied";
        phase = "ended";
      } else {
        phase = "lost";
        retryLater();
      }
      show();
      return;
    }
    if (ws !== me || closed) return;
    const sock = (ws = opts.socket ? opts.socket(target.url, "idrac6-console.v1") : new WebSocket(target.url, "idrac6-console.v1"));
    sock.binaryType = "arraybuffer";
    let opened = false;
    sock.onopen = () => {
      if (sock !== ws) return;
      opened = true;
      unopened = 0;
      phase = "open";
      sock.send(JSON.stringify({ t: "login", ...target.login, share: !!share }));
      input.releaseAll(true);
      if (document.hasFocus()) raw(Uint8Array.of(4, 1));
      show();
    };
    sock.onmessage = ({ data }) => {
      if (sock !== ws) return;
      if (typeof data === "string") return control(data);
      retries = 0;
      worker.postMessage({ t: "data", buf: data }, [data]);
    };
    sock.onclose = () => {
      if (sock !== ws) return;
      if (!opened) unopened++;
      input.releaseAll(true);
      typing?.abort();
      media?.consoleClosed();
      if (phase !== "ended" && !closed) {
        phase = "lost";
        // Trying again changes nothing until the person accepts the certificate: wait for them.
        if (!certBlocked()) retryLater();
        else retryAt = 0;
      }
      show();
    };
  }

  function control(text) {
    let m;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    switch (m?.t) {
      case "hello":
        if (typeof m.name === "string" && m.name) opts.onName?.(m.name.slice(0, 80));
        break;
      case "leds":
        leds = { num: m.num === true, caps: m.caps === true, scroll: m.scroll === true };
        break;
      case "view_only":
        viewOnly = m.on === true;
        if (viewOnly) input.releaseAll();
        input.enabled = !viewOnly;
        break;
      case "power":
        if (m.error) flash(t("pwUnknown"));
        else if (m.state === 1) power = 1;
        else if (m.state === 0 || m.state === 2) power = 2; // a real R710 says 0 when off
        break;
      case "vm":
        if (typeof m.user === "string" && typeof m.password === "string") for (const f of vmWaiting.splice(0)) f({ user: m.user, password: m.password });
        return;
      case "share":
        if (m.id === -1) {
          if ($("d-share").open) $("d-share").close();
          flash(t("shareGone"));
        } else if (Number.isInteger(m.id)) shareRequest(m.id, typeof m.user === "string" ? m.user : "?");
        return;
      case "end":
        endReason = /^[a-z]+$/.test(m.reason) ? m.reason : "error";
        if (m.retry === false) phase = "ended";
        break;
    }
    show();
  }

  function shareRequest(id, user) {
    const d = $("d-share");
    $("share-text").textContent = t("shareText", { user });
    d.returnValue = "";
    if (!d.open) d.showModal();
    d.addEventListener("close", () => {
      const a = Number(d.returnValue) || 1;
      raw(Uint8Array.of(10, a, id >> 8, id & 255));
    }, { once: true });
  }

  // ---- what the page says
  const VIDEO = ["Waiting", "Live", "Calibrating", "NoSignal", "OutOfRange", "Stopped", "Unsupported"];

  function show() {
    if (closed) return;
    const name = VIDEO[video] ?? "Waiting";
    let state, text, mood;
    if (decoderFailed) [state, text, mood] = [t("stLost"), t("nDecoder"), "fault"];
    else if (phase === "connecting") [state, text, mood] = [t("stConnecting"), t("nConnecting"), "wait"];
    else if (phase === "ended") {
      const key = "end_" + endReason;
      [state, text, mood] = [t("stEnded"), t(key) === key ? t("end_error") : t(key), "fault"];
    } else if (phase === "lost") {
      const s = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      [state, text, mood] = [retryAt ? t("stRetry", { s }) : t("stLost"), t("nLost"), "fault"];
      if (s > 0) setTimeout(() => phase === "lost" && show(), 1000);
    } else if (video === 1) [state, text, mood] = [t("stLive"), "", "live"];
    else [state, text, mood] = [t("st" + name), t("n" + name), video === 0 || video === 2 ? "wait" : "fault"];
    if (!text && passing) [text, mood] = [passing, "wait"];
    put($("lcd-state"), state);
    put($("lcd-size"), size[0] ? `${size[0]} × ${size[1]}` : "");
    const extra = [];
    if (power) extra.push(t(power === 1 ? "srvOn" : "srvOff"));
    if (viewOnly) extra.push(t("viewOnly"));
    if (leds.num) extra.push(t("ledNum"));
    if (leds.caps) extra.push(t("ledCaps"));
    if (leds.scroll) extra.push(t("ledScroll"));
    put($("lcd-extra"), extra.join(" "));
    lcd.dataset.mood = mood;
    put($("notice-text"), text);
    $("notice").hidden = !text;
    $("reconnect").hidden = phase !== "lost" && phase !== "ended";
    $("share-ask").hidden = !(phase === "ended" && endReason === "busy");
    const cert = phase === "lost" && certBlocked();
    $("notice-cert").hidden = !cert;
    if (cert) {
      $("cert-link").href = opts.certUrl;
      put($("notice-text"), t("certText"));
    }
    stage.classList.toggle("stale", !!text && text !== passing && !!size[0]);
    canvas.hidden = !size[0];
    for (const id of ["b-osk", "b-macros", "b-paste", "b-mouse", "b-power"]) $(id).disabled = viewOnly;
    for (const id of ["b-shot", "b-record"]) $(id).disabled = !size[0];
  }

  // A message that goes away by itself.
  let passing = "", passingTimer;
  function flash(text) {
    passing = text;
    clearTimeout(passingTimer);
    passingTimer = setTimeout(() => {
      passing = "";
      show();
    }, 7000);
    show();
  }

  // Only touched when it changes, or screen readers would repeat it.
  function put(e, text) {
    if (e.textContent !== text) e.textContent = text;
  }

  // ---- view
  let view = store.get("view") === "actual" ? "actual" : "fit";
  const geometry = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, geometry];

  function layout() {
    stage.className = view + (stage.classList.contains("stale") ? " stale" : "");
    $("b-fit").setAttribute("aria-pressed", view === "fit");
    $("b-actual").setAttribute("aria-pressed", view === "actual");
    if (!size[0]) return;
    let k = 1;
    if (view === "fit") k = Math.min(well.clientWidth / size[0], well.clientHeight / size[1]);
    geometry.replaceSync(`#screen{width:${Math.floor(size[0] * k)}px;height:${Math.floor(size[1] * k)}px}`);
    stage.classList.toggle("enlarged", k >= 2);
  }

  function setView(v) {
    view = v;
    store.set("view", v);
    layout();
  }

  const resized = new ResizeObserver(layout);
  resized.observe(stage);
  $("b-fit").onclick = () => setView("fit");
  $("b-actual").onclick = () => setView("actual");
  $("b-full").onclick = async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    try {
      await (embedded ? root : document.documentElement).requestFullscreen();
      // Lets Alt+Tab, Win and the like reach the server; held Esc still leaves.
      await navigator.keyboard?.lock?.();
    } catch {
      // refused or missing: the page works without
    }
    canvas.focus();
  };
  const onFull = () => {
    const on = !!document.fullscreenElement;
    if (!on) navigator.keyboard?.unlock?.();
    $("b-full").setAttribute("aria-pressed", on);
  };
  document.addEventListener("fullscreenchange", onFull);
  // The console alone in the window, without the menus of the pages; Escape outside the screen leaves.
  const setWindow = (on) => {
    document.documentElement.classList.toggle("i6c-window", on);
    if (embedded) store.set("window", on ? "1" : "0");
    $("b-window").setAttribute("aria-pressed", on);
    $("b-window").querySelector("span").textContent = t(on ? "windowOff" : "window");
    $("b-window").title = t(on ? "windowOff" : "window");
    opts.onWindow?.(on);
  };
  $("b-window").onclick = () => {
    setWindow(!document.documentElement.classList.contains("i6c-window"));
    canvas.focus();
  };
  const windowKey = (e) => {
    if (e.key === "Escape" && document.documentElement.classList.contains("i6c-window") && e.target !== canvas && !root.querySelector("dialog[open], .i6c-menu:not([hidden])")) setWindow(false);
  };
  document.addEventListener("keydown", windowKey);
  if (embedded && store.get("window") === "1") setWindow(true);

  // ---- input
  let input, osk;

  function makeInput() {
    const old = input;
    input = new Input(canvas, {
      send: raw,
      release: () => {
        if (document.pointerLockElement) document.exitPointerLock();
        $("b-osk").focus();
      },
      changed: () => osk?.sync(),
    });
    if (old) {
      Object.assign(input, { enabled: old.enabled, relative: old.relative, w: old.w, h: old.h });
      old.enabled = false;
      if (osk) osk.input = input;
    }
  }

  makeInput();
  osk = new Osk($("osk"), input);

  $("b-osk").onclick = () => {
    const on = $("osk").hidden;
    $("osk").hidden = !on;
    $("b-osk").setAttribute("aria-pressed", on);
    if (on) osk.build(kbLayout);
    else input.releaseAll();
  };

  $("b-mouse").onclick = () => {
    input.relative = !input.relative;
    $("b-mouse").setAttribute("aria-pressed", input.relative);
    if (input.relative) canvas.requestPointerLock?.();
    else if (document.pointerLockElement) document.exitPointerLock();
    canvas.focus();
  };

  // ---- menus
  const outside = [];
  function menu(button, panel) {
    const set = (open) => {
      panel.hidden = !open;
      button.setAttribute("aria-expanded", open);
      if (open) panel.querySelector("button, select").focus();
    };
    button.onclick = () => set(panel.hidden);
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        set(false);
        button.focus();
      }
    });
    const away = (e) => {
      if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) set(false);
    };
    addEventListener("pointerdown", away);
    outside.push(away);
    return set;
  }
  const setMacros = menu($("b-macros"), $("m-macros"));
  const setPower = menu($("b-power"), $("m-power"));

  function buildMacros() {
    const label = (s) => s.replace(/\{(\w+)\}/g, (_, k) => t(k));
    $("m-macros").replaceChildren(
      ...MACROS.map(([group, items]) => {
        const set = document.createElement("div");
        set.role = "group";
        const h = document.createElement("h2");
        h.textContent = t(group);
        set.append(h);
        for (const [name, usages] of items) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = label(name);
          b.onclick = () => {
            setMacros(false);
            canvas.focus();
            input.chord(usages, 60);
          };
          set.append(b);
        }
        return set;
      }),
    );
  }

  $("b-refresh").onclick = () => {
    refresh();
    canvas.focus();
  };

  // ---- power, behind a question
  for (const b of $("m-power").querySelectorAll("button")) {
    b.onclick = async () => {
      setPower(false);
      const action = Number(b.dataset.power);
      if (await askIn($("d-ask"), t("pwAsk", { action: b.textContent }))) raw(Uint8Array.of(9, action));
      canvas.focus();
    };
  }

  // ---- typing text
  let typing = null;
  const pasteText = $("paste-text");
  const prepared = () => {
    const map = strokes($("paste-layout").value);
    const chars = [...plain(pasteText.value)];
    return { map, chars: chars.filter((c) => map.has(c)), missing: [...new Set(chars.filter((c) => !map.has(c)))] };
  };

  function pasteCheck() {
    const { missing } = prepared();
    const lines = [];
    if (missing.length) lines.push(t("pasteMissing", { chars: missing.slice(0, 20).join(" ") }));
    if (leds.caps) lines.push(t("pasteCaps"));
    $("paste-warn").textContent = lines.join(" ");
  }

  $("b-paste").onclick = () => {
    pasteCheck();
    $("paste-progress").hidden = true;
    $("d-paste").showModal();
    pasteText.focus();
  };
  pasteText.oninput = pasteCheck;
  $("paste-cancel").onclick = () => $("d-paste").close();
  $("d-paste").addEventListener("close", () => typing?.abort());
  $("paste-go").onclick = async () => {
    if (typing) return typing.abort();
    const { map, chars } = prepared();
    if (!chars.length) return pasteText.focus();
    const job = (typing = new AbortController());
    const pause = Number($("paste-speed").value);
    const bar = $("paste-progress");
    bar.hidden = false;
    bar.max = chars.length;
    $("paste-go").textContent = t("stop");
    input.releaseAll();
    let n = 0;
    for (const c of chars) {
      for (const [mods, usage] of map.get(c)) {
        if (!job.signal.aborted) await input.chord([...mods, usage], pause);
      }
      if (job.signal.aborted) break;
      bar.value = ++n;
    }
    typing = null;
    $("paste-go").textContent = t("typeIt");
    $("paste-warn").textContent = t(n === chars.length ? "pasteDone" : "pasteCut", { n });
  };

  // ---- pictures and films
  function save(blob, ext) {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `console-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  $("b-shot").onclick = () => {
    const c = document.createElement("canvas");
    [c.width, c.height] = size;
    c.getContext("2d").drawImage(canvas, 0, 0);
    c.toBlob((b) => b && save(b, "png"), "image/png");
  };

  let recordTimer;
  $("b-record").onclick = () => {
    if (recorder) return recorder.stop();
    if (!Recorder.supported) return flash(t("nNoRecord"));
    const finished = (blob, ext) => {
      recorder = null;
      clearInterval(recordTimer);
      $("b-record").setAttribute("aria-pressed", "false");
      $("record-label").textContent = t("record");
      if (blob?.size) save(blob, ext);
      else flash(t("nRecordFailed"));
    };
    try {
      recorder = new Recorder(canvas, finished);
    } catch {
      return flash(t("nNoRecord"));
    }
    const tick = () => {
      const s = recorder.seconds;
      $("record-label").textContent = t("stopRecord", { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` });
    };
    $("b-record").setAttribute("aria-pressed", "true");
    tick();
    recordTimer = setInterval(tick, 1000);
  };
  const leaving = (e) => {
    if (recorder || media?.busy()) e.preventDefault();
  };
  addEventListener("beforeunload", leaving);

  // ---- virtual media: credentials come from the console session
  const vmCredentials = () =>
    new Promise((ok, no) => {
      if (phase !== "open" || viewOnly) return no(new Error("console"));
      const timer = setTimeout(() => {
        vmWaiting = vmWaiting.filter((f) => f !== done);
        no(new Error("timeout"));
      }, 30000);
      const done = (c) => {
        clearTimeout(timer);
        ok(c);
      };
      vmWaiting.push(done);
      raw(Uint8Array.of(8));
    });
  const media = opts.mediaUrl
    ? new Media($("media"), { t, url: () => opts.mediaUrl, credentials: vmCredentials, ask: (text) => askIn($("d-ask"), text), settings: opts.mediaSettings, floppy: () => opts.floppy ?? null, setFloppy: opts.setFloppy || null, canSetFloppy: () => !!opts.canSetFloppy?.() })
    : null;
  $("b-media").hidden = !media;
  $("b-media").onclick = () => {
    const on = $("media").hidden;
    $("media").hidden = !on;
    $("b-media").setAttribute("aria-pressed", on);
    if (on) media.shown();
  };

  // ---- language, legends, colours
  function relang() {
    applyTexts(root);
    canvas.title = t("escapeHint");
    setWindow(document.documentElement.classList.contains("i6c-window"));
    buildMacros();
    if (!$("osk").hidden) osk.build(kbLayout);
    media?.relang();
    show();
  }
  for (const sel of [$("s-layout"), $("paste-layout")]) {
    for (const [id, { name }] of Object.entries(LAYOUTS)) sel.append(new Option(name, id));
    sel.value = kbLayout;
    sel.onchange = (e) => {
      store.set("layout", (kbLayout = e.target.value));
      $("s-layout").value = $("paste-layout").value = kbLayout;
      if (!$("osk").hidden) osk.build(kbLayout);
      if ($("d-paste").open) pasteCheck();
    };
  }

  $("reconnect").onclick = () => {
    retries = 0;
    connect(false);
  };
  $("share-ask").onclick = () => {
    retries = 0;
    connect(true);
  };

  startWorker();
  layout();
  relang();
  connect(false);
  if (opts.openMedia && media) $("b-media").click();

  return {
    root,
    relang,
    setWindow,
    // the page goes: everything is let go
    close() {
      closed = true;
      clearTimeout(retryTimer);
      clearTimeout(passingTimer);
      clearInterval(recordTimer);
      recorder?.stop();
      input.releaseAll(true);
      const s = ws;
      ws = null;
      if (s instanceof WebSocket || (opts.socket && typeof s?.close === "function")) s.close(1000);
      media?.close();
      worker?.terminate();
      resized.disconnect();
      document.removeEventListener("fullscreenchange", onFull);
      document.removeEventListener("keydown", windowKey);
      removeEventListener("beforeunload", leaving);
      for (const f of outside) removeEventListener("pointerdown", f);
      removeEventListener("message", onRelayMessage);
      removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== geometry);
      document.documentElement.classList.remove("i6c-window");
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    },
    busy: () => !!recorder || !!media?.busy(),
  };
}
