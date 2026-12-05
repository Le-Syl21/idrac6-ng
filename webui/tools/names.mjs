// node names.mjs: the names that the pages ask, one per line, for realproxy.py.
const { PAGES, getsOf } = await import('../site/js/pages.js');
const out = new Set(['fwVersion', 'pwState', 'ameaPresent', 'hostname', 'sysDesc', 'user']);
for (const p of Object.values(PAGES)) for (const n of [...getsOf(p, '2'), ...(p.more || []).flat(), ...(p.retry || [])]) out.add(n);
console.log([...out].sort().join('\n'));
