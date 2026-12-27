-- Birdbook shared notebook. Run once in Supabase → SQL Editor.
-- Each notebook is identified by a secret code that both phones send in the
-- `x-flock` header; row-level security only lets a phone see its own notebook.
create table if not exists public.birdbook_entries (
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
  note      text,
  my_photo  text
);
create index if not exists birdbook_entries_flock_idx on public.birdbook_entries (flock);

alter table public.birdbook_entries enable row level security;

drop policy if exists "own notebook" on public.birdbook_entries;
create policy "own notebook" on public.birdbook_entries for all to anon
  using      (flock = (select current_setting('request.headers', true)::json ->> 'x-flock'))
  with check (flock = (select current_setting('request.headers', true)::json ->> 'x-flock'));

grant select, insert, update, delete on public.birdbook_entries to anon;

-- Photo ID: notebooks allowed to use the Gemini-backed `identify` function
-- (SHA-256 of the notebook code). No policies, so only the function can read it.
-- Allow one:  insert into public.birdbook_id_allowed values (encode(sha256('your-code'::bytea), 'hex'));
create table if not exists public.birdbook_id_allowed (flock_hash text primary key);
alter table public.birdbook_id_allowed enable row level security;
revoke all on public.birdbook_id_allowed from anon, authenticated;
grant select on public.birdbook_id_allowed to service_role;

-- Our own photos of the birds. Public bucket (anyone with the exact link can view);
-- only notebooks in birdbook_id_allowed can upload, into a folder named by their hash.
alter table public.birdbook_entries add column if not exists my_photo text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('birdbook-photos', 'birdbook-photos', true, 1048576, array['image/jpeg']) on conflict (id) do nothing;
create or replace function public.birdbook_photo_ok(folder text) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.birdbook_id_allowed where flock_hash = folder) $$;
drop policy if exists "birdbook photo upload" on storage.objects;
create policy "birdbook photo upload" on storage.objects for insert to anon
  with check (bucket_id = 'birdbook-photos' and public.birdbook_photo_ok((storage.foldername(name))[1]));
