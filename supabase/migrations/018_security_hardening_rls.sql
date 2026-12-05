-- ============================================================================
-- MIGRATION 018: Security Hardening RLS (Users Privilege Escalation) & Checkout Bounds
-- Jalankan di Supabase SQL Editor setelah migrasi 001..017.
-- ============================================================================

-- 1. TUTUP CELAH ESCALATION: Batasi INSERT/UPDATE langsung ke public.users hanya untuk Admin
--    Semua manajemen akun oleh Kasir tetap berjalan aman lewat Edge Function admin-manage-member
--    (service_role) yang memvalidasi target role = 'anggota' di sisi server.
drop policy if exists "Users: admin inserts" on public.users;
create policy "Users: admin inserts"
  on public.users for insert
  with check (public.is_admin());

drop policy if exists "Users: admin updates" on public.users;
create policy "Users: admin updates"
  on public.users for update
  using (public.is_admin())
  with check (public.is_admin());

-- Defense-in-depth trigger: walaupun ada policy baru di masa depan, JWT non-admin tidak dapat
-- menyisipkan profil atau mengubah kolom sensitif role / is_active pada tabel public.users.
create or replace function public.guard_users_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      raise exception 'Akses ditolak: pembuatan profil akun harus melalui Edge Function atau Admin.';
    end if;

    if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
      raise exception 'Akses ditolak: hanya Admin yang dapat mengubah peran atau status aktif akun.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_users_role_escalation on public.users;
create trigger guard_users_role_escalation
before insert or update on public.users
for each row
execute function public.guard_users_role_escalation();

-- 2. HARDENING RPC CHECKOUT_ORDER:
--    - Mempertahankan seluruh aturan jam buka, hari operasional, kuota, min belanja, dan loket dari 017
--    - Menambah batas maksimal 200 item per transaksi & trim/truncate catatan maksimal 300 karakter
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
