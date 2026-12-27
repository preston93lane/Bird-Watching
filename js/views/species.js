// Species page: hero + catalog stamp, photo sets, field notes, calls, range/migration map, seasonality, related birds.
import { taxon, photos, sounds, months, related, tiles, findPlace } from '../api.js';
import { store } from '../store.js';
import { esc, $, $$, icon, loader, empty, birdCard, stamp, sticker, toast, baseMap, shrink } from '../ui.js';

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const day = d => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(d).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const isoDay = d => new Date(d).toLocaleDateString('en-CA');   // YYYY-MM-DD, local
const plain = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.trim();
const frame = p => `<figure class="sp-frame"><img loading="lazy" src="${esc(p.url)}" alt=""><figcaption class="credit">${esc(p.credit)}</figcaption></figure>`;
const strip = (list, what) => list.length ? `<div class="sp-strip">${list.map(frame).join('')}</div>` : empty(`No ${what} photos on iNaturalist yet`);
const col = (label, list) => `<div><h3>${label}</h3>${list.length ? list.slice(0, 3).map(frame).join('') : '<p class="muted">None yet</p>'}</div>`;

export async function render(el, id) {
  el.innerHTML = loader();
  const t = await taxon(+id);
  const spot = store.get().spot;
  const gallery = t.photos.length ? t.photos : t.photo ? [{ url: t.photo, credit: t.credit }] : [];
  const hero = gallery[0] || {};
  const audio = new Audio();
  let calls = [], playing = -1, timer, map, layer, month = 0, req = 0, dead = false;

  el.innerHTML = `<div class="sp">
    <button class="sp-back" aria-label="Back">${icon('back')}</button>
    <div class="sp-hero"><figure class="polaroid"><span class="tape"></span>${hero.url ? `<img src="${esc(hero.url)}" alt="${esc(t.common)}">` : ''}</figure></div>
    <p class="credit">${esc(hero.credit)}</p>
    <h1>${esc(t.common)}</h1><p class="sci">${esc(t.sci)}</p>
    <div class="chips sp-tags">${t.status ? `<span class="chip">${esc(t.status)}</span>` : ''}<span class="chip">${(t.observations || 0).toLocaleString()} sightings</span></div>
    <div class="sp-catalog"></div>

    <div class="section"><h2>Photos</h2></div>
    <div class="chips sp-kinds">${[['gallery', 'Gallery'], ['mf', 'Male vs Female'], ['nest', 'Nest'], ['eggs', 'Eggs']]
      .map(([k, n]) => `<button class="chip" data-k="${k}">${n}</button>`).join('')}</div>
    <div class="sp-photos"></div>

    <div class="section"><h2>Field notes</h2></div>
    <div class="card sp-notes">${plain(t.summary) ? `<p>${esc(plain(t.summary))}</p>` : '<p class="muted">No field notes yet.</p>'}
      ${t.wiki ? `<a class="sp-more" href="${esc(t.wiki)}" target="_blank" rel="noopener">Read more on Wikipedia →</a>` : ''}</div>

    <div class="section"><h2>Calls &amp; songs</h2></div>
    <div class="card sp-calls">${loader('Listening…')}</div>

    <div class="section"><h2>Range &amp; migration</h2></div>
    <div class="sp-map"></div>
    <div class="sp-month"><button class="btn sp-mplay" aria-label="Play through the year">${icon('play')}</button>
      <input type="range" min="0" max="12" value="0" aria-label="Month"><span class="sp-mlabel">All year</span></div>
    <p class="credit sp-legend"><span class="sw range"></span>shaded = known range <span class="sw dot"></span>dots = sightings that month</p>
    <h3 class="sp-season-title"></h3><div class="sp-season"></div>

    <div class="section"><h2>Close cousins</h2></div>
    <div class="sp-related">${loader('Finding relatives…')}</div>
  </div>`;

  const wrap = $('.sp-hero', el), q = s => $(s, el);

  // Catalog: button or permanent stamp + who/when/where.
  let editing = false;   // the place/date form is open: don't redraw over it
  function catalog() {
    if (editing) return;
    const e = store.entry(t.id), box = q('.sp-catalog');
    if (!e) { $('.sp-stamp', wrap)?.remove(); box.innerHTML = `<button class="btn rust sp-spot">${icon('check')} Spotted it!</button><button class="sp-link sp-edit">Add from a trip</button>`; return; }
    if (!$('.sp-stamp', wrap)) wrap.insertAdjacentHTML('beforeend', `<div class="stamp sp-stamp static" style="left:50%;top:50%;translate:-50% -50%;--rot:-12deg">Spotted · ${esc(day(e.at))}</div>`);
    box.innerHTML = `<p class="muted">Spotted by <b>${esc(e.who)}</b> · ${esc(day(e.at))}${e.place ? ` · ${esc(e.place)}` : ''}
      <button class="sp-link sp-edit">edit</button><button class="sp-link sp-remove">remove</button></p>
      ${e.my_photo ? `<figure class="sp-mine"><img src="${esc(e.my_photo)}" alt="Our photo"></figure>` : ''}
      ${store.get().flock ? `<label class="sp-link">${e.my_photo ? 'change our photo' : '+ add our photo'}<input type="file" accept="image/*" class="sp-file" hidden></label>` : ''}`;
  }
  function form() {
    const e = store.entry(t.id);
    editing = true;
    q('.sp-catalog').innerHTML = `<form class="sp-form">
      <input class="input" name="place" placeholder="Where? e.g. Kauai, Hawaii" aria-label="Where" value="${esc(e?.place || '')}">
      <input class="input" name="day" type="date" aria-label="When" required max="${isoDay(Date.now())}" value="${isoDay(e?.at || Date.now())}">
      <button class="btn rust">Save sighting</button><button type="button" class="sp-link sp-cancel">cancel</button></form>`;
  }
  async function saveForm(f) {
    f.querySelector('.btn').disabled = true;
    const e = store.entry(t.id), place = f.place.value.trim() || null, date = f.day.value, patch = {};
    if (!e || date !== isoDay(e.at)) patch.at = new Date(`${date}T12:00`).toISOString();
    if (!e || place !== e.place) {
      const hit = place && await findPlace(place).catch(() => null);
      Object.assign(patch, { place, lat: hit?.lat ?? null, lng: hit?.lng ?? null });   // only columns the shared table has
    }
    if (!f.isConnected) return;
    editing = false;
    if (e) store.update(e.id, patch);
    else {
      store.add({ id: t.id, common: t.common, sci: t.sci, photo: t.photo }, patch);
      sticker({ img: hero.url || t.photo, title: t.common });
    }
    $('.sp-stamp', wrap)?.remove();
    catalog();
  }
  catalog();
  const off = store.on('change', catalog);

  // Photos by kind (lazy, latest tap wins).
  async function showKind(k) {
    $$('.sp-kinds .chip', el).forEach(c => c.setAttribute('aria-pressed', c.dataset.k === k));
    const box = q('.sp-photos'), my = ++req;
    if (k === 'gallery') return (box.innerHTML = strip(gallery, 'bird'));
    box.innerHTML = loader('Flipping through photos…');
    try {
      const html = k === 'mf'
        ? await Promise.all([photos(t.id, 'male'), photos(t.id, 'female')]).then(([m, f]) => m.length || f.length
          ? `<div class="sp-mf">${col('♂ Male', m)}${col('♀ Female', f)}</div><p class="muted">If they look the same, the sexes are alike in this species.</p>`
          : empty('No male/female photos on iNaturalist yet'))
        : strip(await photos(t.id, k), k === 'nest' ? 'nest' : 'egg');
      if (my === req) box.innerHTML = html;
    } catch { if (my === req) box.innerHTML = empty('Couldn’t load photos right now'); }
  }
  showKind('gallery');

  // Calls: one shared Audio element.
  const callBtn = (i, on) => { const r = q(`.sp-call[data-i="${i}"]`); if (r) { r.classList.toggle('on', on); $('.sp-play', r).innerHTML = icon(on ? 'pause' : 'play'); } };
  audio.onplay = () => callBtn(playing, true);
  audio.onpause = audio.onended = () => callBtn(playing, false);
  audio.ontimeupdate = () => { const b = q(`.sp-call[data-i="${playing}"] .sp-track i`); if (b && audio.duration) b.style.width = `${audio.currentTime / audio.duration * 100}%`; };
  function toggleCall(i) {
    if (playing === i && !audio.paused) return audio.pause();
    if (playing !== i) { callBtn(playing, false); audio.src = calls[i].url; playing = i; }
    audio.play().catch(() => toast('Couldn’t play that recording'));
  }
  sounds(t.id).then(list => {
    calls = list;
    q('.sp-calls').innerHTML = list.length ? list.map((s, i) => `<div class="sp-call" data-i="${i}">
      <button class="sp-play" aria-label="Play recording ${i + 1}">${icon('play')}</button>
      <div class="sp-call-info"><b>Recording ${i + 1}</b>${s.place ? ` <span class="muted">· ${esc(s.place)}</span>` : ''}
        <div class="sp-track"><i></i></div><p class="credit">${esc(s.credit)}</p></div></div>`).join('') : empty('No recordings yet');
  }).catch(() => { q('.sp-calls').innerHTML = empty('Couldn’t load calls right now'); });

  // Range + monthly sightings map.
  function setMonth(m) {
    month = m;
    q('.sp-month input').value = m;
    q('.sp-mlabel').textContent = m ? FULL[m - 1].slice(0, 3) : 'All year';
    layer?.setUrl(tiles.sightings(t.id, m));
    $$('.sp-col', el).forEach(b => b.classList.toggle('on', +b.dataset.m === m));
  }
  function stopMonths() { clearInterval(timer); timer = null; q('.sp-mplay').innerHTML = icon('play'); }
  function playMonths() {
    if (timer) return stopMonths();
    q('.sp-mplay').innerHTML = icon('pause');
    let m = month % 12;
    setMonth(++m);
    timer = setInterval(() => { m = m % 12 + 1; setMonth(m); }, 900);
  }
  baseMap(q('.sp-map'), { lat: spot?.lat ?? 25, lng: spot?.lng ?? -30, zoom: spot ? 3 : 2, scrollWheelZoom: false }).then(m => {
    if (dead) return m.remove();
    map = m;
    L.tileLayer(tiles.range(t.id), { opacity: .4, errorTileUrl: BLANK }).addTo(map);
    layer = L.tileLayer(tiles.sightings(t.id, month), { opacity: .8, errorTileUrl: BLANK }).addTo(map);
    setTimeout(() => map?.invalidateSize(), 50);
  });

  // Seasonality bars: local first, worldwide fallback.
  (async () => {
    let data = spot ? await months(t.id, { lat: spot.lat, lng: spot.lng, radius: 300 }) : [];
    let title = `When it’s around ${spot?.name || 'here'}`;
    if (!data.some(Boolean)) { data = await months(t.id); title = 'When it’s seen worldwide'; }
    const max = Math.max(...data, 1);
    q('.sp-season-title').textContent = title;
    q('.sp-season').innerHTML = data.map((n, i) => `<button class="sp-col" data-m="${i + 1}" aria-label="${FULL[i]}: ${n} sightings">
      <span class="bar"><i style="height:${Math.max(3, n / max * 100)}%"></i></span><span>${FULL[i][0]}</span></button>`).join('');
    setMonth(month);
  })().catch(() => { q('.sp-season').innerHTML = empty('No seasonal data yet'); });

  related(t).then(list => {
    q('.sp-related').innerHTML = list.length ? `<div class="row-scroll">${list.map(b => birdCard(b, store.has(b.id))).join('')}</div>` : empty('No close cousins found');
  }).catch(() => { q('.sp-related').innerHTML = empty('Couldn’t find relatives right now'); });

  // One delegated handler for the page.
  el.addEventListener('click', e => {
    const c = sel => e.target.closest(sel);
    if (c('.sp-back')) history.length > 1 ? history.back() : (location.hash = '#/');
    else if (c('.sp-spot')) {
      stamp(wrap, `Spotted · ${day(Date.now())}`).classList.add('sp-stamp');
      store.add({ id: t.id, common: t.common, sci: t.sci, photo: t.photo }, spot ? { lat: spot.lat, lng: spot.lng, place: spot.name || null } : {});
      setTimeout(() => sticker({ img: hero.url || t.photo, title: t.common }), 600);
    }
    else if (c('.sp-edit')) form();
    else if (c('.sp-cancel')) { editing = false; catalog(); }
    else if (c('.sp-remove') && confirm(`Remove ${t.common} from your notebook?`)) store.remove(t.id);
    else if (c('.sp-kinds .chip')) showKind(c('.sp-kinds .chip').dataset.k);
    else if (c('.sp-play')) toggleCall(+c('.sp-call').dataset.i);
    else if (c('.sp-mplay')) playMonths();
    else if (c('.sp-col')) { stopMonths(); setMonth(+c('.sp-col').dataset.m === month ? 0 : +c('.sp-col').dataset.m); }
  });
  el.addEventListener('change', async e => {
    const file = e.target.matches('.sp-file') && e.target.files[0];
    if (!file) return;
    try { const my_photo = await shrink(file, 1200); store.update(store.entry(t.id).id, { my_photo }); toast('Photo added ♥'); }
    catch { toast('Couldn’t open that photo'); }
  });
  el.addEventListener('submit', e => { e.preventDefault(); saveForm(e.target); });
  q('.sp-month input').addEventListener('input', e => { stopMonths(); setMonth(+e.target.value); });

  return () => {
    dead = true; off(); clearInterval(timer);
    audio.pause(); audio.removeAttribute('src');
    map?.remove();
  };
}
