// Identify a photo: send it to the `identify` function, show the top matches.
import { SUPABASE_URL, SUPABASE_KEY } from '../../config.js';
import { nearby, search, placeName } from '../api.js';
import { store, here } from '../store.js';
import { esc, $, loader, empty, icon, sticker } from '../ui.js';

let last; // { url, result } — kept so results survive a visit to a species page

/** Shrink to 1600px JPEG. Redrawing also drops GPS and other metadata. */
async function shrink(file) {
  const im = new Image();
  im.src = URL.createObjectURL(file);
  await im.decode();
  const k = Math.min(1, 1600 / Math.max(im.width, im.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  URL.revokeObjectURL(im.src);
  return c.toDataURL('image/jpeg', .85);
}

async function ask(url) {
  const spot = await here(), month = new Date().getMonth() + 1;
  let birds = [], place = spot?.name;
  if (spot) {
    birds = await nearby({ lat: spot.lat, lng: spot.lng, month }).catch(() => []);
    place ||= await placeName(spot.lat, spot.lng).catch(() => null);
  }
  const r = await fetch(`${SUPABASE_URL}/functions/v1/identify`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'x-flock': store.get().flock, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: url.split(',')[1], month, place, nearby: birds.map(b => `${b.common} (${b.sci})`) }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Photo ID failed (${r.status})`);
  // Link each match to its iNaturalist species (for photos, calls and the notebook).
  d.matches = await Promise.all(d.matches.map(async m => {
    const same = b => b.sci.toLowerCase() === m.sci.toLowerCase() || b.common.toLowerCase() === m.common.toLowerCase();
    return { ...m, bird: birds.find(same) || (await search(m.sci).catch(() => [])).find(same) };
  }));
  return d;
}

const SURE = { high: 'Pretty sure', medium: 'Maybe', low: 'A long shot' };
const card = (m, i) => `<article class="card id-match">
  <div class="id-top">${m.bird?.photo ? `<img src="${esc(m.bird.photo)}" alt="">` : ''}
    <div><h3>${esc(m.bird?.common || m.common)}</h3><p class="sci">${esc(m.sci)}</p><span class="chip">${SURE[m.confidence] || ''}</span></div></div>
  <ul>${m.look_for.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
  <p class="muted">${esc(m.tell_apart)}</p>
  ${m.bird ? `<div class="id-actions"><a class="btn ghost" href="#/bird/${m.bird.id}">Compare</a>
    ${store.has(m.bird.id) ? `<span class="muted">${icon('check')} In your notebook</span>` : `<button class="btn rust" data-add="${i}">That’s it!</button>`}</div>` : ''}</article>`;

export async function render(el) {
  if (!store.get().flock) {
    el.innerHTML = `${empty('Photo ID needs your shared notebook')}<p style="text-align:center"><a class="btn" href="#/notebook">Set it up</a></p>`;
    return;
  }
  el.innerHTML = `<header class="page-head"><div><h1>What bird is <span class="hl">this?</span></h1>
      <div class="sub">check the clues, then you decide</div></div></header>
    <label class="btn id-pick">Take or choose a photo<input type="file" accept="image/*" hidden></label>
    <div class="id-out"></div>`;
  const out = $('.id-out', el);
  const photo = url => `<figure class="polaroid id-photo"><span class="tape blue"></span><img src="${url}" alt="Your photo"></figure>`;
  const draw = () => {
    out.innerHTML = photo(last.url) + `<p>${esc(last.result.note)}</p>` + last.result.matches.map(card).join('');
  };
  if (last) draw();

  async function run(url) {
    out.innerHTML = photo(url) + loader('Flipping through the field guide…');
    try {
      last = { url, result: await ask(url) };
      draw();
    } catch (err) {
      out.innerHTML = photo(url) + empty(err.message) + '<p style="text-align:center"><button class="btn" data-retry>Try again</button></p>';
      $('[data-retry]', out).onclick = () => run(url);
    }
  }

  $('input', el).onchange = async ({ target }) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    try { await run(await shrink(file)); }
    catch { out.innerHTML = empty('Couldn’t open that photo'); }
  };

  el.addEventListener('click', e => {
    const t = e.target.closest('[data-add]');
    if (!t) return;
    const b = last.result.matches[t.dataset.add].bird, spot = store.get().spot;
    store.add(b, spot ? { lat: spot.lat, lng: spot.lng, place: spot.name || null } : {});
    sticker({ img: b.photo, title: b.common });
    draw();
  });
}
