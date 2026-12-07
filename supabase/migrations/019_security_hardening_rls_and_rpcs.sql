-- ============================================================================
-- MIGRATION 019: Security Hardening RPC Auth/Concurrency & Audit/Order RLS
-- Menutup temuan security-audit spiritgo-run-1:
--   1. update_order_status: cek v_uid is null / is_active_member() + IS DISTINCT FROM
--   2. expire_overdue_orders: tolak pemanggilan anon, izinkan pg_cron & authenticated aktif
--   3. checkout_order: advisory lock per user sebelum cek max_active_orders_per_member
--   4. activity_logs: bind actor_id/actor_nik/actor_name/actor_role dari public.users di server
--   5. stock_imports: batasi RLS langsung ke SELECT saja untuk is_staff() (mutasi via RPC)
--   6. orders & order_items SELECT RLS: wajib is_active_member() untuk anggota
--   7. REVOKE EXECUTE FROM PUBLIC, anon pada seluruh RPC sensitif
-- ============================================================================

-- 1. PERKETAT RLS ORDERS & ORDER_ITEMS (Anggota nonaktif tidak bisa baca)
drop policy if exists "Orders: read own or admin" on public.orders;
create policy "Orders: read own or admin"
  on public.orders for select
  using (
    (user_id = auth.uid() and public.is_active_member())
    or public.is_staff()
  );

drop policy if exists "Order items: read own or admin" on public.order_items;
create policy "Order items: read own or admin"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (
          (o.user_id = auth.uid() and public.is_active_member())
          or public.is_staff()
        )
    )
  );

-- 2. PERKETAT RLS STOCK_IMPORTS (Read-only bagi staff; mutasi hanya via upsert_pos_stock / admin_clear_selected_data)
drop policy if exists "Stock imports: admin manages" on public.stock_imports;
drop policy if exists "Stock imports: staff reads" on public.stock_imports;
create policy "Stock imports: staff reads"
  on public.stock_imports for select
  using (public.is_staff());

-- 3. SERVER-BINDING TRIGGER & RLS KETAT UNTUK ACTIVITY_LOGS
create or replace function public.enforce_activity_logs_actor_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user record;
begin
  if v_uid is not null then
    select id, nik, nama_lengkap, role::text as role_text, is_active
    into v_user
    from public.users
    where id = v_uid;

    if not found or not v_user.is_active or v_user.role_text not in ('admin', 'kasir') then
      raise exception 'Akses ditolak: hanya Admin atau Kasir aktif yang dapat mencatat log aktivitas.';
    end if;

    new.actor_id := v_user.id;
    new.actor_nik := v_user.nik;
    new.actor_name := v_user.nama_lengkap;
    new.actor_role := v_user.role_text;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_activity_logs_actor_identity on public.activity_logs;
create trigger enforce_activity_logs_actor_identity
before insert on public.activity_logs
for each row
execute function public.enforce_activity_logs_actor_identity();

drop policy if exists "Activity logs: staff insert" on public.activity_logs;
create policy "Activity logs: staff insert"
  on public.activity_logs for insert
  with check (
    public.is_staff()
    and actor_id = auth.uid()
  );

-- 4. HARDENING UPDATE_ORDER_STATUS (Wajib login & aktif, IS DISTINCT FROM, ORDER BY kode_barang)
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
  if v_uid is null or not public.is_active_member() then
    raise exception 'Akses ditolak: akun tidak aktif atau belum login.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if v_is_staff then
    select role::text into v_actor_role from public.users where id = v_uid;
  else
    if v_order.user_id is distinct from v_uid then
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
      select kode_barang, qty
      from public.order_items
      where order_id = v_order.id
      order by kode_barang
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

-- 5. HARDENING EXPIRE_OVERDUE_ORDERS (Izinkan pg_cron & authenticated aktif, tolak anon/nonaktif)
create or replace function public.expire_overdue_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_settings public.store_settings%rowtype;
  v_member record;
  v_item record;
  v_payload jsonb;
  v_member_wa text;
  v_count integer := 0;
begin
  if v_uid is null then
    if current_user in ('anon', 'authenticator') then
      raise exception 'Akses ditolak: autentikasi diperlukan.';
    end if;
  elsif not public.is_active_member() then
    raise exception 'Akses ditolak: akun tidak aktif.';
  end if;

  select * into v_settings from public.store_settings where id = 1;

  for v_order in
    select * from public.orders
    where status in ('PENDING', 'SIAP_DIAMBIL')
      and expires_at <= now()
    for update skip locked
  loop
    for v_item in
      select kode_barang, qty
      from public.order_items
      where order_id = v_order.id
      order by kode_barang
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

-- 6. HARDENING CHECKOUT_ORDER: Serialisasi per v_user_id via pg_advisory_xact_lock agar kuota bebas race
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
  v_clean_notes text;
  v_order public.orders%rowtype;
  v_payload jsonb;
  v_target_admin_wa text;
begin
  if v_user_id is null or not public.is_active_member() then
    raise exception 'Akses ditolak: akun anggota tidak aktif atau belum login.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang belanja tidak boleh kosong.';
  end if;

  if jsonb_array_length(p_items) > 200 then
    raise exception 'Jumlah variasi item per transaksi maksimal 200 item.';
  end if;

  -- Serialisasi checkout per user agar cek max_active_orders_per_member bebas race condition
  perform pg_advisory_xact_lock(hashtext('spiritgo_checkout:' || v_user_id::text));

  v_clean_notes := left(trim(coalesce(p_notes, '')), 300);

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
  values (v_order_code, v_period_ym, v_user_id, v_total, 'PENDING', v_clean_notes, v_expiry_ts)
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
      'notes', v_clean_notes,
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

-- 7. CABUT EXECUTE DARI PUBLIC & ANON PADA SELURUH RPC SENSITIF
revoke all on function public.checkout_order(jsonb, text) from public, anon;
grant execute on function public.checkout_order(jsonb, text) to authenticated;

revoke all on function public.update_order_status(uuid, public.order_status) from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status) to authenticated;

revoke all on function public.expire_overdue_orders() from public, anon;
grant execute on function public.expire_overdue_orders() to authenticated, postgres;

revoke all on function public.upsert_pos_stock(jsonb, text) from public, anon;
grant execute on function public.upsert_pos_stock(jsonb, text) to authenticated;

revoke all on function public.mark_orders_wa_sent(uuid[]) from public, anon;
grant execute on function public.mark_orders_wa_sent(uuid[]) to authenticated;

revoke all on function public.retry_wa_outbox_item(uuid) from public, anon;
grant execute on function public.retry_wa_outbox_item(uuid) to authenticated;

revoke all on function public.request_wa_bridge_logout() from public, anon;
grant execute on function public.request_wa_bridge_logout() to authenticated;

revoke all on function public.admin_clear_selected_data(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_clear_selected_data(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

revoke all on function public.admin_clear_transactions_only() from public, anon;
grant execute on function public.admin_clear_transactions_only() to authenticated;

revoke all on function public.admin_clear_catalog_and_transactions() from public, anon;
grant execute on function public.admin_clear_catalog_and_transactions() to authenticated;

revoke all on function public.bridge_claim_pending_outbox(integer) from public, anon;
grant execute on function public.bridge_claim_pending_outbox(integer) to authenticated;

revoke all on function public.bridge_complete_outbox_item(uuid, text, text, text, integer) from public, anon;
grant execute on function public.bridge_complete_outbox_item(uuid, text, text, text, integer) to authenticated;

revoke all on function public.bridge_save_member_wa_jid(uuid, text) from public, anon;
grant execute on function public.bridge_save_member_wa_jid(uuid, text) to authenticated;

revoke all on function public.bridge_sync_status(text, text, text, boolean) from public, anon;
grant execute on function public.bridge_sync_status(text, text, text, boolean) to authenticated;
