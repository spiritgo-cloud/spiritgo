-- ============================================================================
-- MIGRATION 011: Batasi Visibilitas Tabel Users Untuk Peran Kasir
-- Aturan:
--   1. Admin dapat melihat seluruh akun (Admin, Kasir, Anggota).
--   2. Kasir hanya dapat melihat akun miliknya sendiri dan akun Anggota
--      (tidak dapat melihat akun Admin maupun akun Kasir lainnya).
--   3. Anggota hanya dapat melihat akun miliknya sendiri.
-- ============================================================================

drop policy if exists "Users: read own or admin" on public.users;
create policy "Users: read own or admin"
  on public.users for select
  using (
    auth.uid() = id
    or public.is_admin()
    or (public.is_staff() and role::text = 'anggota')
  );
