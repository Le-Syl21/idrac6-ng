// Own drawings.
const svg = (body, o = '') => `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" ${o}>${body}</svg>`;
export const ICON = {
  ok: svg('<circle cx="8" cy="8" r="7" class="i-ok"/><path d="m4.5 8.3 2.4 2.4 4.6-5" class="i-mark"/>'),
  warning: svg('<path d="M8 1.2 15.2 14H.8z" class="i-warn"/><path d="M8 5.5v4.2M8 11.4v1.3" class="i-markd"/>'),
  critical: svg('<circle cx="8" cy="8" r="7" class="i-crit"/><path d="m5.2 5.2 5.6 5.6m0-5.6-5.6 5.6" class="i-mark"/>'),
  unknown: svg('<circle cx="8" cy="8" r="7" class="i-unk"/><path d="M4.5 8h7" class="i-mark"/>'),
  print: svg('<path d="M4 6V2h8v4M4 11H2V6h12v5h-2M4 9.5h8V14H4z" class="i-line"/>'),
  refresh: svg('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 1.8v3h-3" class="i-line"/>'),
  ring: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="20" class="r-track"/><circle cx="24" cy="24" r="20" class="r-arc" pathLength="100" stroke="url(#ring-g)"/></svg>',
  search: svg('<circle cx="6.8" cy="6.8" r="4.3" class="i-line"/><path d="m10 10 4 4" class="i-line"/>'),
  open: svg('<path d="m4 6 4 4 4-4" class="i-line"/>'),
};
