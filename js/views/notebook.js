// Our Notebook — the shared checklist/journal of catalogued birds + sync settings.
import { SUPABASE_URL, SUPABASE_KEY } from '../../config.js';
import { store } from '../store.js';
import { esc, $, icon, empty, toast, shrink } from '../ui.js';

const TAPES = ['rgba(233,196,106,.65)', 'rgba(127,163,181,.55)', 'rgba(232,165,152,.65)', 'rgba(93,122,79,.32)'];
const W1 = ['wren', 'robin', 'finch', 'heron', 'owl', 'swift', 'lark', 'jay', 'dove', 'kite', 'tern', 'crane'];
const W2 = ['maple', 'cedar', 'willow', 'fern', 'pine', 'birch', 'meadow', 'river', 'moss', 'clover', 'aspen', 'brook'];
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const rot = id => (hash(id) % 7 - 3) * .8;
const newCode = () => { const r = crypto.getRandomValues(new Uint32Array(3)); return `${W1[r[0] % 12]}-${W2[r[1] % 12]}-${100000 + r[2] % 900000}`; };
const ago = iso => {
  const s = (Date.now() - new Date(iso)) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${s / 60 | 0} min ago` : s < 86400 ? `${s / 3600 | 0} h ago` : `on ${DAY.format(new Date(iso))}`;
};

export async function render(el) {
  let tab = 'journal', editing = null, timer;
  const me = () => store.get().me || 'Me';
  const who = name => `<span class="who" style="--tape:${TAPES[name === me() ? 0 : 1 + hash(name) % 3]}">${esc(name)}</span>`;

  const entry = e => `<article class="nb-entry">
    <a class="polaroid nb-thumb" href="#/bird/${e.taxon_id}" style="--r:${rot(e.id)}deg"><span class="tape"></span>${e.my_photo || e.photo ? `<img loading="lazy" src="${esc(e.my_photo || e.photo)}" alt="">` : ''}</a>
    <div>
      <a href="#/bird/${e.taxon_id}"><h3>${esc(e.common)}</h3></a>
      <p class="sci">${DAY.format(new Date(e.at))}${e.place ? ` · ${esc(e.place)}` : ''}</p>
      ${who(e.who)}
      ${editing === e.id ? `<textarea class="input" data-note="${esc(e.id)}" rows="3" placeholder="What was it up to?">${esc(e.note || '')}</textarea>`
        : e.note ? `<p class="nb-note" data-edit="${esc(e.id)}">${esc(e.note)}</p>` : `<button class="nb-add" data-edit="${esc(e.id)}">+ add a note</button>`}
      ${store.get().flock ? `<label class="nb-add">${e.my_photo ? 'change photo' : '+ add your photo'}<input type="file" accept="image/*" data-photo="${esc(e.id)}" hidden></label>` : ''}
    </div></article>`;

  const tile = e => `<a class="nb-sticker" href="#/bird/${e.taxon_id}" style="--r:${rot(e.id) * 2}deg"><span>${e.my_photo || e.photo ? `<img loading="lazy" src="${esc(e.my_photo || e.photo)}" alt="">` : ''}</span><b>${esc(e.common)}</b></a>`;

  const settings = st => {
    const sync = !(SUPABASE_URL && SUPABASE_KEY) ? `<p class="muted">Syncing isn't set up yet — see the README.</p>`
      : !st.flock ? `<p class="muted">Share one notebook between both your phones.</p>
        <button class="btn" data-new>Start a shared notebook</button>
        <div class="nb-row"><input class="input" data-code placeholder="Have a code? wren-maple-482913" autocapitalize="none" autocorrect="off"><button class="btn ghost" data-join>Join</button></div>`
      : `<div><p class="muted">Shared notebook code</p><p class="nb-code">${esc(st.flock)}</p></div>
        <div class="nb-row"><button class="btn" data-invite>${icon('heart')} Send invite link</button><button class="btn ghost" data-sync>Sync now</button></div>
        <p class="muted">${st.syncError ? `Couldn't sync (${esc(st.syncError)}) — will retry.` : st.syncedAt ? `Synced ${ago(st.syncedAt)}` : 'Not synced yet'}</p>
        <button class="nb-leave" data-leave>Leave this notebook</button>`;
    return `<section class="card nb-settings"><h3>Notebook settings</h3>
      ${st.me ? `<label><span class="muted">Your name</span><input class="input" data-me value="${esc(st.me)}" placeholder="Your name"></label>` : ''}${sync}</section>`;
  };

  function draw() {
    const st = store.get(), first = new Map();
    [...st.entries].sort((a, b) => new Date(a.at) - new Date(b.at)).forEach(e => first.has(e.taxon_id) || first.set(e.taxon_id, e));
    const list = [...first.values()].reverse();  // newest first, one per species
    const people = {}, groups = new Map(), now = new Date();
    list.forEach(e => {
      people[e.who] = (people[e.who] || 0) + 1;
      const k = MONTH.format(new Date(e.at));
      (groups.get(k) || groups.set(k, []).get(k)).push(e);
    });
    const partner = Object.keys(people).find(n => n !== me());
    const thisMonth = list.filter(e => { const d = new Date(e.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }).length;

    el.innerHTML = `
      <header class="page-head"><div>
        <h1>${st.me && partner ? `${esc(st.me)} &amp; ${esc(partner)}’s Notebook` : 'Our Notebook'}</h1>
        <p class="sub">${list.length ? `${list.length} species · since ${DAY.format(new Date(list.at(-1).at))}` : 'a field journal for two'}</p>
      </div></header>
      ${st.me ? '' : `<label class="card nb-nudge"><span>What should we call you?</span><input class="input" data-me placeholder="Your name"></label>`}
      ${list.length ? `
        <div class="nb-stats">
          <div class="card stat"><b>${list.length}</b><span>species</span></div>
          <div class="card stat"><b>${thisMonth}</b><span>this month</span></div>
          <div class="nb-people">${Object.entries(people).map(([n, c]) => `${who(n)}<b class="sci">${c}</b>`).join('')}</div>
        </div>
        <div class="chips">${[['journal', 'Journal'], ['stickers', 'Stickers']].map(([k, l]) => `<button class="chip" data-view="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
        ${tab === 'journal'
          ? [...groups].map(([m, es]) => `<h3 class="nb-month">${m}</h3>${es.map(entry).join('')}`).join('')
          : `<div class="nb-stickers">${list.map(tile).join('')}</div>`}`
      : `<div class="card nb-empty">${empty('Your first bird is out there somewhere')}<a class="btn" href="#/">Find birds nearby</a></div>`}
      ${settings(st)}`;
    if (editing) $('[data-note]', el)?.focus();
  }

  // Redraw on changes, but never while someone is typing, and a beat after blur so taps still land.
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => el.contains(document.activeElement) && document.activeElement.matches('input, textarea') || draw(), 250);
  };
  const joinCode = (code, msg) => { store.set({ flock: code, syncedAt: null, syncError: null }); store.sync(); toast(msg); };
  const invite = code => {
    const url = `${location.origin}${location.pathname}#/join/${code}`;
    if (navigator.share) return navigator.share({ title: 'Birdbook', text: 'Come birding with me — join our notebook ♥', url }).catch(() => {});
    navigator.clipboard ? navigator.clipboard.writeText(url).then(() => toast('Invite link copied ♥'), () => toast(esc(url), 6000)) : toast(esc(url), 6000);
  };

  el.addEventListener('click', e => {
    const t = e.target.closest('[data-view], [data-edit], [data-new], [data-join], [data-invite], [data-sync], [data-leave]');
    if (!t) return;
    const d = t.dataset;
    if (d.view) { tab = d.view; draw(); }
    else if (d.edit) { editing = d.edit; draw(); }
    else if ('new' in d) joinCode(newCode(), 'Shared notebook started ♥');
    else if ('join' in d) {
      const c = $('[data-code]', el).value.trim().toLowerCase().replace(/[^\w-]/g, '');
      c.length >= 6 ? joinCode(c, 'Notebook connected ♥') : toast('That code looks too short');
    }
    else if ('invite' in d) invite(store.get().flock);
    else if ('sync' in d) store.sync().then(() => toast(store.get().syncError ? "Couldn't sync just now" : 'All synced ♥'));
    else if ('leave' in d && confirm('Leave this shared notebook? Your birds stay on this phone.')) store.set({ flock: '', syncedAt: null, syncError: null });
  });
  el.addEventListener('change', async e => {
    if (e.target.matches('[data-me]')) return store.set({ me: e.target.value.trim() });
    const id = e.target.dataset.photo, file = e.target.files?.[0];
    if (!id || !file) return;
    try { store.update(id, { my_photo: await shrink(file, 1200) }); toast('Photo added ♥'); }
    catch { toast('Couldn’t open that photo'); }
  });
  el.addEventListener('focusout', e => {
    if (e.target.matches('[data-note]')) {
      const id = e.target.dataset.note, note = e.target.value.trim() || null;
      editing = null;
      if ((store.get().entries.find(x => x.id === id)?.note || null) !== note) return store.update(id, { note });
    }
    later();
  });
  const off = store.on('change', later);

  draw();
  return () => { off(); clearTimeout(timer); };
}
