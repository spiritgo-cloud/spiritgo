# Implementation Plan: SpiritGo Webapp & Android Mockup

## Architecture Decisions
1. **Single Modular Codebase (`WEBAPP/`):** React + Vite + TypeScript + Tailwind CSS v3/v4 tokens mapped strictly to `DESIGN.md`.
2. **Dual Data Adapter:** Aplikasi mendeteksi otomatis `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`. Jika tersedia -> Live Supabase (Auth, Postgres RPC, Realtime, Storage). Jika belum diisi -> Mode Simulasi Lokal (`localStorage` + seed awal koperasi) sehingga seluruh UI Webapp, Import Excel, Notifikasi Kasir, dan Android Mockup Simulator langsung interaktif tanpa memblokir demo.
3. **Android Simulation Model:** Dibangun di rute `/android-mockup` di dalam `WEBAPP/` (terbagi menjadi Interactive Pixel/Android Device Simulator + Multi-Screen Showcase Carousel), plus dokumentasi di `ANDROID/README.md` agar folder `ANDROID/` tetap bersih untuk project native Android setelah Webapp final.

## Task List

### Phase 1: Foundation & Backend Contract
- [x] Task 1: Environment check & design system alignment (`WEBAPP/DESIGN.md`, `STITCH_PROMPTS.md`, `SPEC.md`).
- [x] Task 2: Supabase SQL Migration lengkap (`001_spiritgo_schema.sql`) + RLS + RPC atomik + `pg_cron` setup + seed kategori/produk opsional + Edge Function `admin-manage-member`.
- [x] Task 3: Scaffold Vite + React + TypeScript + Tailwind + Netlify config (`netlify.toml`, `.env.example`, `package.json`, `index.html`, tokens CSS).

### Phase 2: Core State, Data Adapter & Auth
- [x] Task 4: Domain types, helper Rupiah/WA/POS parser, dan Dual Data Adapter (`supabaseAdapter` + `localSimulationAdapter` + React Context/Store + unit tests).
- [x] Task 5: Closed-system Login screen (NIK + Password/PIN + Quick Demo Switcher saat mode simulasi + akses langsung ke Simulasi Android).

### Phase 3: Member Mobile-First Experience
- [x] Task 6: Member Shell (Header responsive desktop/mobile + 4-tab Bottom Navigation Bar) + Catalog Home (search, circular category strip, 1:1 product grid, real-time stock badge, product detail modal).
- [x] Task 7: Shopping Cart & Checkout Flow (stock validation, atomic checkout, Struk Digital `SPG-0900001` reset bulanan, WhatsApp Click-to-Chat URL builder + preview modal).
- [x] Task 8: Pesanan Saya (Aktif dengan countdown + Batalkan; Riwayat dengan Repeat Order) + Profil Akun (ubah password/PIN).

### Phase 4: Admin / Kasir Desktop Dashboard
- [x] Task 9: Admin Shell (Sidebar) + Live Orders Queue (real-time updates, Web Audio notification chime, status filters, grouped items by category, quick actions).
- [x] Task 10: Import Stok Harian (`.xlsx`/`.csv` upload dengan SheetJS, normalisasi kolom, preview diff Update vs Baru, template sample download, commit upsert).
- [x] Task 11: Master Katalog (Produk CRUD + Bulk Assign Kategori + Emergency Stock + Kategori CRUD/Reorder), Data Anggota (CRUD + Reset PIN + Toggle Active), dan Pengaturan Toko (WA Kasir, Batas Waktu, Status Supabase).

### Phase 5: Interactive Android Simulation & Verification
- [x] Task 12: Interactive Android Mockup Simulator (`/android-mockup` — Interactive Pixel Device Frame + 5-Screen Showcase Carousel + Inspector flow + sync dengan state aplikasi) & `ANDROID/README.md`.
- [x] Task 13: Run `tsc --noEmit`, unit tests (`vitest`), `npm run build`, and visual/functional browser verification.
