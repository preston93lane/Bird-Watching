// Identify a photo: send it to the `identify` function, show the top matches.
import { SUPABASE_URL, SUPABASE_KEY } from '../../config.js';
import { nearby, search, placeName, findPlace } from '../api.js';
import { store, here } from '../store.js';
import { esc, $, loader, empty, icon, sticker, toast } from '../ui.js';

const EXIF = 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.esm.mjs';
let last; // { url, result, seen } — kept so results survive a visit to a species page

/** Where and when the photo says it was taken (either may be missing). */
async function photoInfo(file) {
  try {
    const d = await (await import(EXIF)).default.parse(file);
    return {
      spot: Number.isFinite(d?.latitude) ? { lat: d.latitude, lng: d.longitude } : null,
      date: d?.DateTimeOriginal instanceof Date && !isNaN(d.DateTimeOriginal) ? d.DateTimeOriginal : null,
    };
  } catch { return { spot: null, date: null }; }
}
const ymd = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
const monthName = d => (d || new Date()).toLocaleString('en', { month: 'long' });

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

/** seen = { spot, date }; anything missing falls back to the saved area and today. */
async function ask(url, seen) {
  const spot = seen.spot || await here(), month = (seen.date || new Date()).getMonth() + 1;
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
  return { ...d, checked: `Checked birds ${place ? `near ${place}` : 'without a location'} · ${monthName(seen.date)}`, place };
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
    out.innerHTML = photo(last.url) + `<p class="muted">${esc(last.result.checked)} · <button class="id-change" data-change>change</button></p>
      <p>${esc(last.result.note)}</p>` + last.result.matches.map(card).join('');
  };
  if (last) draw();

  async function run(url, seen) {
    out.innerHTML = photo(url) + loader('Flipping through the field guide…');
    try {
      last = { url, seen, result: await ask(url, seen) };
      draw();
    } catch (err) {
      out.innerHTML = photo(url) + empty(err.message) + '<p style="text-align:center"><button class="btn" data-retry>Try again</button></p>';
      $('[data-retry]', out).onclick = () => run(url, seen);
    }
  }

  /** Ask where and when; both are optional. */
  function question(url, seen) {
    const saved = store.get().spot?.name || 'your saved area';
    out.innerHTML = photo(url) + `<form class="card id-form">
      <label>Where did you see it?<input class="input" name="where" value="${esc(seen.spot?.name || '')}"
        placeholder="${esc(seen.spot ? 'Using the photo’s location' : `Town or park (blank = ${saved})`)}"></label>
      <label>When?<input class="input" type="date" name="when" value="${ymd(seen.date)}" max="${ymd(new Date())}"></label>
      <p class="muted">Leave the date blank to use today.</p>
      <button class="btn rust">Identify</button></form>`;
    $('form', out).onsubmit = async e => {
      e.preventDefault();
      const { where, when } = e.target.elements, q = where.value.trim();
      let spot = seen.spot;
      if (q && q !== seen.spot?.name) {
        try { spot = await findPlace(q); } catch (err) { return toast(esc(err.message)); }
        if (!spot) return toast('Couldn’t find that place. Try a nearby town.');
      }
      run(url, { spot, date: when.value ? new Date(`${when.value}T12:00`) : null });
    };
  }

  $('input', el).onchange = async ({ target }) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    try {
      const [url, seen] = await Promise.all([shrink(file), photoInfo(file)]);
      seen.spot && seen.date ? run(url, seen) : question(url, seen);
    } catch { out.innerHTML = empty('Couldn’t open that photo'); }
  };

  el.addEventListener('click', e => {
    if (e.target.closest('[data-change]')) return question(last.url, last.seen);
    const t = e.target.closest('[data-add]');
    if (!t) return;
    const b = last.result.matches[t.dataset.add].bird, { seen, result } = last;
    const spot = seen.spot || store.get().spot;   // log it where and when it was seen
    store.add(b, {
      ...(spot && { lat: spot.lat, lng: spot.lng, place: result.place || null }),
      ...(seen.date && { at: seen.date.toISOString() }),
    });
    sticker({ img: b.photo, title: b.common });
    draw();
  });
}
