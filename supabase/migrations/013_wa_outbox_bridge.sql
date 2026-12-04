-- ============================================================================
-- MIGRATION 013: WhatsApp Otomatis Baileys Bridge (Transactional Outbox)
-- - Menghapus ketergantungan metode wa.me (diganti antrean wa_outbox + Bridge PC Kasir)
-- - Mengisolasi akun bot di public.wa_bridge_accounts (terpisah dari public.users)
-- - Menyinkronkan enqueue checkout_order & update_order_status beserta payload jsonb
-- - Mendukung QR Code real-time, heartbeat hemat kuota, preset kecepatan & ON DELETE CASCADE
-- ============================================================================

-- 1. ISOLATED BOT ACCOUNT REGISTRY & SECURITY HELPER
create table if not exists public.wa_bridge_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  label text not null default 'PC Kasir Utama',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.is_wa_bridge()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.wa_bridge_accounts
    where user_id = auth.uid() and is_active = true
  );
$$;

-- 2. TAMBAHAN KOLOM CONFIG DI STORE_SETTINGS & CACHE WA_JID DI USERS
alter table public.store_settings
  add column if not exists wa_auto_checkout_kasir boolean not null default true,
  add column if not exists wa_auto_ready_member boolean not null default true,
  add column if not exists wa_speed_preset text not null default 'NORMAL';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'store_settings_wa_speed_preset_check'
  ) then
    alter table public.store_settings
      add constraint store_settings_wa_speed_preset_check
      check (wa_speed_preset in ('NORMAL', 'SANTAI'));
  end if;
end $$;

alter table public.users
  add column if not exists wa_jid text;

-- 3. TABEL WA_BRIDGE_STATUS (ROW TUNGGAL id = 1)
create table if not exists public.wa_bridge_status (
  id integer primary key default 1 check (id = 1),
  connection_state text not null default 'DISCONNECTED'
    check (connection_state in ('CONNECTED', 'WAITING_QR', 'DISCONNECTED')),
  connected_phone text not null default '',
  qr_string text not null default '',
  qr_updated_at timestamptz,
  last_heartbeat_at timestamptz,
  command text not null default 'NONE'
    check (command in ('NONE', 'LOGOUT')),
  updated_at timestamptz not null default now()
);

insert into public.wa_bridge_status (id)
values (1)
on conflict (id) do nothing;

-- 4. TABEL ANTREAN TRANSACTIONAL OUTBOX: WA_OUTBOX
create table if not exists public.wa_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null
    check (event_type in ('CHECKOUT_NOTIFY_ADMIN', 'READY_NOTIFY_MEMBER')),
  target_user_id uuid references public.users(id) on delete set null,
  target_phone text not null default '',
  payload jsonb not null default '{}'::jsonb,
  message_body text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts >= 1),
  last_error text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wa_outbox_order_event_unique unique (order_id, event_type)
);

create index if not exists wa_outbox_status_sched_idx
  on public.wa_outbox(status, scheduled_at, created_at);
create index if not exists wa_outbox_order_id_idx
  on public.wa_outbox(order_id);

-- 5. ROW LEVEL SECURITY (STRICT LEAST-PRIVILEGE)
alter table public.wa_bridge_accounts enable row level security;
alter table public.wa_bridge_status enable row level security;
alter table public.wa_outbox enable row level security;

drop policy if exists "WA bridge accounts: admin manages" on public.wa_bridge_accounts;
create policy "WA bridge accounts: admin manages"
  on public.wa_bridge_accounts for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Settings: wa bridge reads" on public.store_settings;
create policy "Settings: wa bridge reads"
  on public.store_settings for select
  using (public.is_wa_bridge());

drop policy if exists "WA bridge status: staff or bridge reads" on public.wa_bridge_status;
create policy "WA bridge status: staff or bridge reads"
  on public.wa_bridge_status for select
  using (public.is_staff() or public.is_wa_bridge());

drop policy if exists "WA outbox: staff or bridge reads" on public.wa_outbox;
create policy "WA outbox: staff or bridge reads"
  on public.wa_outbox for select
  using (public.is_staff() or public.is_wa_bridge());

-- 6. PERBARUI RPC CHECKOUT & UPDATE STATUS UNTUK ENQUEUE ATOMIK WA_OUTBOX

-- 6a. Checkout atomik WITA (007) + enqueue CHECKOUT_NOTIFY_ADMIN setelah order_items masuk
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
  v_open_ts timestamptz;
  v_close_ts timestamptz;
  v_earliest_ts timestamptz;
  v_latest_ts timestamptz;
  v_expiry_ts timestamptz;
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

  -- Enqueue notifikasi WA otomatis ke kasir setelah seluruh order_items masuk
  if coalesce(v_settings.wa_auto_checkout_kasir, true) then
    select nama_lengkap, nik, no_wa into v_member
    from public.users
    where id = v_user_id;

    select jsonb_build_object(
      'order_code', v_order.order_code,
      'store_name', v_settings.store_name,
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

-- 6b. Update status order (010) + enqueue READY_NOTIFY_MEMBER & skip antrean saat final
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

  -- Jika pesanan sudah final, skip semua tugas WA yang belum berhasil untuk pesanan ini
  if p_new_status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    update public.wa_outbox
    set status = 'SKIPPED',
        last_error = 'Pesanan sudah berstatus final (' || p_new_status::text || ').',
        updated_at = now()
    where order_id = v_order.id
      and status in ('PENDING', 'FAILED');
  end if;

  -- Jika status menjadi SIAP_DIAMBIL, otomatis masukkan tugas READY_NOTIFY_MEMBER
  if p_new_status = 'SIAP_DIAMBIL' then
    select * into v_settings from public.store_settings where id = 1;
    if coalesce(v_settings.wa_auto_ready_member, true) then
      select nama_lengkap, nik, no_wa into v_member
      from public.users
      where id = v_order.user_id;

      select jsonb_build_object(
        'order_code', v_order.order_code,
        'store_name', v_settings.store_name,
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
  end if;

  return v_order;
end;
$$;

-- 6c. Auto-expire (001) sekaligus skip antrean WA yang masih PENDING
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

    update public.wa_outbox
    set status = 'SKIPPED',
        last_error = 'Pesanan otomatis kadaluarsa.',
        updated_at = now()
    where order_id = v_order.id
      and status in ('PENDING', 'FAILED');

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 7. RPC OPERASIONAL STAFF & BAILEYS BRIDGE

-- 7a. Staff (Admin/Kasir) meminta kirim ulang item WA Gagal / Antre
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
  if v_order_status in ('SELESAI', 'DIBATALKAN', 'KADALUARSA') then
    raise exception 'Pesanan sudah berstatus final (%). Tidak dapat dikirim ulang.', v_order_status;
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

-- 7b. Staff (Admin/Kasir) mengirim perintah LOGOUT / minta QR ulang ke Bridge PC Kasir
create or replace function public.request_wa_bridge_logout()
returns public.wa_bridge_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.wa_bridge_status%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Akses ditolak: hanya Admin atau Kasir yang dapat mengatur sesi WhatsApp Bridge.';
  end if;

  update public.wa_bridge_status
  set command = 'LOGOUT',
      updated_at = now()
  where id = 1
  returning * into v_status;

  return v_status;
end;
$$;

-- 7c. Bridge mengklaim antrean PENDING (skip otomatis order final, pulihkan PROCESSING macet > 3 menit)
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

  -- Pulihkan PROCESSING yang menggantung > 3 menit akibat crash / mati lampu
  update public.wa_outbox q
  set status = 'PENDING',
      updated_at = now()
  where q.status = 'PROCESSING'
    and q.updated_at < now() - interval '3 minutes';

  -- Skip otomatis antrean yang pesanannya sudah berstatus final
  update public.wa_outbox q
  set status = 'SKIPPED',
      last_error = 'Pesanan sudah berstatus final (' || o.status::text || ').',
      updated_at = now()
  from public.orders o
  where q.order_id = o.id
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
      and o.status in ('PENDING', 'SIAP_DIAMBIL')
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

-- 7d. Bridge melaporkan hasil pengiriman (SENT / FAILED / SKIPPED)
create or replace function public.bridge_complete_outbox_item(
  p_outbox_id uuid,
  p_status text,
  p_message_body text default null,
  p_error text default null,
  p_backoff_seconds integer default 60
)
returns public.wa_outbox
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wa_outbox%rowtype;
  v_next_attempts integer;
  v_is_permanent_fail boolean;
begin
  if not public.is_wa_bridge() then
    raise exception 'Akses ditolak: akun bukan WhatsApp Bridge aktif.';
  end if;

  select * into v_row from public.wa_outbox where id = p_outbox_id for update;
  if not found then
    raise exception 'Item wa_outbox tidak ditemukan.';
  end if;

  if p_status = 'SENT' then
    update public.wa_outbox
    set status = 'SENT',
        message_body = coalesce(p_message_body, message_body),
        last_error = null,
        sent_at = now(),
        updated_at = now()
    where id = p_outbox_id
    returning * into v_row;
  elsif p_status = 'SKIPPED' then
    update public.wa_outbox
    set status = 'SKIPPED',
        last_error = p_error,
        updated_at = now()
    where id = p_outbox_id
    returning * into v_row;
  elsif p_status = 'FAILED' then
    v_next_attempts := v_row.attempts + 1;
    v_is_permanent_fail := v_next_attempts >= v_row.max_attempts;

    update public.wa_outbox
    set attempts = v_next_attempts,
        status = case when v_is_permanent_fail then 'FAILED' else 'PENDING' end,
        last_error = p_error,
        scheduled_at = case
          when v_is_permanent_fail then scheduled_at
          else now() + make_interval(secs => greatest(10, coalesce(p_backoff_seconds, 60)))
        end,
        updated_at = now()
    where id = p_outbox_id
    returning * into v_row;
  else
    raise exception 'Status hasil outbox tidak valid: %', p_status;
  end if;

  return v_row;
end;
$$;

-- 7e. Bridge menyimpan cache wa_jid terverifikasi tanpa akses UPDATE langsung ke tabel users
create or replace function public.bridge_save_member_wa_jid(
  p_user_id uuid,
  p_wa_jid text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_wa_bridge() then
    raise exception 'Akses ditolak: akun bukan WhatsApp Bridge aktif.';
  end if;

  update public.users
  set wa_jid = nullif(trim(coalesce(p_wa_jid, '')), '')
  where id = p_user_id;
end;
$$;

-- 7f. Bridge menyinkronkan status koneksi, QR Code, dan heartbeat hemat kuota
create or replace function public.bridge_sync_status(
  p_connection_state text default null,
  p_connected_phone text default null,
  p_qr_string text default null,
  p_clear_command boolean default false
)
returns public.wa_bridge_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.wa_bridge_status%rowtype;
  v_next_state text;
begin
  if not public.is_wa_bridge() then
    raise exception 'Akses ditolak: akun bukan WhatsApp Bridge aktif.';
  end if;

  select * into v_status from public.wa_bridge_status where id = 1 for update;
  v_next_state := coalesce(nullif(trim(p_connection_state), ''), v_status.connection_state);

  update public.wa_bridge_status
  set connection_state = v_next_state,
      connected_phone = case
        when p_connected_phone is not null then trim(p_connected_phone)
        when v_next_state = 'DISCONNECTED' then ''
        else connected_phone
      end,
      qr_string = case
        when v_next_state = 'CONNECTED' then ''
        when p_qr_string is not null then p_qr_string
        when v_next_state = 'DISCONNECTED' then ''
        else qr_string
      end,
      qr_updated_at = case
        when v_next_state = 'WAITING_QR' and p_qr_string is not null and length(p_qr_string) > 0 then now()
        else qr_updated_at
      end,
      last_heartbeat_at = now(),
      command = case when p_clear_command then 'NONE' else command end,
      updated_at = now()
  where id = 1
  returning * into v_status;

  return v_status;
end;
$$;

-- 8. REALTIME PUBLICATION UNTUK TABEL BARU
do $$
begin
  alter publication supabase_realtime add table public.wa_outbox;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.wa_bridge_status;
exception when duplicate_object then null;
end $$;
