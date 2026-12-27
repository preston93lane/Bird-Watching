// Router + app bootstrap. Views live in js/views/<name>.js and export
// `render(el, ...params)` → (optional) cleanup function. Await data before returning
// so scroll position can be restored when coming back.
import { store } from './store.js';
import { toast, sticker, letter } from './ui.js';
import { GIFT_NOTE } from '../config.js';

const routes = [
  [/^#\/map$/, 'map'], [/^#\/quiz$/, 'quiz'], [/^#\/identify$/, 'identify'], [/^#\/notebook$/, 'notebook'],
  [/^#\/bird\/(\d+)$/, 'species'], [/^/, 'nearby'],
];
const view = document.getElementById('view');
const scrolls = new Map();
let cleanup, current = location.hash;

async function route() {
  const hash = location.hash || '#/';
  const join = hash.match(/^#\/join\/([\w-]{6,})$/);
  if (join) {
    store.set({ flock: join[1] });
    store.sync();
    toast('Joined your shared notebook ♥');
    return location.replace('#/notebook');
  }
  scrolls.set(current, scrollY);
  current = hash;
  const [re, name] = routes.find(([re]) => re.test(hash));
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (name === 'identify' ? 'nearby' : name)));
  try { cleanup?.(); } catch {}
  cleanup = null;
  const el = document.createElement('div');  // fresh container so stale async renders land nowhere
  view.replaceChildren(el);
  scrollTo(0, 0);
  try {
    const mod = await import(`./views/${name}.js`);
    const c = await mod.render(el, ...(hash.match(re).slice(1)));
    if (el.isConnected) { cleanup = c; scrollTo(0, scrolls.get(hash) || 0); } else c?.();
  } catch (err) {
    console.error(err);
    if (el.isConnected) el.innerHTML = `<p class="empty">Hmm, the birds flew off.<br><small class="muted">${err.message}</small></p>`;
  }
}

addEventListener('hashchange', route);
route();

// Partner updates → sticker for the first new bird, toasts for the rest.
store.on('partner', fresh => {
  const [e, ...more] = fresh;
  sticker({ img: e.my_photo || e.photo, kicker: `${e.who} spotted one!`, title: e.common, sub: e.place || '' });
  more.forEach(m => toast(`♥ ${m.who} spotted a ${m.common}`));
});
const tick = () => document.visibilityState === 'visible' && store.sync();
setInterval(tick, 30000);
document.addEventListener('visibilitychange', tick);
tick();

if (GIFT_NOTE && !store.get().opened) letter(GIFT_NOTE, () => store.set({ opened: true }));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
