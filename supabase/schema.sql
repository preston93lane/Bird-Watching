-- Birdbook shared notebook. Run once in Supabase → SQL Editor.
-- Each notebook is identified by a secret code that both phones send in the
-- `x-flock` header; row-level security only lets a phone see its own notebook.
create table if not exists public.entries (
  id        text primary key,
  flock     text not null,
  taxon_id  integer not null,
  common    text,
  sci       text,
  photo     text,
  who       text,
  at        timestamptz not null default now(),
  lat       double precision,
  lng       double precision,
  place     text,
  note      text
);
create index if not exists entries_flock_idx on public.entries (flock);

alter table public.entries enable row level security;

drop policy if exists "own notebook" on public.entries;
create policy "own notebook" on public.entries for all to anon
  using      (flock = current_setting('request.headers', true)::json ->> 'x-flock')
  with check (flock = current_setting('request.headers', true)::json ->> 'x-flock');

grant select, insert, update, delete on public.entries to anon;
