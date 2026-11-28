# Panduan Setup Backend Supabase untuk SpiritGo

Ikuti langkah-langkah berikut saat Anda sudah siap menghubungkan `WEBAPP/` ke proyek Supabase live:

## 1. Buat Project Supabase & Ambil Kredensial
1. Buka [app.supabase.com](https://app.supabase.com) dan buat project baru.
2. Masuk ke **Settings → API** dan salin **hanya dua nilai berikut**:
   - **Project URL** (`https://xxxxxxxx.supabase.co`)
   - **anon / public key** (`eyJhbGc...`)
   > **Keamanan:** JANGAN pernah menaruh `service_role` key di file `.env` frontend (`VITE_*`). `service_role` hanya boleh berada di Supabase Edge Function.

## 2. Jalankan SQL Migration
1. Buka menu **SQL Editor → + New query**.
2. Salin seluruh isi [001_spiritgo_schema.sql](file:///d:/ANTIGRAVITY/SPIRITGO/WEBAPP/supabase/migrations/001_spiritgo_schema.sql) → klik **Run**.
3. Pastikan muncul `Success. No rows returned`.
4. *(Opsional)* Jika ingin data kategori & produk awal koperasi, jalankan [seed.sql](file:///d:/ANTIGRAVITY/SPIRITGO/WEBAPP/supabase/seed.sql).

## 3. Konfigurasi Supabase Auth (Penting untuk Login NIK)
1. Buka **Authentication → Providers → Email**.
2. **Matikan toggle "Confirm email"** lalu **Save** (karena sistem tertutup memakai mapping `nik@spiritgo.internal` dan anggota tidak melakukan verifikasi email pribadi).
3. **Buat Akun Admin Pertama:**
   - Di **Authentication → Users → Add user**: masukkan Email `90001@spiritgo.internal` dan password/PIN admin (misal `admin123`), centang *Auto Confirm User*.
   - Salin UUID user tersebut lalu jalankan di SQL Editor:
     ```sql
     insert into public.users (id, nik, nama_lengkap, no_wa, role, is_active)
     values ('<UUID_ADMIN>', '90001', 'Siti Kasir (Admin)', '6287771998277', 'admin', true);
     ```

## 4. Deploy Edge Function (Untuk Tambah/Reset Anggota oleh Admin)
```bash
supabase functions deploy admin-manage-member
```

## 5. Sambungkan ke Webapp (`WEBAPP/.env`)
Salin `.env.example` menjadi `.env` di dalam folder `WEBAPP/`:
```env
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGc...
```
Untuk deploy ke **Netlify**, masukkan dua environment variable di atas pada **Site settings → Environment variables**.
