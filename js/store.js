// App state in localStorage + shared notebook sync.
// Entry shape (also the Supabase row): { id, taxon_id, common, sci, photo, who, at, lat, lng, place, note }
import * as remote from './sync.js';

const KEY = 'bb.state';
const state = {
  me: '',          // your name, shown on entries
  flock: '',       // shared notebook code (both phones use the same one)
  spot: null,      // { lat, lng, name } — the area used for "Nearby"
  entries: [],     // catalogued birds, newest first, one per species
  deleted: [],     // ids removed offline, to delete remotely
  mine: [],        // ids of entries made on this phone
  quizBest: 0, photoBest: 0, songBest: 0, opened: false, syncedAt: null, syncError: null,
  ...JSON.parse(localStorage.getItem(KEY) || '{}'),
};
const subs = {};
const emit = (evt, data) => (subs[evt] || []).forEach(f => f(data));
const save = () => {
  const json = JSON.stringify(state);
  try { localStorage.setItem(KEY, json); }
  catch { Object.keys(localStorage).filter(k => k.startsWith('bb.c.')).forEach(k => localStorage.removeItem(k)); localStorage.setItem(KEY, json); }  // full: drop cached bird data
  emit('change', state);
};
let syncing;

export const store = {
  get: () => state,
  /** Subscribe: 'change' (any state change) | 'partner' (array of entries your partner just added). Returns unsubscribe. */
  on(evt, fn) { (subs[evt] ||= new Set()).add(fn); return () => subs[evt].delete(fn); },
  set(patch) {
    // Naming yourself later re-labels the birds this phone logged as "Me".
    if (patch.me && !state.me) state.entries.forEach(e => { if (state.mine.includes(e.id) && e.who === 'Me') Object.assign(e, { who: patch.me, pending: true }); });
    Object.assign(state, patch); save();
    if (patch.me) store.sync();
  },
  has: taxonId => state.entries.some(e => e.taxon_id === taxonId),
  entry: taxonId => state.entries.find(e => e.taxon_id === taxonId),

  /** Catalogue a bird. b = { id, common, sci, photo }; extra = { lat, lng, place, note } */
  add(b, extra = {}) {
    if (store.has(b.id)) return store.entry(b.id);
    const e = { id: crypto.randomUUID(), taxon_id: b.id, common: b.common, sci: b.sci, photo: b.photo, who: state.me || 'Me', at: new Date().toISOString(), lat: null, lng: null, place: null, note: null, ...extra, pending: true };
    state.entries.unshift(e); state.mine.push(e.id); save(); store.sync();
    return e;
  },
  update(id, patch) {
    const e = state.entries.find(x => x.id === id);
    if (e) { Object.assign(e, patch, { pending: true }); save(); store.sync(); }
  },
  remove(taxonId) {
    const e = store.entry(taxonId);
    if (!e) return;
    state.entries = state.entries.filter(x => x !== e);
    if (!e.pending) state.deleted.push(e.id);
    save(); store.sync();
  },

  /** Push local changes, then pull the shared notebook. Safe to call often. */
  sync() {
    if (!remote.enabled(state.flock)) return Promise.resolve();
    return syncing ||= (async () => {
      const f = state.flock;
      try {
        for (const id of [...state.deleted]) { await remote.remove(f, id); state.deleted = state.deleted.filter(x => x !== id); }
        const pending = state.entries.filter(e => e.pending);
        const stuck = new Set();   // photo didn't upload: keep on this phone and retry later
        for (const e of pending) if (e.my_photo?.startsWith('data:')) {
          try { e.my_photo = await remote.upload(f, e.my_photo); } catch { stuck.add(e.id); }
        }
        const sent = new Map(pending.map(e => [e.id, JSON.stringify(e)]));
        const ready = pending.filter(e => !stuck.has(e.id));
        if (ready.length) await remote.push(f, ready.map(({ pending, ...e }) => e));
        const rows = await remote.pull(f);
        const ids = new Set(rows.map(r => r.id)), known = new Set(state.entries.map(e => e.id));
        const fresh = state.syncedAt ? rows.filter(e => !known.has(e.id) && e.who !== state.me) : [];
        // Keep local copies that are new, waiting on a photo, or edited while syncing.
        const keep = state.entries.filter(e => e.pending && (!ids.has(e.id) || stuck.has(e.id) || sent.get(e.id) !== JSON.stringify(e)));
        const kept = new Set(keep.map(e => e.id));
        state.entries = [...keep, ...rows.filter(r => !kept.has(r.id) && !state.deleted.includes(r.id))];
        Object.assign(state, { syncedAt: new Date().toISOString(), syncError: null });
        save();
        if (fresh.length) emit('partner', fresh);
      } catch (err) {
        state.syncError = String(err.message || err); save();
      } finally { syncing = null; }
    })();
  },
};

/** Current area for "Nearby": saved spot, else ask the device. Resolves {lat,lng,name?} or null. */
export function here() {
  if (state.spot) return Promise.resolve(state.spot);
  return locate();
}
export function locate() {
  return new Promise(res => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(p => { const s = { lat: +p.coords.latitude.toFixed(3), lng: +p.coords.longitude.toFixed(3) }; store.set({ spot: s }); res(s); }, () => res(null), { timeout: 10000, maximumAge: 6e5 })
    : res(null));
}
