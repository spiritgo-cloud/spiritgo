-- ============================================================================
-- MIGRATION 010: Pemisahan Peran Admin vs Kasir & Tabel Log Aktivitas Staff
-- Jalankan di Supabase SQL Editor setelah migrasi 001..009.
-- ============================================================================

-- 1. Tambah nilai 'kasir' ke enum user_role
alter type public.user_role add value if not exists 'kasir';

-- 2. Helper RLS baru: is_staff() untuk operasional harian Admin & Kasir,
--    sedangkan public.is_admin() tetap khusus role = 'admin' (Pengaturan Database).
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid()
      and role::text in ('admin', 'kasir')
      and is_active = true
  );
$$;

-- 3. Perbarui RLS Policies Operasional agar Admin & Kasir sama-sama punya akses operasional
drop policy if exists "Users: read own or admin" on public.users;
create policy "Users: read own or admin"
  on public.users for select
  using (auth.uid() = id or public.is_staff());

drop policy if exists "Users: admin inserts" on public.users;
create policy "Users: admin inserts"
  on public.users for insert
  with check (public.is_staff());

drop policy if exists "Users: admin updates" on public.users;
create policy "Users: admin updates"
  on public.users for update
  using (public.is_staff());

drop policy if exists "Categories: admin manages" on public.categories;
create policy "Categories: admin manages"
  on public.categories for all
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "Products: admin manages" on public.products;
create policy "Products: admin manages"
  on public.products for all
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "Orders: read own or admin" on public.orders;
create policy "Orders: read own or admin"
  on public.orders for select
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists "Order items: read own or admin" on public.order_items;
create policy "Order items: read own or admin"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())
    )
  );

drop policy if exists "Settings: admin updates" on public.store_settings;
create policy "Settings: admin updates"
  on public.store_settings for update
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "Stock imports: admin manages" on public.stock_imports;
create policy "Stock imports: admin manages"
  on public.stock_imports for all
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "Product images admin upload" on storage.objects;
create policy "Product images admin upload"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_staff());

drop policy if exists "Product images admin update" on storage.objects;
create policy "Product images admin update"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_staff());

drop policy if exists "Product images admin delete" on storage.objects;
create policy "Product images admin delete"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_staff());

-- 4. Perbarui RPC Operasional agar menerima Admin & Kasir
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
  v_is_staff boolean := public.is_staff();
  v_actor_role text := 'anggota';
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if v_is_staff then
    select role::text into v_actor_role from public.users where id = v_uid;
  else
    if v_order.user_id <> v_uid then
      raise exception 'Akses ditolak.';
    end if;
    if p_new_status <> 'DIBATALKAN' or v_order.status <> 'PENDING' then
      raise exception 'Anggota hanya dapat membatalkan pesanan yang masih berstatus Menunggu Disiapkan.';
    end if;
  end if;

  if v_order.status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    raise exception 'Pesanan sudah berstatus final (%).', v_order.status;
  end if;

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
      cancelled_by = case when p_new_status = 'DIBATALKAN' then coalesce(v_actor_role, 'anggota') else cancelled_by end
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

create or replace function public.mark_orders_wa_sent(
  p_order_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_marked_count integer := 0;
begin
  if v_user_id is null or not public.is_active_member() then
    raise exception 'Akses ditolak: akun anggota tidak aktif atau belum login.';
  end if;

  if p_order_ids is null or array_length(p_order_ids, 1) is null then
    return 0;
  end if;

  update public.orders
  set wa_sent_at = coalesce(wa_sent_at, now())
  where id = any(p_order_ids)
    and status = 'PENDING'
    and wa_sent_at is null
    and (user_id = v_user_id or public.is_staff());

  get diagnostics v_marked_count = row_count;
  return v_marked_count;
end;
$$;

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
  if not public.is_staff() then
    raise exception 'Hanya Admin atau Kasir yang dapat mengimpor stok POS.';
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

-- 5. Tabel Audit Log Aktivitas Admin & Kasir (append-only, anggota tidak dicatat)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  actor_nik text not null,
  actor_name text not null,
  actor_role text not null check (actor_role in ('admin', 'kasir')),
  category text not null check (category in ('SETTINGS', 'PRODUCT', 'CATEGORY', 'MEMBER')),
  action text not null,
  target_id text not null default '',
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_created_at_idx on public.activity_logs(created_at desc);
create index if not exists activity_logs_category_idx on public.activity_logs(category);

alter table public.activity_logs enable row level security;

drop policy if exists "Activity logs: staff read" on public.activity_logs;
create policy "Activity logs: staff read"
  on public.activity_logs for select
  using (public.is_staff());

drop policy if exists "Activity logs: staff insert" on public.activity_logs;
create policy "Activity logs: staff insert"
  on public.activity_logs for insert
  with check (
    public.is_staff()
    and (actor_id is null or actor_id = auth.uid())
  );

do $$
begin
  alter publication supabase_realtime add table public.activity_logs;
exception when duplicate_object then null;
end $$;
