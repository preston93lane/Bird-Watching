// Nearby: species seen around your birding area, with progress, search and filters.
import { nearby, placeName, search } from '../api.js';
import { store, here, locate } from '../store.js';
import { esc, $, $$, loader, empty, birdCard, icon, toast } from '../ui.js';

const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
const chip = (attr, val, label, on) => `<button class="chip" data-${attr}="${val}" aria-pressed="${on}">${label}</button>`;

export async function render(el) {
  el.innerHTML = loader('Finding your spot…');
  const spot = await here();
  if (!spot) {
    el.innerHTML = `<div class="card where">
      <h2>Where are we birding?</h2>
      <p class="muted">Share your location to see the birds around you.</p>
      <button class="btn use">${icon('locate')} Use my location</button>
      <a class="maplink" href="#/map">or pick a spot on the map</a></div>`;
    $('.use', el).onclick = async () => (await locate()) ? reload() : toast("Couldn't get your location");
    return;
  }

  const month = new Date().getMonth() + 1, monthName = new Date().toLocaleString('en', { month: 'long' });
  const lists = {}, load = s => lists[s] ||= nearby({ lat: spot.lat, lng: spot.lng, radius: 25, month: s === 'now' ? month : undefined });
  let season = 'now', sort = 'seen', q = '', tok = 0, timer, lastKey;
  let birds = await load('now');
  if (!birds.length) { season = 'all'; birds = await load('all'); }

  el.innerHTML = `
    <header class="page-head">
      <div><h1>Birds near <span class="hl place">${esc(spot.name || 'you')}</span></h1><div class="sub count"></div></div>
      <button class="loc-btn" aria-label="Use my location">${icon('locate')}</button>
    </header>
    <a class="btn rust id-pick" href="#/identify">Identify a photo</a>
    <div class="card tally"><h3></h3><div class="progress"><i></i></div></div>
    <label class="searchbox">${icon('search')}<input class="input" type="search" placeholder="Search birds…" autocomplete="off"></label>
    <div class="chips filters">
      ${chip('season', 'now', 'This month', season === 'now')}${chip('season', 'all', 'All year', season === 'all')}<span class="sep"></span>
      ${chip('sort', 'seen', 'Most seen', true)}${chip('sort', 'az', 'A–Z', false)}${chip('sort', 'todo', 'Not spotted', false)}${chip('sort', 'got', 'Spotted', false)}
    </div>
    <div class="bird-grid list"></div><div class="none"></div><div class="elsewhere"></div>`;

  if (!spot.name) placeName(spot.lat, spot.lng).then(name => {
    store.set({ spot: { ...store.get().spot, name } });
    const p = $('.place', el); if (p) p.textContent = name;
  }).catch(() => {});

  function draw() {
    const has = store.has, ql = q.toLowerCase();
    lastKey = store.get().entries.map(e => e.taxon_id).join();
    const n = birds.filter(b => has(b.id)).length;
    $('.tally h3', el).innerHTML = `${n} <span class="muted">of</span> ${birds.length} spotted`;
    $('.progress i', el).style.width = `${birds.length ? n / birds.length * 100 : 0}%`;
    $('.count', el).textContent = `${birds.length} species · ${season === 'now' ? monthName : 'all year'}`;
    let list = birds.filter(b => !ql || b.common.toLowerCase().includes(ql) || b.sci.toLowerCase().includes(ql));
    if (sort === 'az') list = [...list].sort((a, b) => a.common.localeCompare(b.common));
    if (sort === 'todo') list = list.filter(b => !has(b.id));
    if (sort === 'got') list = list.filter(b => has(b.id));
    $('.list', el).innerHTML = list.map(b => birdCard(b, has(b.id))).join('');
    $('.none', el).innerHTML = list.length ? '' : empty(
      q ? `No “${q}” around here` : sort === 'todo' ? 'You’ve spotted them all! ✨' : sort === 'got' ? 'Nothing checked off yet — go find one!' : 'No birds logged here yet. Try another spot on the map.');
    return list.length;
  }

  async function elsewhere() {
    const box = $('.elsewhere', el), tq = q;
    try {
      const local = new Set(birds.map(b => b.id)), res = (await search(tq)).filter(b => !local.has(b.id));
      if (tq === q && res.length) box.innerHTML = `<div class="section"><h3>Elsewhere</h3></div><div class="bird-grid">${res.map(b => birdCard(b, store.has(b.id))).join('')}</div>`;
    } catch {}
  }

  $('.searchbox input', el).addEventListener('input', e => {
    q = e.target.value.trim();
    const shown = draw();
    clearTimeout(timer); $('.elsewhere', el).innerHTML = '';
    if (q.length >= 3 && shown < 3) timer = setTimeout(elsewhere, 350);
  });

  $('.filters', el).addEventListener('click', async e => {
    const c = e.target.closest('.chip'); if (!c) return;
    if (c.dataset.sort) sort = c.dataset.sort;
    $$('[data-sort]', el).forEach(x => x.setAttribute('aria-pressed', x.dataset.sort === sort));
    if (!c.dataset.season || c.dataset.season === season) return draw();
    season = c.dataset.season;
    $$('[data-season]', el).forEach(x => x.setAttribute('aria-pressed', x.dataset.season === season));
    const t = ++tok;
    $('.list', el).innerHTML = ''; $('.none', el).innerHTML = loader();
    try { const b = await load(season); if (t === tok) birds = b; } catch { toast('Couldn’t reach iNaturalist'); }
    if (t === tok) draw();
  });

  $('.loc-btn', el).onclick = async ({ currentTarget: b }) => {
    b.classList.add('busy');
    (await locate()) ? reload() : (b.classList.remove('busy'), toast("Couldn't get your location"));
  };

  draw();
  const off = store.on('change', () => store.get().entries.map(e => e.taxon_id).join() !== lastKey && draw());
  return () => { off(); clearTimeout(timer); };
}
