// Shared UI helpers, icons and celebration effects.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const PATHS = {
  check: '<path d="M5 12.5 9.5 17 19 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  pin: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  feather: '<path d="M20 4C11 4 6 9 5 19M5 19c6 0 11-3 13-9M9 15h6M4 20l1-1"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
export const icon = name => `<svg class="i" viewBox="0 0 24 24">${PATHS[name] || ''}</svg>`;

export const loader = (text = 'Looking for birds…') => `<div class="loader"><span class="egg"></span>${esc(text)}</div>`;
export const empty = text => `<p class="empty">${esc(text)}</p>`;

/** Bird tile used in every list. b = { id, common, sci, photo } */
export const birdCard = (b, spotted = false) => `
  <a class="bird-card${spotted ? ' spotted' : ''}" href="#/bird/${b.id}">
    <div class="ph">${b.photo ? `<img loading="lazy" src="${esc(b.photo)}" alt="">` : ''}${spotted ? `<span class="mini-stamp">${icon('check')}</span>` : ''}</div>
    <b>${esc(b.common)}</b><i class="sci">${esc(b.sci)}</i>
  </a>`;

export function toast(html, ms = 3200) {
  const t = Object.assign(document.createElement('div'), { className: 'toast', innerHTML: html });
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

/** Thunk a rubber stamp onto an element (needs position:relative). */
export function stamp(el, text = 'Spotted!', { x = '50%', y = '50%', rot = -12 } = {}) {
  const s = Object.assign(document.createElement('div'), { className: 'stamp', textContent: text });
  s.style.cssText = `left:${x};top:${y};translate:-50% -50%;--rot:${rot}deg`;
  el.append(s);
  el.classList.remove('thunk'); void el.offsetWidth; el.classList.add('thunk');
  navigator.vibrate?.(25);
  return s;
}

export function confetti(n = 26) {
  const colors = ['#c1653d', '#e9c46a', '#7fa3b5', '#5d7a4f', '#e8a598'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % 5]};--dx:${(Math.random() - .5) * 140}px;--rot:${Math.random() * 900 - 450}deg;animation-duration:${1.6 + Math.random() * 1.4}s;animation-delay:${Math.random() * .3}s`;
    document.body.append(c);
    setTimeout(() => c.remove(), 3400);
  }
}

function overlay(inner, onClose) {
  const o = Object.assign(document.createElement('div'), { className: 'overlay', innerHTML: inner });
  const close = () => { o.classList.add('out'); setTimeout(() => o.remove(), 250); onClose?.(); };
  o.addEventListener('click', e => (e.target === o || e.target.closest('[data-close]')) && close());
  document.body.append(o);
  return close;
}

/** Big "new bird unlocked" sticker with confetti. */
export function sticker({ img, title, kicker = 'New bird unlocked', sub = '' }) {
  confetti();
  navigator.vibrate?.([20, 40, 20]);
  const close = overlay(`<div class="sticker" data-close>${img ? `<img src="${esc(img)}" alt="">` : ''}
    <div class="kicker">${esc(kicker)}</div><h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div>`);
  setTimeout(close, 4500);
}

/** One-time letter (the gift note). */
export const letter = (text, onClose) =>
  overlay(`<div class="letter"><span class="seal">${icon('heart')}</span>${esc(text)}<br><button class="btn" data-close>Let's go birding</button></div>`, onClose);

/** Leaflet map with soft paper-toned tiles. Leaflet loads with `defer`, so await it. */
export async function baseMap(el, { lat = 39, lng = -98, zoom = 4, ...opts } = {}) {
  while (!window.L) await new Promise(r => setTimeout(r, 30));
  const map = L.map(el, { zoomControl: false, attributionControl: true, ...opts }).setView([lat, lng], zoom);
  const esri = layer => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_${layer}/MapServer/tile/{z}/{y}/{x}`;
  L.tileLayer(esri('Base'), { className: 'paper-tiles', maxZoom: 16, attribution: 'Tiles © Esri · data <a href="https://www.inaturalist.org">iNaturalist</a>' }).addTo(map);
  L.tileLayer(esri('Reference'), { className: 'paper-tiles', maxZoom: 16, pane: 'shadowPane' }).addTo(map);
  return map;
}

/** Photo (File or data URL) → JPEG data URL no bigger than max px. Redrawing drops GPS and other metadata. */
export async function shrink(src, max = 1600) {
  const im = new Image(), url = typeof src === 'string' ? src : URL.createObjectURL(src);
  im.src = url;
  await im.decode();
  const k = Math.min(1, max / Math.max(im.width, im.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  if (url !== src) URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', .8);
}
