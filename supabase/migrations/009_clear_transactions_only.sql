-- ============================================================================
-- MIGRATION 009: RPC Admin untuk Menghapus Transaksi Pesanan Saja
-- Catatan:
--   1. Mengembalikan stok barang untuk pesanan aktif (PENDING / SIAP_DIAMBIL)
--      ke tabel products agar stok tetap akurat.
--   2. Menghapus order_items dan orders.
--   3. Tetap mempertahankan products, categories, stock_imports, users,
--      store_settings, serta monthly_order_counters (nomor urut order berlanjut).
-- ============================================================================

create or replace function public.admin_clear_transactions_only()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin/Kasir yang dapat menghapus transaksi pesanan.';
  end if;

  update public.products p
  set stok_tersedia = p.stok_tersedia + agg.qty_sum,
      updated_at = now()
  from (
    select oi.kode_barang, sum(oi.qty)::integer as qty_sum
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.status in ('PENDING', 'SIAP_DIAMBIL')
    group by oi.kode_barang
  ) agg
  where p.kode_barang = agg.kode_barang;

  delete from public.order_items;
  delete from public.orders;
end;
$$;
