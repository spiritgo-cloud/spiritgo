-- ============================================================================
-- MIGRATION 017: Pengaturan Toko Komprehensif (Poin #1 - #11 + Governance)
-- - Menambah constraint paritas nama toko & jeda operasional minimal 1 jam
-- - Menambah 18 kolom konfigurasi operasional, kuota, katalog, POS, & WA Bridge
-- - Trigger guard_store_settings_update() mengunci store_name, admin_wa_number,
--   dan webapp_origin_url agar hanya role admin yang dapat mengubahnya
-- - Memperbarui wa_outbox event_type serta RPC checkout_order, update_order_status,
--   dan expire_overdue_orders
-- ============================================================================

-- 1. NORMALISASI & CONSTRAINT PARITAS EXISTING
update public.store_settings
set store_name = 'Koperasi Karyawan Spirit'
where length(trim(coalesce(store_name, ''))) = 0;

update public.store_settings
set closing_time = case
  when opening_time <= time '22:59:00' then opening_time + interval '1 hour'
  else time '23:59:00'
end
where closing_time < opening_time + interval '1 hour';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_store_name_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_store_name_check
      check (length(trim(store_name)) >= 2);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_operational_gap_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_operational_gap_check
      check (closing_time >= opening_time + interval '1 hour');
  end if;
end $$;

-- 2. KOLOM BARU (#1 - #10) DENGAN DEFAULT AMAN (BACKWARD-COMPATIBLE)
alter table public.store_settings
  add column if not exists operating_days integer[] not null default '{1,2,3,4,5,6,0}'::integer[],
  add column if not exists holiday_message text not null default '',
  add column if not exists preorder_closed_message text not null default '',
  add column if not exists store_announcement text not null default '',
  add column if not exists max_active_orders_per_member integer not null default 0,
  add column if not exists min_order_amount integer not null default 0,
  add column if not exists low_stock_threshold integer not null default 5,
  add column if not exists pos_default_cost_margin_percent integer not null default 0,
  add column if not exists pos_preserve_existing_price boolean not null default true,
  add column if not exists pos_price_rounding_step integer not null default 0,
  add column if not exists min_promo_discount_percent integer not null default 1,
  add column if not exists stock_display_mode text not null default 'exact',
  add column if not exists wa_inbound_autoreply_enabled boolean not null default true,
  add column if not exists wa_inbound_cooldown_hours integer not null default 6,
  add column if not exists pickup_location_note text not null default 'Loket Koperasi',
  add column if not exists webapp_origin_url text not null default 'https://spiritgo.my.id',
  add column if not exists wa_auto_cancelled_member boolean not null default false,
  add column if not exists wa_auto_expired_member boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_operating_days_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_operating_days_check
      check (
        coalesce(array_length(operating_days, 1), 0) >= 1
        and operating_days <@ array[0,1,2,3,4,5,6]::integer[]
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_max_active_orders_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_max_active_orders_check
      check (max_active_orders_per_member >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_min_order_amount_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_min_order_amount_check
      check (min_order_amount >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_low_stock_threshold_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_low_stock_threshold_check
      check (low_stock_threshold between 1 and 100);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_pos_margin_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_pos_margin_check
      check (pos_default_cost_margin_percent between 0 and 500);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_pos_rounding_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_pos_rounding_check
      check (pos_price_rounding_step in (0, 100, 500, 1000));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_min_promo_pct_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_min_promo_pct_check
      check (min_promo_discount_percent between 1 and 90);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_stock_display_mode_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_stock_display_mode_check
      check (stock_display_mode in ('exact', 'safe_status'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_wa_cooldown_hours_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_wa_cooldown_hours_check
      check (wa_inbound_cooldown_hours in (1, 3, 6, 12, 24));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'store_settings_webapp_origin_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_webapp_origin_check
      check (length(trim(webapp_origin_url)) > 0);
  end if;
end $$;

-- 3. GOVERNANCE TRIGGER (#11: KOLOM IDENTITAS/KONTAK KHUSUS ADMIN)
create or replace function public.guard_store_settings_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.store_name is distinct from old.store_name
      or new.admin_wa_number is distinct from old.admin_wa_number
      or new.webapp_origin_url is distinct from old.webapp_origin_url then
      raise exception 'Hanya Admin yang dapat mengubah nama toko, nomor WA kasir, atau domain aplikasi.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_store_settings_update on public.store_settings;
create trigger trg_guard_store_settings_update
  before update on public.store_settings
  for each row
  execute function public.guard_store_settings_update();

-- 4. EKSPANSI EVENT TYPE WA_OUTBOX (#10: CANCELLED & EXPIRED)
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.wa_outbox'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%event_type%'
  loop
    execute format('alter table public.wa_outbox drop constraint %I', v_con.conname);
  end loop;

  alter table public.wa_outbox
    add constraint wa_outbox_event_type_check
    check (
      event_type in (
        'CHECKOUT_NOTIFY_ADMIN',
        'READY_NOTIFY_MEMBER',
        'CANCELLED_NOTIFY_MEMBER',
        'EXPIRED_NOTIFY_MEMBER'
      )
    );
end $$;

-- 5. UPDATE RPC: CHECKOUT_ORDER (HARI BUKA, PESAN TUTUP, KUOTA ORDER, MINIMAL BELANJA, LOKET)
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
  v_member record;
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
  v_dow integer;
  v_open_ts timestamptz;
  v_close_ts timestamptz;
  v_earliest_ts timestamptz;
  v_latest_ts timestamptz;
  v_expiry_base_ts timestamptz;
  v_expiry_ts timestamptz;
  v_active_count integer := 0;
  v_order public.orders%rowtype;
  v_payload jsonb;
  v_target_admin_wa text;
begin
  if v_user_id is null or not public.is_active_member() then
    raise exception 'Akses ditolak: akun anggota tidak aktif atau belum login.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang belanja tidak boleh kosong.';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not v_settings.is_preorder_open then
    raise exception '%', coalesce(
      nullif(trim(v_settings.preorder_closed_message), ''),
      'Mohon maaf, layanan pre-order koperasi sedang ditutup sementara oleh kasir. Silakan coba beberapa saat lagi ya.'
    );
  end if;

  v_now_wita := now() at time zone 'Asia/Makassar';
  v_dow := extract(dow from v_now_wita)::integer;
  if not (v_dow = any(coalesce(v_settings.operating_days, array[0,1,2,3,4,5,6]))) then
    raise exception '%', coalesce(
      nullif(trim(v_settings.holiday_message), ''),
      'Mohon maaf, koperasi sedang libur operasional hari ini. Silakan checkout kembali pada hari buka berikutnya ya!'
    );
  end if;

  v_open_ts := ((v_now_wita::date + coalesce(v_settings.opening_time, time '08:00:00')) at time zone 'Asia/Makassar');
  v_close_ts := ((v_now_wita::date + v_settings.closing_time) at time zone 'Asia/Makassar');
  v_earliest_ts := ((v_now_wita::date + coalesce(
    v_settings.checkout_start_time,
    case
      when coalesce(v_settings.opening_time, time '08:00:00') >= time '01:00:00'
        then coalesce(v_settings.opening_time, time '08:00:00') - interval '1 hour'
      else time '00:00:00'
    end
  )) at time zone 'Asia/Makassar');
  v_latest_ts := ((v_now_wita::date + coalesce(
    v_settings.checkout_end_time,
    v_settings.closing_time - interval '30 minutes'
  )) at time zone 'Asia/Makassar');

  if now() < v_earliest_ts then
    raise exception 'Mohon maaf, checkout belum dibuka. Jadwal checkout aktif pukul %–% WITA. Yuk simpan dulu di keranjang dan coba lagi mulai pukul % WITA ya!',
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_latest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI');
  end if;

  if now() > v_latest_ts then
    raise exception 'Mohon maaf, batas waktu checkout hari ini sudah berakhir pukul % WITA (jadwal checkout %–% WITA). Silakan checkout kembali pada jadwal berikutnya mulai pukul % WITA ya!',
      to_char(v_latest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_latest_ts at time zone 'Asia/Makassar', 'HH24:MI'),
      to_char(v_earliest_ts at time zone 'Asia/Makassar', 'HH24:MI');
  end if;

  if coalesce(v_settings.max_active_orders_per_member, 0) > 0 then
    select count(*)::integer
    into v_active_count
    from public.orders
    where user_id = v_user_id
      and status in ('PENDING', 'SIAP_DIAMBIL');

    if v_active_count >= v_settings.max_active_orders_per_member then
      raise exception 'Anda sudah memiliki % pesanan aktif (batas maksimal % pesanan sekaligus). Silakan ambil atau selesaikan pesanan aktif terlebih dahulu.',
        v_active_count,
        v_settings.max_active_orders_per_member;
    end if;
  end if;

  v_expiry_base_ts := case
    when v_open_ts > now() then v_open_ts
    else now()
  end;
  v_expiry_ts := v_expiry_base_ts + make_interval(mins => v_settings.pickup_expiry_minutes);
  if v_close_ts > v_expiry_base_ts and v_close_ts < v_expiry_ts then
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

  if coalesce(v_settings.min_order_amount, 0) > 0 and v_total < v_settings.min_order_amount then
    raise exception 'Minimal total belanja checkout adalah Rp %. Silakan tambah item lagi ya.',
      v_settings.min_order_amount;
  end if;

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

  if coalesce(v_settings.wa_auto_checkout_kasir, true) then
    select nama_lengkap, nik, no_wa into v_member
    from public.users
    where id = v_user_id;

    select jsonb_build_object(
      'order_code', v_order.order_code,
      'store_name', v_settings.store_name,
      'pickup_location', coalesce(nullif(trim(v_settings.pickup_location_note), ''), 'Loket Koperasi'),
      'member_name', coalesce(v_member.nama_lengkap, 'Anggota'),
      'member_nik', coalesce(v_member.nik, '-'),
      'total_harga', v_order.total_harga,
      'notes', coalesce(v_order.notes, ''),
      'expires_at', v_order.expires_at,
      'item_count', coalesce((select sum(oi.qty)::integer from public.order_items oi where oi.order_id = v_order.id), 0),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'nama', oi.nama_barang_snapshot,
          'kategori', oi.kategori_snapshot,
          'qty', oi.qty,
          'harga', oi.harga_saat_pesan
        ) order by oi.id)
        from public.order_items oi
        where oi.order_id = v_order.id
      ), '[]'::jsonb)
    ) into v_payload;

    v_target_admin_wa := trim(coalesce(v_settings.admin_wa_number, ''));
    if length(v_target_admin_wa) > 0 then
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status
      )
      values (
        v_order.id, 'CHECKOUT_NOTIFY_ADMIN', null, v_target_admin_wa, v_payload, 'PENDING'
      )
      on conflict (order_id, event_type) do nothing;
    else
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status, attempts, last_error
      )
      values (
        v_order.id, 'CHECKOUT_NOTIFY_ADMIN', null, '', v_payload, 'FAILED', 3, 'Nomor WA kasir belum diatur di Pengaturan Toko.'
      )
      on conflict (order_id, event_type) do nothing;
    end if;
  end if;

  return v_order;
end;
$$;

-- 6. UPDATE RPC: UPDATE_ORDER_STATUS (+ NOTIF OPSIONAL CANCELLED_NOTIFY_MEMBER)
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
  v_settings public.store_settings%rowtype;
  v_member record;
  v_item record;
  v_payload jsonb;
  v_member_wa text;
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

  -- Skip antrean pra-final (checkout / siap diambil) bila order sudah final
  if p_new_status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    update public.wa_outbox
    set status = 'SKIPPED',
        last_error = 'Pesanan sudah berstatus final (' || p_new_status::text || ').',
        updated_at = now()
    where order_id = v_order.id
      and event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER')
      and status in ('PENDING', 'FAILED');
  end if;

  select * into v_settings from public.store_settings where id = 1;

  if p_new_status = 'SIAP_DIAMBIL' and coalesce(v_settings.wa_auto_ready_member, true) then
    select nama_lengkap, nik, no_wa into v_member
    from public.users
    where id = v_order.user_id;

    select jsonb_build_object(
      'order_code', v_order.order_code,
      'store_name', v_settings.store_name,
      'pickup_location', coalesce(nullif(trim(v_settings.pickup_location_note), ''), 'Loket Koperasi'),
      'member_name', coalesce(v_member.nama_lengkap, 'Anggota'),
      'member_nik', coalesce(v_member.nik, '-'),
      'total_harga', v_order.total_harga,
      'expires_at', v_order.expires_at,
      'item_count', coalesce((select sum(oi.qty)::integer from public.order_items oi where oi.order_id = v_order.id), 0)
    ) into v_payload;

    v_member_wa := trim(coalesce(v_member.no_wa, ''));
    if length(v_member_wa) > 0 then
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status
      )
      values (
        v_order.id, 'READY_NOTIFY_MEMBER', v_order.user_id, v_member_wa, v_payload, 'PENDING'
      )
      on conflict (order_id, event_type) do nothing;
    else
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status, attempts, last_error
      )
      values (
        v_order.id, 'READY_NOTIFY_MEMBER', v_order.user_id, '', v_payload, 'FAILED', 3, 'Nomor WA anggota belum diisi di Data Anggota.'
      )
      on conflict (order_id, event_type) do nothing;
    end if;
  end if;

  if p_new_status = 'DIBATALKAN' and v_is_staff and coalesce(v_settings.wa_auto_cancelled_member, false) then
    select nama_lengkap, nik, no_wa into v_member
    from public.users
    where id = v_order.user_id;

    select jsonb_build_object(
      'order_code', v_order.order_code,
      'store_name', v_settings.store_name,
      'pickup_location', coalesce(nullif(trim(v_settings.pickup_location_note), ''), 'Loket Koperasi'),
      'member_name', coalesce(v_member.nama_lengkap, 'Anggota'),
      'member_nik', coalesce(v_member.nik, '-'),
      'total_harga', v_order.total_harga,
      'cancelled_by', coalesce(v_actor_role, 'kasir'),
      'item_count', coalesce((select sum(oi.qty)::integer from public.order_items oi where oi.order_id = v_order.id), 0)
    ) into v_payload;

    v_member_wa := trim(coalesce(v_member.no_wa, ''));
    if length(v_member_wa) > 0 then
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status
      )
      values (
        v_order.id, 'CANCELLED_NOTIFY_MEMBER', v_order.user_id, v_member_wa, v_payload, 'PENDING'
      )
      on conflict (order_id, event_type) do nothing;
    else
      insert into public.wa_outbox (
        order_id, event_type, target_user_id, target_phone, payload, status, attempts, last_error
      )
      values (
        v_order.id, 'CANCELLED_NOTIFY_MEMBER', v_order.user_id, '', v_payload, 'FAILED', 3, 'Nomor WA anggota belum diisi di Data Anggota.'
      )
      on conflict (order_id, event_type) do nothing;
    end if;
  end if;

  return v_order;
end;
$$;

-- 7. UPDATE RPC: EXPIRE_OVERDUE_ORDERS (+ NOTIF OPSIONAL EXPIRED_NOTIFY_MEMBER)
create or replace function public.expire_overdue_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_settings public.store_settings%rowtype;
  v_member record;
  v_item record;
  v_payload jsonb;
  v_member_wa text;
  v_count integer := 0;
begin
  select * into v_settings from public.store_settings where id = 1;

  for v_order in
    select * from public.orders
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

    update public.wa_outbox
    set status = 'SKIPPED',
        last_error = 'Pesanan otomatis kadaluarsa.',
        updated_at = now()
    where order_id = v_order.id
      and event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER')
      and status in ('PENDING', 'FAILED');

    if coalesce(v_settings.wa_auto_expired_member, false) then
      select nama_lengkap, nik, no_wa into v_member
      from public.users
      where id = v_order.user_id;

      select jsonb_build_object(
        'order_code', v_order.order_code,
        'store_name', v_settings.store_name,
        'pickup_location', coalesce(nullif(trim(v_settings.pickup_location_note), ''), 'Loket Koperasi'),
        'member_name', coalesce(v_member.nama_lengkap, 'Anggota'),
        'member_nik', coalesce(v_member.nik, '-'),
        'total_harga', v_order.total_harga,
        'expires_at', v_order.expires_at,
        'item_count', coalesce((select sum(oi.qty)::integer from public.order_items oi where oi.order_id = v_order.id), 0)
      ) into v_payload;

      v_member_wa := trim(coalesce(v_member.no_wa, ''));
      if length(v_member_wa) > 0 then
        insert into public.wa_outbox (
          order_id, event_type, target_user_id, target_phone, payload, status
        )
        values (
          v_order.id, 'EXPIRED_NOTIFY_MEMBER', v_order.user_id, v_member_wa, v_payload, 'PENDING'
        )
        on conflict (order_id, event_type) do nothing;
      else
        insert into public.wa_outbox (
          order_id, event_type, target_user_id, target_phone, payload, status, attempts, last_error
        )
        values (
          v_order.id, 'EXPIRED_NOTIFY_MEMBER', v_order.user_id, '', v_payload, 'FAILED', 3, 'Nomor WA anggota belum diisi di Data Anggota.'
        )
        on conflict (order_id, event_type) do nothing;
      end if;
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 8. UPDATE RPC: RETRY_WA_OUTBOX_ITEM & BRIDGE_CLAIM_PENDING_OUTBOX (#10 FINAL NOTIF SUPPORT)
create or replace function public.retry_wa_outbox_item(p_outbox_id uuid)
returns public.wa_outbox
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wa_outbox%rowtype;
  v_order_status public.order_status;
  v_fresh_phone text := '';
begin
  if not public.is_staff() then
    raise exception 'Akses ditolak: hanya Admin atau Kasir yang dapat mengirim ulang antrean WA.';
  end if;

  select * into v_row from public.wa_outbox where id = p_outbox_id for update;
  if not found then
    raise exception 'Data antrean WhatsApp tidak ditemukan.';
  end if;

  select status into v_order_status from public.orders where id = v_row.order_id;
  if v_row.event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER')
    and v_order_status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    raise exception 'Pesanan sudah berstatus final (%). Tidak dapat dikirim ulang.', v_order_status;
  end if;
  if v_row.event_type = 'CANCELLED_NOTIFY_MEMBER' and v_order_status <> 'DIBATALKAN' then
    raise exception 'Status pesanan tidak lagi Dibatalkan (%).', v_order_status;
  end if;
  if v_row.event_type = 'EXPIRED_NOTIFY_MEMBER' and v_order_status <> 'KADALUARSA' then
    raise exception 'Status pesanan tidak lagi Kadaluarsa (%).', v_order_status;
  end if;

  if v_row.event_type = 'CHECKOUT_NOTIFY_ADMIN' then
    select trim(coalesce(admin_wa_number, '')) into v_fresh_phone
    from public.store_settings
    where id = 1;
  else
    select trim(coalesce(no_wa, '')) into v_fresh_phone
    from public.users
    where id = v_row.target_user_id;
  end if;

  if length(coalesce(v_fresh_phone, '')) = 0 then
    raise exception 'Nomor WhatsApp tujuan masih kosong. Perbarui nomor di Pengaturan/Data Anggota terlebih dahulu.';
  end if;

  update public.wa_outbox
  set target_phone = v_fresh_phone,
      status = 'PENDING',
      attempts = 0,
      last_error = null,
      scheduled_at = now(),
      updated_at = now()
  where id = p_outbox_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.bridge_claim_pending_outbox(p_limit integer default 10)
returns table (
  id uuid,
  order_id uuid,
  event_type text,
  target_user_id uuid,
  target_phone text,
  target_wa_jid text,
  order_status public.order_status,
  payload jsonb,
  attempts integer,
  max_attempts integer,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 25));
begin
  if not public.is_wa_bridge() then
    raise exception 'Akses ditolak: akun bukan WhatsApp Bridge aktif.';
  end if;

  update public.wa_outbox q
  set status = 'PENDING',
      updated_at = now()
  where q.status = 'PROCESSING'
    and q.updated_at < now() - interval '3 minutes';

  -- Skip otomatis antrean pra-final yang pesanannya sudah berstatus final
  update public.wa_outbox q
  set status = 'SKIPPED',
      last_error = 'Pesanan sudah berstatus final (' || o.status::text || ').',
      updated_at = now()
  from public.orders o
  where q.order_id = o.id
    and q.event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER')
    and q.status in ('PENDING', 'FAILED')
    and o.status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA');

  return query
  with picked as (
    select q.id
    from public.wa_outbox q
    join public.orders o on o.id = q.order_id
    where q.status = 'PENDING'
      and q.scheduled_at <= now()
      and q.attempts < q.max_attempts
      and (
        (q.event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER') and o.status in ('PENDING', 'SIAP_DIAMBIL'))
        or (q.event_type = 'CANCELLED_NOTIFY_MEMBER' and o.status = 'DIBATALKAN')
        or (q.event_type = 'EXPIRED_NOTIFY_MEMBER' and o.status = 'KADALUARSA')
      )
    order by q.created_at asc
    limit v_limit
    for update of q skip locked
  ),
  claimed as (
    update public.wa_outbox q
    set status = 'PROCESSING',
        updated_at = now()
    from picked
    where q.id = picked.id
    returning q.*
  )
  select
    c.id,
    c.order_id,
    c.event_type,
    c.target_user_id,
    c.target_phone,
    u.wa_jid as target_wa_jid,
    o.status as order_status,
    c.payload,
    c.attempts,
    c.max_attempts,
    c.created_at
  from claimed c
  join public.orders o on o.id = c.order_id
  left join public.users u on u.id = c.target_user_id
  order by c.created_at asc;
end;
$$;
