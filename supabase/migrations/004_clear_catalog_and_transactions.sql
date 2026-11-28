-- ============================================================================
-- MIGRATION 004: RPC Admin untuk Mengosongkan Transaksi & Data Barang
-- Jalankan file ini di Supabase SQL Editor bila ingin menyediakan tombol
-- "Kosongkan Semua Transaksi & Data Barang" di Mode Supabase Live.
-- Catatan: Akun pengguna (users), kategori (categories), dan pengaturan toko
-- tetap dipertahankan.
-- ============================================================================

create or replace function public.admin_clear_catalog_and_transactions()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin/Kasir yang dapat mengosongkan data barang dan transaksi.';
  end if;

  delete from public.order_items;
  delete from public.orders;
  delete from public.monthly_order_counters;
  delete from public.stock_imports;
  delete from public.products;
end;
$$;
