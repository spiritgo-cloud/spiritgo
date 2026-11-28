-- ============================================================================
-- MIGRATION 007: Jam Operasional Buka/Tutup WITA (24-Jam) & Aturan Window Checkout
-- - Zona waktu resmi: Asia/Makassar (WITA / UTC+08:00)
-- - Kolom baru store_settings.opening_time (default 08:00:00)
-- - Aturan checkout: paling cepat 1 jam sebelum jam buka, paling lambat 30 menit sebelum tutup
-- ============================================================================

alter table public.store_settings
  add column if not exists opening_time time not null default '08:00:00';

alter table public.orders
  alter column order_period set default to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM');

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
  v_now_wita timestamp;
  v_open_ts timestamptz;
  v_close_ts timestamptz;
  v_earliest_ts timestamptz;
  v_latest_ts timestamptz;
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
    raise exception 'Mohon maaf, layanan pre-order koperasi sedang ditutup sementara oleh kasir. Silakan coba beberapa saat lagi ya.';
  end if;

  v_now_wita := now() at time zone 'Asia/Makassar';
  v_open_ts := ((v_now_wita::date + coalesce(v_settings.opening_time, time '08:00:00')) at time zone 'Asia/Makassar');
  v_close_ts := ((v_now_wita::date + v_settings.closing_time) at time zone 'Asia/Makassar');
  v_earliest_ts := v_open_ts - interval '1 hour';
  v_latest_ts := v_close_ts - interval '30 minutes';

  if now() < v_earliest_ts then
    raise exception 'Mohon maaf, checkout belum dibuka. Pesanan paling cepat bisa dilakukan pukul % WITA (1 jam sebelum koperasi buka % WITA). Yuk simpan dulu di keranjang dan coba lagi mulai pukul % WITA ya!',
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_open_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI');
  end if;

  if now() > v_latest_ts then
    raise exception 'Mohon maaf, batas waktu checkout hari ini sudah berakhir pukul % WITA (30 menit sebelum koperasi tutup % WITA). Silakan checkout kembali pada jadwal berikutnya mulai pukul % WITA ya!',
      to_char(v_latest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_close_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI');
  end if;

  v_expiry_ts := now() + make_interval(mins => v_settings.pickup_expiry_minutes);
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

  v_period_ym := to_char(v_now_wita, 'YYYY-MM');
  v_month_mm := to_char(v_now_wita, 'MM');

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
