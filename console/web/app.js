// The console alone in a page: the replayer of console/relay-dev serves it, the WebSocket at /ws of the same address.
import { setLang } from "./i18n.js";
import { mountConsole } from "./console.js";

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
const lang = store.get("lang") ?? (["fr", "de", "es", "ja", "zh"].find((l) => navigator.language?.startsWith(l)) || "en");
setLang(lang);

const url = new URL("ws", location.href);
url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
const c = mountConsole(document.body, { lang, connect: async () => ({ url: url.href, login: {} }) });

const $ = (id) => document.getElementById(id);
$("s-lang").value = lang;
$("s-lang").onchange = (e) => {
  store.set("lang", e.target.value);
  setLang(e.target.value);
  c.relang();
};
const applyTheme = (v) => (document.documentElement.dataset.theme = v);
$("s-theme").value = store.get("theme") ?? "auto";
applyTheme($("s-theme").value);
$("s-theme").onchange = (e) => {
  store.set("theme", e.target.value);
  applyTheme(e.target.value);
};
