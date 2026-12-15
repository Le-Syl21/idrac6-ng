// The demo in a phone-sized frame (mobile.html): the same pages, at 390 x 844 CSS pixels. The PC link takes the page
// shown in the frame along.
const frame = document.getElementById('phone');
const pc = document.getElementById('to-pc');
const rotate = document.getElementById('rotate');
const phone = document.querySelector('.demo-phone');
// Turned on its side: 844 x 390, as a phone held in landscape. Kept across reloads.
function turn(on) {
  phone.classList.toggle('landscape', on);
  rotate.setAttribute('aria-pressed', on);
  try { sessionStorage.setItem('demo.landscape', on ? '1' : ''); } catch { /* private mode */ }
}
rotate.addEventListener('click', () => turn(!phone.classList.contains('landscape')));
try { turn(sessionStorage.getItem('demo.landscape') === '1'); } catch { /* private mode */ }
if (location.hash) frame.src = 'index.html' + location.hash;
function follow() {
  try {
    const w = frame.contentWindow;
    pc.href = 'index.html' + w.location.hash;
    document.documentElement.lang = w.document.documentElement.lang || 'en';
    const fr = document.documentElement.lang === 'fr';
    document.querySelector('.demo-view').setAttribute('aria-label', fr ? 'Affichage' : 'View');
    rotate.querySelector('span').textContent = fr ? 'Tourner' : 'Rotate';
    history.replaceState(null, '', 'mobile.html' + w.location.hash);
  } catch {
    // not loaded yet
  }
}
frame.addEventListener('load', () => {
  follow();
  frame.contentWindow.addEventListener('hashchange', follow);
  new MutationObserver(follow).observe(frame.contentDocument.documentElement, { attributes: true, attributeFilter: ['lang'] });
});
