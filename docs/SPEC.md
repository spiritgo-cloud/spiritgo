# Technical & Functional Specification: SpiritGo (`WEBAPP/`)

## 1. Objective
Mengurangi antrean fisik di Koperasi Karyawan Spirit dengan menyediakan web app pre-order & self-checkout eksklusif anggota (`WEBAPP/`) serta model simulasi interaktif versi Android (mockup) sebelum pengembangan aplikasi Android native di folder `ANDROID/`. Pencatatan keuangan resmi tetap berada di aplikasi POS Kasir eksisting.

## 2. Tech Stack & Deployment
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS
- **Backend & Database:** Supabase (`@supabase/supabase-js` v2 — Auth, PostgreSQL, Storage, Realtime, Edge Functions, `pg_cron`)
- **Excel/CSV Import:** `xlsx` (SheetJS) client-side parser dengan preview diff sebelum upsert
- **Icons:** `lucide-react`
- **Hosting:** Netlify (`netlify.toml` SPA fallback & security headers)

## 3. Capability Map & Architecture
| Module | Responsibility | Dependencies |
|---|---|---|
| `design-tokens` | Verbatim CSS custom properties & Tailwind utilities dari `DESIGN.md` | — |
| `data-layer` | Adapter ganda: Live Supabase (`db.from`, RPC, Realtime) + Mode Simulasi Lokal (fallback sebelum kredensial Supabase diisi) | `design-tokens` |
| `auth` | Login tertutup berbasis NIK + Password/PIN (mapping deterministik NIK -> email internal di Supabase Auth), guard role `anggota` vs `admin`, ubah PIN/password | `data-layer` |
| `member-catalog` | Beranda katalog ala 9Art/ViVA (pencarian, tab kategori horizontal, grid produk 1:1, detail produk, stok real-time) | `auth` |
| `member-checkout` | Keranjang belanja tanpa potong stok di cart; checkout atomik via RPC `checkout_order`, kode bulanan `SPG-MM00001` (misal `SPG-0900001`), struk digital + `https://wa.me/...` Click-to-Chat | `member-catalog` |
| `member-orders` | Tab Aktif (`PENDING`, `SIAP_DIAMBIL`) dengan countdown & batal manual; Tab Riwayat (`SELESAI`, `DIBATALKAN`, `KADALUARSA`) dengan *repeat order* | `member-checkout` |
| `admin-orders` | Live Orders realtime + notifikasi audio Web Audio API, filter status, item dikelompokkan per kategori, aksi kasir | `data-layer`, `auth` |
| `admin-pos-import` | Upload `.xlsx`/`.csv`, normalisasi kolom (`kode_barang`, `nama_barang`, `kategori`, `harga_satuan`, `stok_akhir`), pratinjau diff, upsert massal | `data-layer`, `auth` |
| `admin-catalog` | Master kategori (CRUD + urutan) & produk (CRUD, foto produk, stok darurat, bulk assign kategori) | `data-layer`, `auth` |
| `admin-members-settings` | Kelola anggota (tambah, nonaktifkan, reset password via Edge Function saat live), pengaturan WA admin & batas waktu pengambilan | `data-layer`, `auth` |
| `android-mockup` | Simulator perangkat Android interaktif (5 layar flow anggota + showcase multi-device) | `member-catalog`, `member-checkout`, `member-orders`, `auth` |

## 4. Database Schema (Supabase PostgreSQL)
1. **`users`**: `id` (UUID PK -> `auth.users`), `nik` (TEXT UNIQUE), `nama_lengkap` (TEXT), `no_wa` (TEXT), `role` (`anggota` | `admin`), `is_active` (BOOLEAN), `created_at` (TIMESTAMPTZ).
2. **`categories`**: `id` (UUID PK), `nama_kategori` (TEXT UNIQUE), `icon_name` (TEXT), `accent_color` (TEXT), `urutan` (INTEGER), `created_at` (TIMESTAMPTZ).
3. **`products`**: `kode_barang` (TEXT PK), `category_id` (UUID FK -> `categories`), `nama_barang` (TEXT), `deskripsi` (TEXT), `harga_satuan` (INTEGER >= 0), `stok_tersedia` (INTEGER >= 0), `image_url` (TEXT), `is_active` (BOOLEAN), `updated_at` (TIMESTAMPTZ).
4. **`orders`**: `id` (UUID PK), `order_code` (TEXT — format `SPG-MM00001`, misal `SPG-0900001`, reset per bulan), `order_period` (TEXT `YYYY-MM`, unique bersama `order_code`), `user_id` (UUID FK -> `users`), `total_harga` (INTEGER), `status` (`PENDING` | `SIAP_DIAMBIL` | `SELESAI` | `DIBATALKAN` | `KADALUARSA`), `notes` (TEXT), `expires_at` (TIMESTAMPTZ), `ready_at` (TIMESTAMPTZ), `completed_at` (TIMESTAMPTZ), `cancelled_by` (TEXT), `created_at` (TIMESTAMPTZ).
5. **`order_items`**: `id` (UUID PK), `order_id` (UUID FK -> `orders` ON DELETE CASCADE), `kode_barang` (TEXT FK -> `products`), `nama_barang_snapshot` (TEXT), `kategori_snapshot` (TEXT), `qty` (INTEGER > 0), `harga_saat_pesan` (INTEGER).
6. **`store_settings`**: `id` (INTEGER PK DEFAULT 1), `store_name` (TEXT), `admin_wa_number` (TEXT), `pickup_expiry_minutes` (INTEGER), `closing_time` (TIME), `is_preorder_open` (BOOLEAN), `updated_at` (TIMESTAMPTZ).
7. **`stock_imports`**: `id` (UUID PK), `imported_by` (UUID FK -> `users`), `file_name` (TEXT), `total_rows` (INTEGER), `updated_count` (INTEGER), `inserted_count` (INTEGER), `created_at` (TIMESTAMPTZ).

## 5. Security & Transactional Boundaries
- **Always:** RLS aktif di semua tabel. Hanya `anon key` di client-side; `service_role` DILARANG masuk kode frontend dan hanya boleh di Supabase Edge Function (`admin-manage-member`).
- **Atomic Stock RPCs:**
  - `checkout_order(p_items jsonb, p_notes text)`: lock baris `products` (`FOR UPDATE`), validasi `stok_tersedia >= qty`, kurangi stok, hitung `expires_at` sesuai `store_settings` (min antara `now() + pickup_expiry_minutes` dan jam tutup hari ini jika masih sebelum tutup), buat `order_code` unik, simpan `orders` + `order_items`.
  - `update_order_status(p_order_id uuid, p_new_status text)`: validasi izin (`anggota` hanya boleh cancel milik sendiri saat `PENDING`; `admin` boleh ubah `SIAP_DIAMBIL`, `SELESAI`, `DIBATALKAN`), dan otomatis kembalikan stok jika transisi menuju `DIBATALKAN`.
  - `expire_overdue_orders()`: menandai order `PENDING` / `SIAP_DIAMBIL` yang melewati `expires_at` menjadi `KADALUARSA` dan mengembalikan stok secara atomik (dipanggil `pg_cron` dan fallback saat query).
  - `upsert_pos_stock(p_rows jsonb, p_file_name text)`: khusus `admin`, mencocokkan kategori dan upsert massal `products` + mencatat log `stock_imports`.

## 6. Verification & Success Criteria
- `npm run typecheck` (`tsc --noEmit`) lulus tanpa error.
- `npm run test` (unit test state logika stok, kalkulasi POS import diff, formatting WhatsApp URL, dan helper transisi status pesanan) lulus 100%.
- `npm run build` (`vite build`) menghasilkan bundle produksi siap deploy ke Netlify tanpa warning/error fatal.
- Seluruh halaman Member, Admin Dashboard, dan Android Mockup Simulator dapat dijalankan, diverifikasi responsivitasnya, serta mengikuti token `DESIGN.md` (flat, radius 26px, tanpa box-shadow, tanpa gradient).
