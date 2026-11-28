-- ============================================================================
-- MIGRATION 006: Prioritas 6 Kategori Teratas Koperasi SpiritGo
-- Memastikan 6 kategori kebutuhan utama tampil paling atas di Web & HP.
-- ============================================================================

update public.categories
set urutan = case nama_kategori
  when 'Sembako & Bumbu' then 1
  when 'Susu, Kopi & Sirup' then 2
  when 'Mie Instan & Bihun' then 3
  when 'Kebersihan & Cuci Rumah Tangga' then 4
  when 'Perawatan Tubuh & Rambut' then 5
  when 'Perawatan Wajah & Kosmetik' then 6
  when 'Alat Tulis & Kemasan (ATK)' then 7
  when 'Mainan & Hobby' then 8
  when 'Makanan & Minuman Ringan' then 9
  when 'Makanan Kaleng' then 10
  when 'Minuman Kemasan & Seduh' then 11
  when 'Obat-Obatan & Kesehatan' then 12
  when 'Perlengkapan Bayi & Anak' then 13
  when 'Rokok & Korek Api' then 14
  when 'Saus & Kecap' then 15
  when 'Tisu & Keperluan Rumah Tangga' then 16
  when 'Lainnya' then 17
  else urutan
end
where nama_kategori in (
  'Sembako & Bumbu',
  'Susu, Kopi & Sirup',
  'Mie Instan & Bihun',
  'Kebersihan & Cuci Rumah Tangga',
  'Perawatan Tubuh & Rambut',
  'Perawatan Wajah & Kosmetik',
  'Alat Tulis & Kemasan (ATK)',
  'Mainan & Hobby',
  'Makanan & Minuman Ringan',
  'Makanan Kaleng',
  'Minuman Kemasan & Seduh',
  'Obat-Obatan & Kesehatan',
  'Perlengkapan Bayi & Anak',
  'Rokok & Korek Api',
  'Saus & Kecap',
  'Tisu & Keperluan Rumah Tangga',
  'Lainnya'
);
