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

export const pull = flock => rest(flock, `?flock=eq.${encodeURIComponent(flock)}&select=*&order=at.desc`);
export const push = (flock, rows) => rest(flock, '', {
  method: 'POST', body: JSON.stringify(rows.map(r => ({ ...r, flock }))),
  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
});
export const remove = (flock, id) => rest(flock, `?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
