-- ============================================================================
-- OPTIONAL SEED DATA: SpiritGo Koperasi Karyawan Spirit (17 Kategori Resmi)
-- Jalankan setelah 001_spiritgo_schema.sql untuk menyiapkan kategori resmi.
-- ============================================================================

insert into public.categories (nama_kategori, icon_name, accent_color, urutan) values
  ('Sembako & Bumbu', 'Wheat', '#ff5406', 1),
  ('Susu, Kopi & Sirup', 'Coffee', '#78350f', 2),
  ('Mie Instan & Bihun', 'Utensils', '#ea580c', 3),
  ('Kebersihan & Cuci Rumah Tangga', 'Sparkles', '#00a9dd', 4),
  ('Perawatan Tubuh & Rambut', 'Droplets', '#0d9488', 5),
  ('Perawatan Wajah & Kosmetik', 'Smile', '#db2777', 6),
  ('Alat Tulis & Kemasan (ATK)', 'PenTool', '#5856de', 7),
  ('Mainan & Hobby', 'Gamepad2', '#7c3aed', 8),
  ('Makanan & Minuman Ringan', 'Cookie', '#00b33f', 9),
  ('Makanan Kaleng', 'Package', '#b45309', 10),
  ('Minuman Kemasan & Seduh', 'CupSoda', '#059669', 11),
  ('Obat-Obatan & Kesehatan', 'HeartPulse', '#e11d48', 12),
  ('Perlengkapan Bayi & Anak', 'Baby', '#ec4899', 13),
  ('Rokok & Korek Api', 'Flame', '#945300', 14),
  ('Saus & Kecap', 'Utensils', '#c2410c', 15),
  ('Tisu & Keperluan Rumah Tangga', 'Home', '#0284c7', 16),
  ('Lainnya', 'Layers', '#6b7280', 17)
on conflict (nama_kategori) do update
set icon_name = excluded.icon_name,
    accent_color = excluded.accent_color,
    urutan = excluded.urutan;
