-- Izin akses eksplisit untuk Data API, agar tetap bekerja walau proyek dibuat tanpa
-- "Grant API access to new tables automatically". Keamanan baris tetap diatur oleh RLS.
grant usage on schema public to authenticated, service_role;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.broker_settings to authenticated;
grant all on public.profiles, public.broker_settings to service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.touch_last_seen() to authenticated;
-- pengguna anonim (belum login) tidak boleh membaca apa pun
revoke all on public.profiles, public.broker_settings from anon;
