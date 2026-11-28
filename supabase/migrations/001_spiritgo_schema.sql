-- ============================================================================
-- MIGRATION: SpiritGo — Sistem Pemesanan & Self-Checkout Koperasi Karyawan
-- Jalankan di: Supabase Dashboard -> SQL Editor -> New query -> Paste -> Run
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. ENUMS (dibuat aman dengan DO block)
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('anggota', 'admin');
  end if;
  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type public.order_status as enum (
      'PENDING',
      'SIAP_DIAMBIL',
      'SELESAI',
      'DIBATALKAN',
      'KADALUARSA'
    );
  end if;
end $$;

-- 2. TABLES
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  nik text not null unique,
  nama_lengkap text not null,
  no_wa text not null default '',
  role public.user_role not null default 'anggota',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  nama_kategori text not null unique,
  icon_name text not null default 'Package',
  accent_color text not null default '#ff5406',
  urutan integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  kode_barang text primary key,
  category_id uuid not null references public.categories(id) on delete restrict,
  nama_barang text not null,
  deskripsi text not null default '',
  harga_satuan integer not null check (harga_satuan >= 0),
  stok_tersedia integer not null default 0 check (stok_tersedia >= 0),
  image_url text not null default '',
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null,
  order_period text not null default to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM'),
  user_id uuid not null references public.users(id) on delete restrict,
  total_harga integer not null check (total_harga >= 0),
  status public.order_status not null default 'PENDING',
  notes text not null default '',
  expires_at timestamptz not null,
  ready_at timestamptz,
  wa_sent_at timestamptz,
  completed_at timestamptz,
  cancelled_by text,
  created_at timestamptz not null default now(),
  constraint orders_period_code_unique unique (order_period, order_code)
);

-- Counter nomor urut pesanan per bulan (YYYY-MM), reset otomatis ke 00001 tiap awal bulan
create table if not exists public.monthly_order_counters (
  period_ym text primary key,
  last_seq integer not null default 0 check (last_seq >= 0)
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kode_barang text not null references public.products(kode_barang) on delete restrict,
  nama_barang_snapshot text not null,
  kategori_snapshot text not null,
  qty integer not null check (qty > 0),
  harga_saat_pesan integer not null check (harga_saat_pesan >= 0)
);

create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'Koperasi Karyawan Spirit',
  admin_wa_number text not null default '6287771998277',
  pickup_expiry_minutes integer not null default 120 check (pickup_expiry_minutes > 0),
  closing_time time not null default '17:00:00',
  is_preorder_open boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_imports (
  id uuid primary key default gen_random_uuid(),
  imported_by uuid references public.users(id) on delete set null,
  file_name text not null,
  total_rows integer not null default 0,
  updated_count integer not null default 0,
  inserted_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- Default store_settings row
insert into public.store_settings (id, store_name, admin_wa_number, pickup_expiry_minutes, closing_time, is_preorder_open)
values (1, 'Koperasi Karyawan Spirit', '6287771998277', 120, '17:00:00', true)
on conflict (id) do nothing;

-- Counter bulanan SPG-MM00001 (misal SPG-0900001) diatur atomik di monthly_order_counters

-- 3. INDEXES
create index if not exists users_nik_idx on public.users(nik);
create index if not exists products_category_idx on public.products(category_id);
create index if not exists orders_user_id_idx on public.orders(user_id);
create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_expires_at_idx on public.orders(expires_at);
create index if not exists order_items_order_id_idx on public.order_items(order_id);

-- 4. SECURITY HELPERS (non-recursive RLS helpers)
create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and is_active = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role = 'admin' and is_active = true
  );
$$;

-- 5. ROW LEVEL SECURITY
alter table public.users enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.store_settings enable row level security;
alter table public.stock_imports enable row level security;
alter table public.monthly_order_counters enable row level security;

-- Policies: users
drop policy if exists "Users: read own or admin" on public.users;
create policy "Users: read own or admin"
  on public.users for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users: admin inserts" on public.users;
create policy "Users: admin inserts"
  on public.users for insert
  with check (public.is_admin());

drop policy if exists "Users: admin updates" on public.users;
create policy "Users: admin updates"
  on public.users for update
  using (public.is_admin());

-- Policies: categories
drop policy if exists "Categories: active members read" on public.categories;
create policy "Categories: active members read"
  on public.categories for select
  using (public.is_active_member());

drop policy if exists "Categories: admin manages" on public.categories;
create policy "Categories: admin manages"
  on public.categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- Policies: products
drop policy if exists "Products: active members read" on public.products;
create policy "Products: active members read"
  on public.products for select
  using (public.is_active_member());

drop policy if exists "Products: admin manages" on public.products;
create policy "Products: admin manages"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

-- Policies: orders (pembuatan/update status utama melalui RPC atomik)
drop policy if exists "Orders: read own or admin" on public.orders;
create policy "Orders: read own or admin"
  on public.orders for select
  using (user_id = auth.uid() or public.is_admin());

-- Policies: order_items
drop policy if exists "Order items: read own or admin" on public.order_items;
create policy "Order items: read own or admin"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())
    )
  );

-- Policies: store_settings
drop policy if exists "Settings: active members read" on public.store_settings;
create policy "Settings: active members read"
  on public.store_settings for select
  using (public.is_active_member());

drop policy if exists "Settings: admin updates" on public.store_settings;
create policy "Settings: admin updates"
  on public.store_settings for update
  using (public.is_admin())
  with check (public.is_admin());

-- Policies: stock_imports
drop policy if exists "Stock imports: admin manages" on public.stock_imports;
create policy "Stock imports: admin manages"
  on public.stock_imports for all
  using (public.is_admin())
  with check (public.is_admin());

-- 6. ATOMIC RPC FUNCTIONS (Anti Race Condition & Audit-Safe)

-- 6a. Checkout atomik: kunci baris produk, cek stok, kurangi stok, buat order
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

  -- Hitung batas waktu pengambilan (min antara now + expiry_minutes vs jam tutup WIB)
  v_expiry_ts := now() + make_interval(mins => v_settings.pickup_expiry_minutes);
  v_now_jkt := now() at time zone 'Asia/Jakarta';
  v_close_ts := ((v_now_jkt::date + v_settings.closing_time) at time zone 'Asia/Jakarta');
  if v_close_ts > now() and v_close_ts < v_expiry_ts then
    v_expiry_ts := v_close_ts;
  end if;

  -- Validasi & kunci seluruh baris produk terurut kode_barang (cegah deadlock)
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

-- 6b. Update status order + pengembalian stok otomatis saat dibatalkan
create or replace function public.update_order_status(
  p_order_id uuid,
  p_new_status public.order_status
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  -- Guard hak akses
  if not v_is_admin then
    if v_order.user_id <> v_uid then
      raise exception 'Akses ditolak.';
    end if;
    if p_new_status <> 'DIBATALKAN' or v_order.status <> 'PENDING' then
      raise exception 'Anggota hanya dapat membatalkan pesanan yang masih berstatus Menunggu Disiapkan.';
    end if;
  end if;

  -- Cegah mutasi status terminal
  if v_order.status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    raise exception 'Pesanan sudah berstatus final (%).', v_order.status;
  end if;

  -- Jika dibatalkan / kadaluarsa, kembalikan stok
  if p_new_status in ('DIBATALKAN', 'KADALUARSA') then
    for v_item in
      select kode_barang, qty from public.order_items where order_id = v_order.id
    loop
      update public.products
      set stok_tersedia = stok_tersedia + v_item.qty,
          updated_at = now()
      where kode_barang = v_item.kode_barang;
    end loop;
  end if;

  update public.orders
  set status = p_new_status,
      ready_at = case when p_new_status = 'SIAP_DIAMBIL' then coalesce(ready_at, now()) else ready_at end,
      completed_at = case when p_new_status = 'SELESAI' then now() else completed_at end,
      cancelled_by = case when p_new_status = 'DIBATALKAN' then (case when v_is_admin then 'admin' else 'anggota' end) else cancelled_by end
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

-- 6c. Auto-expire pesanan kadaluarsa + kembalikan stok (bisa dipanggil pg_cron maupun fallback client)
create or replace function public.expire_overdue_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_count integer := 0;
begin
  for v_order in
    select id from public.orders
    where status in ('PENDING', 'SIAP_DIAMBIL')
      and expires_at <= now()
    for update skip locked
  loop
    for v_item in
      select kode_barang, qty from public.order_items where order_id = v_order.id
    loop
      update public.products
      set stok_tersedia = stok_tersedia + v_item.qty,
          updated_at = now()
      where kode_barang = v_item.kode_barang;
    end loop;

    update public.orders
    set status = 'KADALUARSA'
    where id = v_order.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 6d. Import stok harian dari POS Kasir (khusus Admin)
create or replace function public.upsert_pos_stock(
  p_rows jsonb,
  p_file_name text default 'import-pos.xlsx'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_kode text;
  v_nama text;
  v_kat_nama text;
  v_harga integer;
  v_stok integer;
  v_cat_id uuid;
  v_default_cat_id uuid;
  v_updated integer := 0;
  v_inserted integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin/Kasir yang dapat mengimpor stok POS.';
  end if;

  insert into public.categories (nama_kategori, icon_name, accent_color, urutan)
  values ('Lainnya', 'Layers', '#bd4be5', 99)
  on conflict (nama_kategori) do update set nama_kategori = excluded.nama_kategori
  returning id into v_default_cat_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_kode := trim(v_row->>'kode_barang');
    v_nama := trim(v_row->>'nama_barang');
    v_kat_nama := nullif(trim(coalesce(v_row->>'kategori', '')), '');
    v_harga := greatest(0, coalesce((v_row->>'harga_satuan')::integer, 0));
    v_stok := greatest(0, coalesce((v_row->>'stok_akhir')::integer, 0));

    if v_kode is null or v_kode = '' or v_nama is null or v_nama = '' then
      continue;
    end if;

    v_cat_id := null;
    if v_kat_nama is not null then
      select id into v_cat_id from public.categories
      where lower(nama_kategori) = lower(v_kat_nama)
      limit 1;

      if v_cat_id is null then
        insert into public.categories (nama_kategori, icon_name, accent_color, urutan)
        values (v_kat_nama, 'Package', '#00a9dd', 50)
        returning id into v_cat_id;
      end if;
    end if;

    if exists (select 1 from public.products where kode_barang = v_kode) then
      update public.products
      set nama_barang = v_nama,
          category_id = coalesce(v_cat_id, category_id),
          harga_satuan = v_harga,
          stok_tersedia = v_stok,
          is_active = true,
          updated_at = now()
      where kode_barang = v_kode;
      v_updated := v_updated + 1;
    else
      insert into public.products (kode_barang, category_id, nama_barang, harga_satuan, stok_tersedia, is_active)
      values (v_kode, coalesce(v_cat_id, v_default_cat_id), v_nama, v_harga, v_stok, true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.stock_imports (imported_by, file_name, total_rows, updated_count, inserted_count)
  values (auth.uid(), coalesce(p_file_name, 'import-pos.xlsx'), v_updated + v_inserted, v_updated, v_inserted);

  return jsonb_build_object('updated', v_updated, 'inserted', v_inserted);
end;
$$;

-- 7. STORAGE BUCKET UNTUK FOTO PRODUK
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "Product images public read" on storage.objects;
create policy "Product images public read"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Product images admin upload" on storage.objects;
create policy "Product images admin upload"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Product images admin update" on storage.objects;
create policy "Product images admin update"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Product images admin delete" on storage.objects;
create policy "Product images admin delete"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());

-- 8. REALTIME PUBLICATION
do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.categories;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.store_settings;
exception when duplicate_object then null;
end $$;

-- 9. OPSIONAL: PG_CRON AUTO-EXPIRE SETIAP 5 MENIT
-- Aktifkan ekstensi pg_cron di Dashboard -> Database -> Extensions terlebih dahulu bila belum aktif.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'spiritgo-auto-expire-orders',
      '*/5 * * * *',
      $cron$select public.expire_overdue_orders();$cron$
    );
  end if;
exception when others then
  null;
end $$;
