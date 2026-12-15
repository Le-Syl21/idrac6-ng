// The demo in a phone-sized frame (mobile.html): the same pages, at 390 x 844 CSS pixels. The PC link takes the page
// shown in the frame along.
const frame = document.getElementById('phone');
const pc = document.getElementById('to-pc');
if (location.hash) frame.src = 'index.html' + location.hash;
function follow() {
  try {
    const w = frame.contentWindow;
    pc.href = 'index.html' + w.location.hash;
    document.documentElement.lang = w.document.documentElement.lang || 'en';
    const fr = document.documentElement.lang === 'fr';
    document.querySelector('.demo-view').setAttribute('aria-label', fr ? 'Affichage' : 'View');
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
