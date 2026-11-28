# Stitch Prompts — SpiritGo Webapp & Android Mockup

Generated following `SKILL/STITCH_PROMPT_GENERATOR.md` & `SKILL/UIUX_TECHNICAL_DICTIONARY.md` based on `WEBAPP/DESIGN.md`.

---

## Prompt 1: Member Catalog & Self-Checkout (Mobile-First + Android Mockup)

```text
[CONTEXT]
Design a mobile-first cooperative pre-order & self-checkout web app called "SpiritGo" for employees of Koperasi Karyawan Spirit. Users browse cooperative goods by category, add items to cart, checkout to receive a pickup code (e.g. SPG-042), and send a notification to the cashier via WhatsApp.

[OVERALL STYLE]
Visual style: Flat, sunlit, shadowless e-commerce interface combining 9Art Store's mobile shopping ergonomics with Foodnoms' bright, friendly visual tokens. Mood: Friendly, fast, trustworthy. Pure white (#ffffff) canvas, soft fog (#f5f5f5) containers, Graphite (#2f2f2f) primary typography, Ember Orange (#ff5406) brand accent, and Verdant Green (#00b33f) positive stock highlights.

[SCREEN TO GENERATE — Member Home Catalog]
Generate the Member Catalog Home screen with this layout:
- Top: SpiritGo rounded Ember Orange square brand mark + bold wordmark on left, active order bell indicator and quick role/Android simulator badge on right. Full-width pill search bar ("Cari sembako, sabun, minuman...") with filter icon button.
- Hero Strip: Compact white/fog banner card (26px radius) with two-tone headline ("Belanja Cepat" in Verdant Green #00b33f, "di Koperasi Spirit" in Graphite #2f2f2f) + cooperative open status badge.
- Categories: Horizontal scrollable row of circular category thumbnails with colorful category border rings (Semua, Sembako, Sabun & Kebersihan, Rokok, Minuman & Snack, ATK).
- Main Grid: 2-column product grid on mobile (4-5 columns on desktop). Each product card has 1:1 square image on Fog (#f5f5f5) surface, small category pill, product name, tabular Rupiah price, real-time stock indicator, and a dark Graphite (#2f2f2f) circular "+" quick-add button.
- Bottom: Sticky white Bottom Navigation Bar (Beranda, Keranjang with count badge, Pesanan, Profil) with Ember Orange (#ff5406) active icon + dot indicator.

[DESIGN TOKENS]
- Colors: Primary #ff5406, Secondary #00b33f, Dark Action #2f2f2f, Background #ffffff, Surface #f5f5f5, Text Primary #2f2f2f, Text Secondary #595959, Border #e8e8e8.
- Typography: Nunito Sans / DM Sans (substitute for Aquawax Pro), Bold 700 headings, Medium 500 body, tabular-nums for all prices and stock counts.
- Spacing: 8px grid.
- Border radius: Uniform 26px on cards, inputs, buttons, and tags; circular 9999px for quick-add buttons and category icons.
- Elevation: Strictly flat, zero box-shadows, zero gradients.

[ACCESSIBILITY & RULES TO NEVER BREAK]
- Never use box-shadows or drop-shadows anywhere.
- Never use gradient backgrounds or gradient buttons.
- Touch targets >= 44x44px for all interactive controls.
- WCAG AA contrast >= 4.5:1 on all body text.
```

---

## Prompt 2: Cashier / Admin Live Operations Dashboard (Desktop/Tablet)

```text
[CONTEXT]
Design a desktop/tablet Cashier & Admin dashboard for "SpiritGo" Koperasi Karyawan Spirit. Cashiers monitor incoming member pre-orders in real time, group picked items by category, mark orders ready for pickup or completed after POS entry, import daily POS stock Excel/CSV files, and manage catalog/members/settings.

[OVERALL STYLE]
Same SpiritGo flat design system: pure white (#ffffff) canvas, Fog (#f5f5f5) sidebar and panel containers, Graphite (#2f2f2f) typography and dark action buttons, Ember Orange (#ff5406) active sidebar indicators, Verdant Green (#00b33f) completion badges, uniform 26px border-radius, zero box-shadows.

[SCREEN TO GENERATE — Live Orders Queue]
- Left Sidebar (260px): SpiritGo logo, navigation items (Antrean Pesanan, Import Stok POS, Master Katalog, Data Anggota, Pengaturan Toko, Simulasi Android), cashier profile + logout at bottom.
- Top Bar: Two-tone title ("Antrean" in Ember Orange #ff5406 + "Pesanan Live" in Graphite #2f2f2f), real-time status dot, sound notification toggle, and status filter pills (Semua, Menunggu Disiapkan, Siap Diambil, Selesai, Batal/Kadaluarsa).
- Main Content: 4 summary metric cards (Menunggu, Siap Diambil, Selesai Hari Ini, Stok Kritis) in Fog (#f5f5f5) 26px radius cards with tabular-nums, followed by order cards showing pickup code badge (SPG-042), member name & NIK, expiry countdown, itemized list grouped by category (Sembako, Sabun, Rokok), and clear action buttons: "Tandai Siap Diambil", "Selesaikan (Input POS)", and "Batalkan".
```
