-- ============================================================================
-- MIGRATION 002: Penomoran Pesanan Bulanan (SPG-MM00001, reset tiap awal bulan)
-- Jalankan file ini jika 001_spiritgo_schema.sql sebelumnya sudah dijalankan.
-- ============================================================================

alter table public.orders
  add column if not exists order_period text not null default to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM');

update public.orders
set order_period = to_char(created_at at time zone 'Asia/Jakarta', 'YYYY-MM')
where order_period is null or order_period = '';

alter table public.orders drop constraint if exists orders_order_code_key;
alter table public.orders drop constraint if exists orders_period_code_unique;
alter table public.orders
  add constraint orders_period_code_unique unique (order_period, order_code);

create table if not exists public.monthly_order_counters (
  period_ym text primary key,
  last_seq integer not null default 0 check (last_seq >= 0)
);

alter table public.monthly_order_counters enable row level security;

drop sequence if exists public.order_code_seq;

create or replace function public.checkout_order(
  p_items jsonb,
  p_notes text default ''
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_settings public.store_settings%rowtype;
  v_item jsonb;
  v_kode text;
  v_qty integer;
  v_prod record;
  v_total integer := 0;
  v_seq integer;
  v_period_ym text;
  v_month_mm text;
  v_order_code text;
  v_now_jkt timestamp;
  v_close_ts timestamptz;
  v_expiry_ts timestamptz;
  v_order public.orders%rowtype;
begin
  if v_user_id is null or not public.is_active_member() then
    raise exception 'Akses ditolak: akun anggota tidak aktif atau belum login.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang belanja tidak boleh kosong.';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not v_settings.is_preorder_open then
    raise exception 'Maaf, pemesanan pre-order koperasi sedang ditutup sementara.';
  end if;

  v_expiry_ts := now() + make_interval(mins => v_settings.pickup_expiry_minutes);
  v_now_jkt := now() at time zone 'Asia/Jakarta';
  v_close_ts := ((v_now_jkt::date + v_settings.closing_time) at time zone 'Asia/Jakarta');
  if v_close_ts > now() and v_close_ts < v_expiry_ts then
    v_expiry_ts := v_close_ts;
  end if;

  for v_item in
    select value from jsonb_array_elements(p_items)
    order by value->>'kode_barang'
  loop
    v_kode := v_item->>'kode_barang';
    v_qty := (v_item->>'qty')::integer;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Jumlah barang untuk % tidak valid.', v_kode;
    end if;

    select p.kode_barang, p.nama_barang, p.harga_satuan, p.stok_tersedia, p.is_active, c.nama_kategori
    into v_prod
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.kode_barang = v_kode
    for update of p;

    if not found or not v_prod.is_active then
      raise exception 'Produk % tidak ditemukan atau nonaktif.', v_kode;
    end if;

    if v_prod.stok_tersedia < v_qty then
      raise exception 'Maaf, stok "%" baru saja habis/tersisa % pcs.', v_prod.nama_barang, v_prod.stok_tersedia;
    end if;

    update public.products
    set stok_tersedia = stok_tersedia - v_qty,
        updated_at = now()
    where kode_barang = v_kode;

    v_total := v_total + (v_prod.harga_satuan * v_qty);
  end loop;

  v_period_ym := to_char(v_now_jkt, 'YYYY-MM');
  v_month_mm := to_char(v_now_jkt, 'MM');

  insert into public.monthly_order_counters (period_ym, last_seq)
  values (v_period_ym, 1)
  on conflict (period_ym)
  do update set last_seq = public.monthly_order_counters.last_seq + 1
  returning last_seq into v_seq;

  v_order_code := 'SPG-' || v_month_mm || lpad(v_seq::text, 5, '0');

  insert into public.orders (order_code, order_period, user_id, total_harga, status, notes, expires_at)
  values (v_order_code, v_period_ym, v_user_id, v_total, 'PENDING', coalesce(p_notes, ''), v_expiry_ts)
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_kode := v_item->>'kode_barang';
    v_qty := (v_item->>'qty')::integer;

    select p.nama_barang, p.harga_satuan, c.nama_kategori
    into v_prod
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.kode_barang = v_kode;

    insert into public.order_items (
      order_id, kode_barang, nama_barang_snapshot, kategori_snapshot, qty, harga_saat_pesan
    )
    values (
      v_order.id, v_kode, v_prod.nama_barang, v_prod.nama_kategori, v_qty, v_prod.harga_satuan
    );
  end loop;

  return v_order;
end;
$$;
