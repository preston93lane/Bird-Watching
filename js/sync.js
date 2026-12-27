// Shared-notebook sync over Supabase's REST API (no SDK). Rows are scoped by the
// secret notebook code sent in the x-flock header and enforced by RLS (supabase/schema.sql).
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

export const enabled = flock => !!(SUPABASE_URL && SUPABASE_KEY && flock);

function rest(flock, query, opts = {}) {
  const headers = { apikey: SUPABASE_KEY, 'x-flock': flock, 'Content-Type': 'application/json', ...opts.headers };
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SUPABASE_KEY}`; // legacy anon JWT
  return fetch(`${SUPABASE_URL}/rest/v1/birdbook_entries${query}`, { ...opts, headers }).then(r => {
    if (!r.ok) throw new Error(`sync ${r.status}`);
    return r.status === 204 || opts.method ? null : r.json();
  });
}

/** Upload a JPEG data URL to this notebook's photo folder → its public URL. */
export async function upload(flock, dataUrl) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(flock)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const path = `birdbook-photos/${hash}/${crypto.randomUUID()}.jpg`;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${path}`, {
    method: 'POST', body: await (await fetch(dataUrl)).blob(), headers: { apikey: SUPABASE_KEY, 'Content-Type': 'image/jpeg' },
  });
  if (!r.ok) throw new Error(`photo upload ${r.status}`);
  return `${SUPABASE_URL}/storage/v1/object/public/${path}`;
}

export const pull = flock => rest(flock, `?flock=eq.${encodeURIComponent(flock)}&select=*&order=at.desc`);
export const push = (flock, rows) => rest(flock, '', {
  method: 'POST', body: JSON.stringify(rows.map(r => ({ my_photo: null, ...r, flock }))),
  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
});
export const remove = (flock, id) => rest(flock, `?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
