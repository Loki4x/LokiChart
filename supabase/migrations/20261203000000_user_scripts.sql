-- Skrip Pine pribadi tiap pengguna (indikator buatan sendiri), tersinkron antar perangkat.
create table if not exists public.user_scripts (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default 'Skrip Tanpa Judul',
  code text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.user_scripts enable row level security;
drop policy if exists "skrip sendiri" on public.user_scripts;
create policy "skrip sendiri" on public.user_scripts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.user_scripts to authenticated;
