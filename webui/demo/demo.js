// The demo's page furniture: the banner that says what this is, and the login filled in. Texts go through the pages'
// own i18n (English keys, French in fr.js): the demo adds its few to FR.
import { t, lang } from './i18n.js';
import { FR } from './fr.js';

Object.assign(FR, {
  'Demo — fictitious data, nothing is sent anywhere.': 'Démo — données fictives, rien n’est envoyé nulle part.',
  'Every answer comes from this page; changes last until it is reloaded.': 'Chaque réponse vient de cette page ; les modifications durent jusqu’à son rechargement.',
  'About idrac6-ng': 'À propos d’idrac6-ng',
  View: 'Affichage',
  'Demo: user name demo, password demo (already filled in). reader / reader logs in with the right to read only.': 'Démo : utilisateur demo, mot de passe demo (déjà saisis). reader / reader se connecte avec le seul droit de lecture.',
});

const banner = document.getElementById('demo-banner');
function say() {
  if (!banner) return;
  const b = document.createElement('b'); b.textContent = t('Demo — fictitious data, nothing is sent anywhere.');
  const s = document.createElement('span'); s.textContent = t('Every answer comes from this page; changes last until it is reloaded.');
  const a = document.createElement('a'); a.href = lang() === 'fr' ? '../fr/' : '../'; a.textContent = t('About idrac6-ng');
  // in the phone frame, the switch is above the phone
  banner.replaceChildren(b, ' ', s, ' ', a, ...(framed ? [] : [views()]));
  const note = document.querySelector('.demo-note');
  if (note) note.textContent = t(note.dataset.text);
}

// PC or phone: the phone view (mobile.html) holds these pages in a frame of a phone's size.
const framed = window.top !== window;
function views() {
  const nav = document.createElement('nav');
  nav.className = 'demo-view';
  nav.setAttribute('aria-label', t('View'));
  for (const [label, href, here] of [['PC', 'index.html', true], ['Mobile', 'mobile.html', false]]) {
    const v = document.createElement('a');
    v.textContent = t(label);
    v.href = href;
    if (here) v.setAttribute('aria-current', 'page');
    // the page shown goes along
    v.addEventListener('click', () => { v.href = href + location.hash; });
    nav.append(v);
  }
  return nav;
}

// The login form is drawn again on each visit and each language: fill it once per drawing, say how to log in.
function login() {
  const form = document.querySelector('form.login');
  if (!form || form.querySelector('.demo-note')) return;
  const user = form.querySelector('#user'), pass = form.querySelector('#password');
  if (user && !user.value) user.value = 'demo';
  if (pass && !pass.value) pass.value = 'demo';
  const text = 'Demo: user name demo, password demo (already filled in). reader / reader logs in with the right to read only.';
  const note = document.createElement('p'); note.className = 'demo-note'; note.dataset.text = text; note.textContent = t(text);
  form.querySelector('h1')?.after(note);
}

const app = document.getElementById('app');
if (app) new MutationObserver(login).observe(app, { childList: true, subtree: true });
new MutationObserver(say).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
say();
