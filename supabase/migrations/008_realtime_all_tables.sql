-- ============================================================================
-- MIGRATION 008: Aktifkan Realtime untuk tabel users & stock_imports
-- Agar perubahan anggota dan riwayat import POS langsung tersinkron live.
-- ============================================================================

do $$
begin
  alter publication supabase_realtime add table public.users;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.stock_imports;
exception when duplicate_object then null;
end $$;
