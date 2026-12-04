// Map explorer: tap anywhere to see which birds are found there.
import { nearby, placeName } from '../api.js';
import { store, locate } from '../store.js';
import { esc, $, loader, empty, icon, toast, baseMap } from '../ui.js';

const PIN = () => L.divIcon({
  className: 'drop-pin', iconSize: [36, 36], iconAnchor: [18, 35],
  html: '<svg viewBox="0 0 24 24"><path d="M12 22s-7-6.4-7-12.5a7 7 0 0 1 14 0C19 15.6 12 22 12 22z"/><circle cx="12" cy="9.5" r="2.6"/></svg>',
});
const row = (b, spotted) => `<a class="mini" href="#/bird/${b.id}">
  ${b.photo ? `<img loading="lazy" src="${esc(b.photo)}" alt="">` : '<i class="ph0"></i>'}
  <span><b>${esc(b.common)}</b><i class="sci">${esc(b.sci)}</i></span>
  ${spotted ? `<span class="tick">${icon('check')}</span>` : ''}<em>seen ${b.count}×</em></a>`;

export async function render(el) {
  el.innerHTML = `<div class="explore"><div class="map"></div>
    <div class="map-hint">${icon('pin')} Tap anywhere to see its birds</div>
    <button class="loc-btn map-locate" aria-label="Find me">${icon('locate')}</button></div>`;
  const spot = store.get().spot;
  const map = await baseMap($('.map', el), spot ? { lat: spot.lat, lng: spot.lng, zoom: 10 } : { lat: 39.5, lng: -98.35, zoom: 4 });

  // Where the two of you have catalogued birds
  const ours = L.layerGroup().addTo(map);
  let oursKey;
  const drawOurs = () => {
    const pts = store.get().entries.filter(e => e.lat != null && e.lng != null), key = pts.map(e => e.id).join();
    if (key === oursKey) return;
    oursKey = key; ours.clearLayers();
    pts.forEach(e => L.marker([e.lat, e.lng], { icon: L.divIcon({ className: 'our-mark', iconSize: [28, 28], html: icon('check') }) })
      .bindPopup(`<a href="#/bird/${e.taxon_id}"><b>${esc(e.common)}</b></a><br><span class="muted">${esc(e.who)} · ${new Date(e.at).toLocaleDateString()}</span>`)
      .addTo(ours));
  };
  drawOurs();
  const off = store.on('change', drawOurs);

  // Bottom sheet with the birds at the tapped point
  const sheet = Object.assign(document.createElement('div'), { className: 'sheet' });
  document.body.append(sheet);
  let pin, ring, cur, token = 0;
  const close = () => { token++; sheet.classList.remove('open'); pin?.remove(); ring?.remove(); pin = ring = null; };
  const head = (name, sub) => `<div class="sheet-head"><div><h3>${esc(name)}</h3><div class="sci">${esc(sub)}</div></div>
    <button class="loc-btn close" aria-label="Close">${icon('x')}</button></div>`;

  sheet.addEventListener('click', e => {
    if (e.target.closest('.close')) close();
    if (e.target.closest('.make-home') && cur) { store.set({ spot: cur }); toast(`${cur.name} is now your birding area ♥`); }
  });

  map.on('click', async ({ latlng }) => {
    const t = ++token, lat = +latlng.lat.toFixed(3), lng = +latlng.lng.toFixed(3);
    $('.map-hint', el)?.classList.add('gone');
    pin?.remove(); ring?.remove();
    ring = L.circle([lat, lng], { radius: 10000, color: '#c1653d', weight: 2, dashArray: '6 7', fillColor: '#c1653d', fillOpacity: .06 }).addTo(map);
    pin = L.marker([lat, lng], { icon: PIN(), interactive: false }).addTo(map);
    map.panTo(map.unproject(map.project([lat, lng]).add([0, map.getSize().y * .22])));
    sheet.innerHTML = head('Looking around…', `${lat}, ${lng}`) + loader();
    sheet.classList.add('open');
    const [place, found] = await Promise.allSettled([placeName(lat, lng), nearby({ lat, lng, radius: 10 })]);
    if (t !== token) return;
    const name = place.value || `${lat}, ${lng}`, birds = (found.value || []).slice(0, 30);
    cur = { lat, lng, name };
    sheet.innerHTML = head(name, found.value ? `${found.value.length} species within 10 km` : 'Couldn’t reach iNaturalist')
      + `<button class="btn ghost make-home">${icon('pin')} Make this our birding area</button>`
      + (birds.length ? `<div class="mini-list">${birds.map(b => row(b, store.has(b.id))).join('')}</div>`
        : empty(found.value ? 'No bird sightings logged here yet — try somewhere nearby.' : 'Try again in a moment.'));
  });

  $('.map-locate', el).onclick = async e => {
    const b = e.currentTarget; b.classList.add('busy');
    const s = await locate(); b.classList.remove('busy');
    s ? map.flyTo([s.lat, s.lng], 11) : toast("Couldn't get your location");
  };

  return () => { off(); token++; map.remove(); sheet.remove(); };
}
