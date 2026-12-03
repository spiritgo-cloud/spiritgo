---
name: SpiritGo — Koperasi Karyawan Spirit
description: Sistem Pemesanan & Self-Checkout Koperasi Karyawan Spirit. Menggabungkan layout e-commerce mobile (9Art Store) dan desktop retail (ViVA) di atas sistem token flat, cerah, dan ramah dari DESIGN.md referensi.
version: 1.0.0
source: aligned-visual-audit
mode: light
default-mode: light
style-direction: Flat Sunlit E-Commerce + Mobile-First Catalog & Admin Dashboard
mood: Friendly, fast, trustworthy
comparable-to: Foodnoms (tokens/radius/flatness), 9Art Store (mobile flow), ViVA (desktop grid)
screen-type: Multi-role Webapp (Member Mobile-First + Admin Desktop Dashboard + Android Mockup Simulator)
target-platform: React + Vite + Tailwind CSS + Supabase (Netlify Ready)

colors:
  primary: '#ff5406' # Ember Orange — brand mark, active nav, primary highlights, accent headings
  primary-hover: '#ff3400' # Signal Red-Orange — active/hover emphasis on warm action controls
  primary-subtle: '#fff1eb' # 8% warm tint of Ember Orange for subtle active pill surfaces
  secondary: '#00b33f' # Verdant Green — available stock, positive outcomes, two-tone headline win word
  secondary-subtle: '#eaf9ef' # Soft tint of Verdant Green for status pills
  dark-cta: '#2f2f2f' # Graphite — primary neutral dark buttons (Checkout / Add to Cart / App badges)
  dark-cta-hover: '#000000' # Charcoal — hover for dark Graphite buttons

  background: '#ffffff' # Paper White — dominant page background
  surface: '#f5f5f5' # Fog — alternate canvas for cards, inputs, image frames, soft containers
  surface-2: '#ffffff' # Pure white elevated cards on Fog or bordered panels on white
  surface-hover: '#ececec' # Hover state on Fog containers

  text-primary: '#2f2f2f' # Graphite — dominant headings and body copy (13.2:1 contrast vs #ffffff — WCAG AAA)
  text-secondary: '#595959' # Muted graphite — secondary descriptions, subtitles (7.0:1 contrast vs #ffffff — WCAG AAA)
  text-muted: '#737373' # Placeholders & micro metadata (4.74:1 contrast vs #ffffff — WCAG AA)
  text-on-dark: '#ffffff' # White text on Graphite or Ember Orange surfaces

  border: '#e8e8e8' # Subtle hairline divider replacing drop shadows
  border-strong: '#d4d4d4' # Form input borders and active card frames

  success: '#00b33f' # Verdant Green — Stok Aman, Siap Diambil, Selesai
  warning: '#945300' # Amber — Stok Menipis, Menunggu Disiapkan
  warning-bg: '#fff6e5' # Soft amber tint for warning pills
  error: '#ff001e' # Alert Red — Stok Habis, Dibatalkan, Kadaluarsa
  error-bg: '#ffecef' # Soft red tint for error pills
  info: '#00a9dd' # Sky Blue — Info kategori / notifikasi
  info-bg: '#e6f7fc' # Soft sky tint

  category-accents:
    sembako: '#ff5406' # Ember Orange
    kebersihan: '#00a9dd' # Sky Blue
    rokok: '#945300' # Amber
    minuman: '#00b33f' # Verdant Green
    atk: '#5856de' # Iris
    lainnya: '#bd4be5' # Plum

typography:
  font-family-display: "'Nunito Sans', 'DM Sans', ui-sans-serif, system-ui, -apple-system, sans-serif"
  font-family-body: "'Nunito Sans', 'DM Sans', ui-sans-serif, system-ui, -apple-system, sans-serif"
  font-family-mono: "ui-monospace, 'JetBrains Mono', monospace"

  scale:
    tiny: '12px' # 0.75rem — system fallback allowed for micro labels
    caption: '14px' # 0.875rem — DemiBold 600
    body-sm: '16px' # 1rem — DemiBold/Medium
    subheading: '20px' # 1.25rem — Medium 500
    heading-sm: '22px' # 1.375rem — Bold 700
    heading: '30px' # 1.875rem — Bold 700 (Section accent headings)
    display: '60px' # 3.75rem — Bold 700 (Hero desktop display; clamped cleanly on mobile)

spacing:
  unit: '8px'
  scale:
    '8': '8px'
    '16': '16px'
    '24': '24px'
    '32': '32px'
    '40': '40px'
    '48': '48px'
    '56': '56px'
    '64': '64px'
    '96': '96px'

radius:
  control: '8px' # Inputs, compact buttons, table controls (rounded-lg)
  card: '12px' # Cards, tabs, rows (rounded-xl)
  panel: '16px' # Modals, major sections, dropzones (rounded-2xl)
  pill: '9999px' # Circular quick-action buttons & avatars only

elevation:
  strategy: 'flat-shadowless' # Zero box-shadows; depth via Paper White vs Fog (#f5f5f5) & 1px hairlines

layout:
  max-content-width: '1200px'
  mobile-max-width: '430px'
  sidebar-width: '260px'
  card-padding: '24px'
  element-gap: '20px'
---

# SpiritGo Design System Contract

## 1. Overview & Alignment Rationale

SpiritGo memadukan **sistem token flat & cerah dari `UI REFERENSI/DESIGN.md`** (`#ffffff`, `#f5f5f5`, `#2f2f2f`, `#ff5406`, `#00b33f`, radius `26px`, tanpa `box-shadow`, two-tone headline) dengan **pola navigasi & hierarki e-commerce** dari kedua gambar referensi:

- **9Art Store (Mobile PNG):** Bottom Navigation Bar ramah satu tangan, search bar + tombol filter, strip kategori berbentuk lingkaran, grid produk 2 kolom dengan tombol keranjang cepat berbentuk lingkaran gelap, sheet detail produk (`- qty +`), halaman pesanan terstruktur, serta showcase mockup HP berjajar.
- **ViVA (Desktop JPG):** Top utility bar (jam operasional koperasi), header pencarian lebar + akses cepat keranjang/akun, strip kategori horizontal penuh, dan grid katalog desktop 4–5 kolom.

## 2. Two-Tone Headline Convention

- **Hero / Banner:** Frasa pertama (hasil/aksi) berwarna **Verdant Green (`#00b33f`)** atau **Ember Orange (`#ff5406`)**, frasa kedua lebih panjang berwarna **Graphite (`#2f2f2f`)**.
- **Section Headings:** Kata aksi berwarna **Ember Orange (`#ff5406`)**, objek berwarna **Graphite (`#2f2f2f`)** (contoh: `Belanja` `#ff5406` `Koperasi Lebih Cepat` `#2f2f2f`).

## 3. Component Rules

- **Buttons:**
  - _Primary Brand Action:_ Background `#ff5406` (Ember Orange), teks putih, `rounded-lg` (`8px`), font semibold (`600`). Maksimal 1 CTA oranye utama per view/fokus agar tidak bising.
  - _Primary Neutral / E-Commerce Action (Add to Cart / Checkout / Login):_ Background `#2f2f2f` (Graphite), teks putih, `rounded-lg` (`8px`) atau `rounded-full` untuk ikon `+` / cart di kartu produk.
  - _Secondary / Filter Pill:_ Background `#f5f5f5` (Fog), teks `#2f2f2f`, `rounded-lg` (`8px`), aktif menjadi `#2f2f2f` dengan teks putih.
- **Cards & Containers:** Surface `#ffffff` di atas `#f5f5f5`, atau `#f5f5f5` di atas `#ffffff`, `rounded-xl` (`12px`) untuk kartu dan `rounded-2xl` (`16px`) untuk panel/modal besar, border `1px solid #e8e8e8` bila berada di surface yang sama. **Dilarang memakai `box-shadow`.**
- **Product Card:** Rasio foto 1:1 di dalam kotak `#f5f5f5` (`rounded-xl`), badge kategori kecil, nama barang maksimal 2 baris, harga Rupiah `tabular-nums`, indikator stok titik kecil + teks tenang, dan tombol `+` / stepper langsung.
- **Inputs:** Background `#f5f5f5`, `rounded-lg` (`8px`), border `1px solid #e8e8e8` (fokus border `#ff5406`), label selalu di atas input (bukan placeholder-as-label pada form).
- **Bottom Tab Bar (Mobile & Android Mockup):** Latar `#ffffff`, hairline border atas `#e8e8e8`, ikon outline 20px, tab aktif `#ff5406` dengan dot indikator kecil di bawah label.
- **Maskot Resmi (`public/images/mascot/`):**
  - `mascot-wave.jpg` (`482×536`, ~34 KB): Pose menyapa + tas belanja — dipakai di Hero Login & Empty State Keranjang.
  - `mascot-phone.jpg` (`486×536`, ~43 KB): Pose memegang ponsel konfirmasi + keranjang SpiritGo — dipakai di Banner Katalog, Dialog Checkout Sukses, dan Simulator Android.
  - `mascot-avatar.png` (`128×128`, ~43 KB): Favicon tab browser & ikon Touch Home Screen.
  - Standar web wajib: selalu cantumkan `width` dan `height` intrinsik agar `CLS = 0`, gunakan `loading="eager"` + `fetchPriority="high"` untuk hero _above-the-fold_, `loading="lazy"` + `decoding="async"` untuk modal/empty state, serta bungkus di container flat `rounded-xl`/`rounded-2xl` + border `1px solid #e8e8e8` tanpa `box-shadow`.

## 4. Rules to Never Break

1. **Jangan gunakan `box-shadow` atau `drop-shadow`** pada kartu, tombol, atau modal web UI (gunakan kontras `#ffffff` vs `#f5f5f5` + border `1px solid #e8e8e8`).
2. **Jangan gunakan gradient** pada latar belakang atau tombol (solid color only).
3. **Gunakan skala radius bertingkat (_nested radius_):** `rounded-lg` (`8px`) untuk input/tombol/kontrol, `rounded-xl` (`12px`) untuk kartu/baris, `rounded-2xl` (`16px`) untuk modal/panel utama, dan `rounded-full` hanya untuk tombol ikon bundar/avatar.
4. **Jangan tempatkan teks berwarna kromatik di atas latar berwarna kromatik** — selalu pasangkan teks warna aksen di atas `#ffffff` atau `#f5f5f5`.
5. **Semua angka harga, stok, kode pesanan, dan countdown WAJIB memakai `tabular-nums`.**
6. **Bobot huruf tenang (`400–600`)**, hindari `font-extrabold` / `font-black` (`800–900`) dan hindari label `uppercase` dengan tracking lebar; gunakan _sentence case_.
7. **Touch target minimal `44x44px`** untuk kontrol interaktif mobile dan simulasi Android.
