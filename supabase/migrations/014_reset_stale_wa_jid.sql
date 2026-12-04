-- ============================================================================
-- MIGRATION 014: Sinkronisasi & Validasi Cache users.wa_jid terhadap users.no_wa
-- - Membersihkan cache wa_jid yang tidak cocok dengan no_wa (atau format @lid)
-- - Otomatis mereset wa_jid = null ketika no_wa berubah pada tabel public.users
-- - Menjaga bridge_save_member_wa_jid hanya menyimpan JID @s.whatsapp.net yang cocok
-- ============================================================================

create or replace function public.normalize_indo_wa_digits(p_phone text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) = 0 then ''
    when regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') like '0%'
      then '62' || substr(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 2)
    when regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') like '8%'
      then '62' || regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
    else regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
  end;
$$;

-- Bersihkan seluruh cache wa_jid lama/basi/non-@s.whatsapp.net yang sudah ada
update public.users u
set wa_jid = null
where u.wa_jid is not null
  and (
    u.wa_jid !~ '^[0-9]+@s\.whatsapp\.net$'
    or public.normalize_indo_wa_digits(u.no_wa) is distinct from split_part(u.wa_jid, '@', 1)
  );

create or replace function public.trg_reset_user_wa_jid_on_no_wa_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.normalize_indo_wa_digits(new.no_wa)
     is distinct from public.normalize_indo_wa_digits(old.no_wa) then
    new.wa_jid := null;
  end if;
  return new;
end;
$$;

drop trigger if exists reset_users_wa_jid_on_no_wa_change on public.users;
create trigger reset_users_wa_jid_on_no_wa_change
before update of no_wa on public.users
for each row
execute function public.trg_reset_user_wa_jid_on_no_wa_change();

create or replace function public.bridge_save_member_wa_jid(
  p_user_id uuid,
  p_wa_jid text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_jid text := nullif(trim(coalesce(p_wa_jid, '')), '');
  v_expected_digits text;
begin
  if not public.is_wa_bridge() then
    raise exception 'Akses ditolak: akun bukan WhatsApp Bridge aktif.';
  end if;

  if v_clean_jid is null then
    update public.users set wa_jid = null where id = p_user_id;
    return;
  end if;

  select public.normalize_indo_wa_digits(no_wa)
  into v_expected_digits
  from public.users
  where id = p_user_id;

  if v_clean_jid ~ '^[0-9]+@s\.whatsapp\.net$'
     and length(coalesce(v_expected_digits, '')) > 0
     and split_part(v_clean_jid, '@', 1) = v_expected_digits then
    update public.users
    set wa_jid = v_clean_jid
    where id = p_user_id;
  else
    update public.users
    set wa_jid = null
    where id = p_user_id;
  end if;
end;
$$;
