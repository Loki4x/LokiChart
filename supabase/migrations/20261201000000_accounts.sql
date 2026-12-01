-- LokiChart: akun pengguna, peran admin, dan pengaturan broker (hanya admin).
-- Login memakai Supabase Auth (email & password). Tabel di bawah dilindungi Row Level Security.

-- ---------- Profil pengguna ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
alter table public.profiles enable row level security;

-- helper: apakah pengguna yang sedang login adalah admin aktif (security definer agar tidak memicu RLS berulang)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;

drop policy if exists "profil sendiri" on public.profiles;
create policy "profil sendiri" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "admin ubah profil" on public.profiles;
create policy "admin ubah profil" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- pengguna hanya boleh memperbarui last_seen miliknya sendiri lewat fungsi ini (bukan role/active)
create or replace function public.touch_last_seen() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_seen = now() where id = auth.uid();
$$;

-- profil dibuat otomatis saat pendaftaran
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, '')) on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- profil untuk pengguna yang sudah ada sebelum migrasi ini
insert into public.profiles (id, email) select id, coalesce(email, '') from auth.users on conflict (id) do nothing;

-- ---------- Pengaturan broker (API key) — hanya admin yang bisa membaca/mengubah ----------
create table if not exists public.broker_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
alter table public.broker_settings enable row level security;
drop policy if exists "admin saja" on public.broker_settings;
create policy "admin saja" on public.broker_settings for all using (public.is_admin()) with check (public.is_admin());

insert into public.broker_settings (key, value) values ('brokers', '{}'::jsonb) on conflict (key) do nothing;

-- Menjadikan diri Anda admin (jalankan SEKALI di SQL Editor setelah mendaftar di aplikasi, ganti emailnya):
--   update public.profiles set role = 'admin' where email = 'EMAIL_ANDA@contoh.com';
