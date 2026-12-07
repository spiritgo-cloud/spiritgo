-- ============================================================================
-- MIGRATION 020: Gerbang Onboarding WhatsApp Awal & Ubah Nomor WA Mandiri
-- Jalankan di: Supabase Dashboard -> SQL Editor -> New query -> Paste -> Run
-- ============================================================================

-- 1. Tambah kolom pencatat waktu perubahan WA mandiri (untuk cooldown 30 hari)
alter table public.users
  add column if not exists wa_updated_at timestamptz;

-- 2. RPC Onboarding WhatsApp saat awal login (ketika no_wa masih kosong/belum valid)
--    - Hanya boleh mengisi jika akun aktif dan belum punya no_wa valid 628...
--    - Menormalisasi ke format 628... (10-15 digit), menjaga keunikan 1 WA = 1 NIK,
--      dan tidak membakar jatah cooldown 30 hari pada pengisian perdana.
create or replace function public.complete_own_whatsapp(p_wa text)
returns public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user public.users%rowtype;
  v_normalized text := public.normalize_indo_wa_digits(p_wa);
begin
  if v_uid is null or not public.is_active_member() then
    raise exception 'Akses ditolak: sesi akun tidak aktif atau belum login.';
  end if;

  if v_normalized !~ '^628[0-9]{7,13}$' then
    raise exception 'Nomor WhatsApp harus berupa nomor seluler Indonesia yang valid (contoh: 62812... atau 0812..., 10–15 digit).';
  end if;

  select * into v_user
  from public.users
  where id = v_uid
  for update;

  if not found or not v_user.is_active then
    raise exception 'Profil akun tidak ditemukan atau sedang dinonaktifkan.';
  end if;

  if public.normalize_indo_wa_digits(v_user.no_wa) ~ '^628[0-9]{7,13}$' then
    raise exception 'Nomor WhatsApp Anda sudah terdaftar. Silakan ubah melalui menu Profil.';
  end if;

  if exists (
    select 1
    from public.users u
    where u.id <> v_uid
      and u.is_active = true
      and public.normalize_indo_wa_digits(u.no_wa) = v_normalized
  ) then
    raise exception 'Nomor WhatsApp % sudah digunakan oleh akun anggota aktif lain.', v_normalized;
  end if;

  update public.users
  set no_wa = v_normalized
  where id = v_uid
  returning * into v_user;

  return v_user;
end;
$$;

-- 3. RPC Ubah Nomor WhatsApp Mandiri dari Menu Profil
--    Batasan server-side:
--      - Wajib aktif & format baku 628... (10-15 digit)
--      - Tidak boleh sama dengan nomor WA aktif saat ini
--      - Ditolak sementara jika masih memiliki pesanan PENDING atau SIAP_DIAMBIL
--      - Cooldown 30 hari antar perubahan mandiri (Admin/Kasir tetap bisa edit darurat)
--      - Unik per akun (1 nomor WA = 1 NIK)
--      - Trigger reset_users_wa_jid_on_no_wa_change otomatis mengosongkan wa_jid
create or replace function public.update_own_whatsapp(p_new_wa text)
returns public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user public.users%rowtype;
  v_normalized text := public.normalize_indo_wa_digits(p_new_wa);
  v_current_normalized text;
  v_active_orders integer := 0;
  v_next_allowed timestamptz;
  v_remaining_days integer;
begin
  if v_uid is null or not public.is_active_member() then
    raise exception 'Akses ditolak: sesi akun tidak aktif atau belum login.';
  end if;

  if v_normalized !~ '^628[0-9]{7,13}$' then
    raise exception 'Nomor WhatsApp Baru harus berupa nomor seluler Indonesia yang valid (contoh: 62812... atau 0812..., 10–15 digit).';
  end if;

  select * into v_user
  from public.users
  where id = v_uid
  for update;

  if not found or not v_user.is_active then
    raise exception 'Profil akun tidak ditemukan atau sedang dinonaktifkan.';
  end if;

  v_current_normalized := public.normalize_indo_wa_digits(v_user.no_wa);
  if v_normalized = v_current_normalized then
    raise exception 'Nomor WhatsApp baru tidak boleh sama dengan nomor yang sedang terdaftar.';
  end if;

  select count(*)::integer into v_active_orders
  from public.orders o
  where o.user_id = v_uid
    and o.status in ('PENDING', 'SIAP_DIAMBIL');

  if v_active_orders > 0 then
    raise exception 'Tidak dapat mengubah nomor WhatsApp saat masih ada pesanan aktif (Menunggu Disiapkan atau Siap Diambil).';
  end if;

  if v_user.wa_updated_at is not null then
    v_next_allowed := v_user.wa_updated_at + interval '30 days';
    if now() < v_next_allowed then
      v_remaining_days := greatest(
        1,
        ceil(extract(epoch from (v_next_allowed - now())) / 86400.0)::integer
      );
      raise exception 'Perubahan nomor WhatsApp dibatasi 1x setiap 30 hari. Anda dapat mengubah lagi dalam % hari (%). Hubungi Admin Koperasi bila darurat.',
        v_remaining_days,
        to_char(v_next_allowed at time zone 'Asia/Makassar', 'DD Mon YYYY');
    end if;
  end if;

  if exists (
    select 1
    from public.users u
    where u.id <> v_uid
      and u.is_active = true
      and public.normalize_indo_wa_digits(u.no_wa) = v_normalized
  ) then
    raise exception 'Nomor WhatsApp % sudah digunakan oleh akun anggota aktif lain.', v_normalized;
  end if;

  update public.users
  set no_wa = v_normalized,
      wa_updated_at = now()
  where id = v_uid
  returning * into v_user;

  return v_user;
end;
$$;

revoke all on function public.complete_own_whatsapp(text) from public, anon;
grant execute on function public.complete_own_whatsapp(text) to authenticated;

revoke all on function public.update_own_whatsapp(text) from public, anon;
grant execute on function public.update_own_whatsapp(text) to authenticated;
