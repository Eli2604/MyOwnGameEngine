import { installFakeDom } from './test/fakeDom.js';
installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const m = new Map();
globalThis.localStorage = { getItem: (k) => (m.has(k)?m.get(k):null), setItem:(k,v)=>m.set(k,String(v)), removeItem:(k)=>m.delete(k), clear:()=>m.clear() };
const { mountConfigPage, openConfigPage } = await import('./src/editor/configPage.js');
const body = document.body;
const ov = openConfigPage({ ed: { ctx: {} } });
console.log('overlay', !!ov, 'body children', body.children.length);
const wrap = document.createElement('div');
body.append(wrap);
const mounted = mountConfigPage(wrap, { ed: { ctx:{} } });
console.log('mounted', !!mounted, 'has refresh', typeof mounted.refresh);
try { await mounted.refresh(); console.log('refresh ok'); } catch (e) { console.log('refresh err', e.message); }
