-- ============================================================================
-- MIGRATION 015: Pemeliharaan Database Selektif (Split + Reset Nomor Antrian)
-- - Memecah fungsi pembersihan agar Admin bisa memilih target secara spesifik:
--   1. Log Antrean WhatsApp (wa_outbox)
--   2. Log Aktivitas Staff (activity_logs)
--   3. Riwayat Import Stok POS (stock_imports)
--   4. Cache Alamat WA Anggota (users.wa_jid = null)
--   5. Label Promo Hemat X% (products.harga_sebelumnya = null)
--   6. Foto Produk Storage Saja (products.image_url = '')
--   7. Transaksi Pesanan + Reset Nomor Antrian Awal (orders, order_items, monthly_order_counters)
--   8. Katalog Produk Total (products + otomatis orders, order_items, monthly_order_counters)
-- - Menjamin aturan ketergantungan FK di sisi server dan akses eksklusif Admin (is_admin()).
-- ============================================================================

create or replace function public.admin_clear_selected_data(
  p_clear_wa_outbox boolean default false,
  p_clear_activity_logs boolean default false,
  p_clear_stock_imports boolean default false,
  p_clear_wa_jid_cache boolean default false,
  p_clear_price_drops boolean default false,
  p_clear_product_photos boolean default false,
  p_clear_transactions boolean default false,
  p_clear_products boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clear_products boolean := coalesce(p_clear_products, false);
  v_clear_tx boolean := coalesce(p_clear_transactions, false) or v_clear_products;
  v_clear_wa boolean := coalesce(p_clear_wa_outbox, false) or v_clear_tx;
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin yang dapat melakukan pemeliharaan database.';
  end if;

  if not (
    v_clear_wa
    or coalesce(p_clear_activity_logs, false)
    or coalesce(p_clear_stock_imports, false)
    or coalesce(p_clear_wa_jid_cache, false)
    or coalesce(p_clear_price_drops, false)
    or coalesce(p_clear_product_photos, false)
    or v_clear_tx
    or v_clear_products
  ) then
    raise exception 'Pilih minimal satu data yang akan dibersihkan.';
  end if;

  if v_clear_wa and not v_clear_tx then
    delete from public.wa_outbox where id is not null;
  end if;

  if coalesce(p_clear_activity_logs, false) then
    delete from public.activity_logs where id is not null;
  end if;

  if coalesce(p_clear_stock_imports, false) then
    delete from public.stock_imports where id is not null;
  end if;

  if coalesce(p_clear_wa_jid_cache, false) then
    update public.users
    set wa_jid = null
    where wa_jid is not null;
  end if;

  if v_clear_tx then
    if not v_clear_products then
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
    end if;

    delete from public.order_items where id is not null;
    delete from public.orders where id is not null;
    delete from public.monthly_order_counters where period_ym is not null;
  end if;

  if v_clear_products then
    delete from public.products where kode_barang is not null;
  else
    if coalesce(p_clear_price_drops, false) then
      update public.products
      set harga_sebelumnya = null,
          updated_at = now()
      where harga_sebelumnya is not null;
    end if;

    if coalesce(p_clear_product_photos, false) then
      update public.products
      set image_url = '',
          updated_at = now()
      where length(trim(coalesce(image_url, ''))) > 0
        and image_url not like '/images/%'
        and image_url not like 'data:image/svg+xml%';
    end if;
  end if;

  return jsonb_build_object(
    'clear_wa_outbox', v_clear_wa,
    'clear_activity_logs', coalesce(p_clear_activity_logs, false),
    'clear_stock_imports', coalesce(p_clear_stock_imports, false),
    'clear_wa_jid_cache', coalesce(p_clear_wa_jid_cache, false),
    'clear_price_drops', coalesce(p_clear_price_drops, false) or v_clear_products,
    'clear_product_photos', coalesce(p_clear_product_photos, false) or v_clear_products,
    'clear_transactions', v_clear_tx,
    'clear_products', v_clear_products
  );
end;
$$;

create or replace function public.admin_clear_transactions_only()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.admin_clear_selected_data(p_clear_transactions => true);
end;
$$;

create or replace function public.admin_clear_catalog_and_transactions()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.admin_clear_selected_data(p_clear_products => true);
end;
$$;
