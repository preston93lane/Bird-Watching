// iNaturalist data layer (free, no API key). Every function returns trimmed, cached objects.
const API = 'https://api.inaturalist.org/v1';
const DAY = 864e5;
const mem = new Map();

async function get(path, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
  const r = await fetch(`${API}/${path}?${q}`);
  if (!r.ok) throw new Error(`iNaturalist ${r.status}`);
  return r.json();
}

/** Memoize in memory + localStorage (best effort, quota-safe). */
function cached(key, ttl, fn) {
  if (mem.has(key)) return mem.get(key);
  try {
    const c = JSON.parse(localStorage.getItem('bb.c.' + key));
    if (c && Date.now() - c.t < ttl) return mem.set(key, Promise.resolve(c.d)).get(key);
  } catch {}
  const p = fn().then(d => {
    try { localStorage.setItem('bb.c.' + key, JSON.stringify({ t: Date.now(), d })); }
    catch { Object.keys(localStorage).filter(k => k.startsWith('bb.c.')).forEach(k => localStorage.removeItem(k)); }
    return d;
  }, e => { mem.delete(key); throw e; });
  mem.set(key, p);
  return p;
}

/** Swap an iNat photo URL to another size: square | small | medium | large | original */
export const img = (url, size = 'medium') => url?.replace(/\/(square|thumb|small|medium|large|original)\./, `/${size}.`);

/** Normalize a taxon → { id, common, sci, photo, credit } */
export const bird = t => ({
  id: t.id, sci: t.name, common: t.preferred_common_name || t.name,
  photo: img(t.default_photo?.medium_url || t.default_photo?.square_url), credit: t.default_photo?.attribution,
});

const counts = async params => (await get('observations/species_counts', { iconic_taxa: 'Aves', quality_grade: 'research', ...params }))
  .results.filter(r => r.taxon.rank === 'species').map(r => ({ ...bird(r.taxon), count: r.count }));

/** The 300 most-observed bird species on Earth that have recordings. */
export const worldwide = () => cached('world', 7 * DAY, () => counts({ sounds: true, per_page: 300 }));

/** Bird species seen near a point. month (1-12) narrows to that time of year. → [{...bird, count}] most-seen first */
export const nearby = ({ lat, lng, radius = 25, month }) =>
  cached(`near:${(+lat).toFixed(2)},${(+lng).toFixed(2)},${radius},${month || ''}`, DAY, () => counts({ lat, lng, radius, month, per_page: 300 }));

/** Full species record. */
export const taxon = id => cached(`taxon:${id}`, 7 * DAY, async () => {
  const t = (await get(`taxa/${id}`)).results[0];
  return {
    ...bird(t), summary: t.wikipedia_summary || '', wiki: t.wikipedia_url, observations: t.observations_count,
    status: t.conservation_status?.status_name || null,
    ancestors: (t.ancestors || []).map(a => ({ id: a.id, rank: a.rank, sci: a.name, common: a.preferred_common_name })),
    photos: (t.taxon_photos || []).map(({ photo: p }) => ({ url: img(p.medium_url || p.url, 'large'), credit: p.attribution })),
  };
});

// iNat annotations: Sex (9): female 10, male 11 · Evidence of presence (22): egg 30, construction/nest 35
const ANNO = { male: [9, 11], female: [9, 10], nest: [22, 35], eggs: [22, 30] };

/** Observation photos of a kind: 'male' | 'female' | 'nest' | 'eggs'. → [{url, credit, obs}] */
export const photos = (id, kind) => cached(`ph:${id}:${kind}`, 7 * DAY, async () => {
  const [term_id, term_value_id] = ANNO[kind];
  const { results } = await get('observations', {
    taxon_id: id, term_id, term_value_id, photos: true, per_page: 10, order_by: 'votes',
    ...(term_id === 9 ? { quality_grade: 'research' } : { verifiable: true }),
  });
  return results.filter(o => o.photos?.length).map(o => ({ url: img(o.photos[0].url, 'large'), credit: o.photos[0].attribution, obs: o.id }));
});

/** Recordings of the bird's calls/songs. → [{url, credit, by, place, obs}] */
export const sounds = (id, n = 4) => cached(`snd:${id}`, 7 * DAY, async () => {
  const { results } = await get('observations', { taxon_id: id, sounds: true, quality_grade: 'research', per_page: n * 3, order_by: 'votes' });
  return results.flatMap(o => (o.sounds || []).filter(s => s.file_url).slice(0, 1)
    .map(s => ({ url: s.file_url, credit: s.attribution, by: o.user?.login, place: o.place_guess, obs: o.id }))).slice(0, n);
});

/** Observations per month [Jan..Dec]. Pass {lat,lng,radius} to limit to an area. */
export const months = (id, near = {}) => cached(`hist:${id}:${near.lat?.toFixed?.(1) ?? ''},${near.lng?.toFixed?.(1) ?? ''}`, 7 * DAY, async () =>
  Object.values((await get('observations/histogram', { taxon_id: id, interval: 'month_of_year', quality_grade: 'research', ...near })).results.month_of_year));

/** Closely related species: same genus, topped up from the same family. */
export const related = t => cached(`rel:${t.id}`, 7 * DAY, async () => {
  const species = async a => a ? (await get('taxa', { taxon_id: a.id, rank: 'species', per_page: 16, order_by: 'observations_count', order: 'desc' })).results : [];
  const out = [], seen = new Set([t.id]);
  for (const rank of ['genus', 'family']) {
    if (out.length >= 6) break;
    for (const x of await species(t.ancestors.find(a => a.rank === rank))) if (!seen.has(x.id)) { seen.add(x.id); out.push(bird(x)); }
  }
  return out.slice(0, 10);
});

/** Search birds by name. */
export const search = q => cached(`q30:${q.toLowerCase()}`, DAY, async () =>
  (await get('taxa/autocomplete', { q, taxon_id: 3, rank: 'species', per_page: 30 })).results.map(bird));

/** Leaflet tile URL templates. month: 1-12 to show only sightings in that month. */
export const tiles = {
  range: id => `${API}/taxon_ranges/${id}/{z}/{x}/{y}.png`,
  sightings: (id, month) => `${API}/grid/{z}/{x}/{y}.png?taxon_id=${id}&quality_grade=research&color=%23c1653d${month ? `&month=${month}` : ''}`,
};

/** Typed place → { lat, lng, name }, or null if not found (OpenStreetMap). */
export const findPlace = q => cached(`find:${q.toLowerCase()}`, 30 * DAY, async () => {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('Couldn’t look up that place. Try again.');
  const [p] = await r.json();
  return p ? { lat: +p.lat, lng: +p.lon, name: p.name || p.display_name.split(',')[0] } : null;
});

/** Human place name for coordinates (OpenStreetMap). */
export const placeName = (lat, lng) => cached(`place:${(+lat).toFixed(2)},${(+lng).toFixed(2)}`, 30 * DAY, async () => {
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=${lat}&lon=${lng}`).then(r => r.json());
  const a = r.address || {};
  return a.city || a.town || a.village || a.county || a.state || 'your area';
});
