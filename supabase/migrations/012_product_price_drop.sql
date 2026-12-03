-- ============================================================================
-- MIGRATION 012: Pelacakan Penurunan Harga Produk ("Hemat X%")
-- Jalankan di Supabase SQL Editor setelah migrasi 001..011.
-- ============================================================================

-- 1. Tambah kolom harga_sebelumnya (nullable) pada tabel products
alter table public.products
  add column if not exists harga_sebelumnya integer
  check (harga_sebelumnya is null or harga_sebelumnya >= 0);

-- 2. Perbarui RPC upsert_pos_stock agar otomatis mencatat harga_sebelumnya:
--    - Jika harga baru < harga saat ini -> simpan harga lama ke harga_sebelumnya
--    - Jika harga baru > harga saat ini -> reset harga_sebelumnya ke null
--    - Jika harga sama -> pertahankan harga_sebelumnya (Pilihan 1)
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
      set harga_sebelumnya = case
            when v_harga < harga_satuan then harga_satuan
            when v_harga > harga_satuan then null
            else harga_sebelumnya
          end,
          nama_barang = v_nama,
          category_id = coalesce(v_cat_id, category_id),
          harga_satuan = v_harga,
          stok_tersedia = v_stok,
          is_active = true,
          updated_at = now()
      where kode_barang = v_kode;
      v_updated := v_updated + 1;
    else
      insert into public.products (kode_barang, category_id, nama_barang, harga_satuan, harga_sebelumnya, stok_tersedia, is_active)
      values (v_kode, coalesce(v_cat_id, v_default_cat_id), v_nama, v_harga, null, v_stok, true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.stock_imports (imported_by, file_name, total_rows, updated_count, inserted_count)
  values (auth.uid(), coalesce(p_file_name, 'import-pos.xlsx'), v_updated + v_inserted, v_updated, v_inserted);

  return jsonb_build_object('updated', v_updated, 'inserted', v_inserted);
end;
$$;
