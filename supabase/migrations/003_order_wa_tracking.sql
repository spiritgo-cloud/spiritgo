-- ============================================================================
-- MIGRATION 003: Tracking Kirim WA Pesanan (Cegah Pengiriman Ganda ke Admin)
-- Jalankan file ini jika 001_spiritgo_schema.sql sebelumnya sudah dijalankan.
-- ============================================================================

alter table public.orders
  add column if not exists wa_sent_at timestamptz;

-- RPC idempoten: hanya menandai pesanan PENDING yang belum pernah dikirim WA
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
    and (user_id = v_user_id or public.is_admin());

  get diagnostics v_marked_count = row_count;
  return v_marked_count;
end;
$$;
