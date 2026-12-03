import { describe, expect, it } from 'vitest';
import {
  buildMemberReadyWhatsAppMessage,
  buildWhatsAppMultiOrderMessage,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  canSendOrderWhatsApp,
  computePickupExpiryIso,
  filterAndSortCatalogProducts,
  formatCountdown,
  formatMonthlyOrderCode,
  formatRupiah,
  getOrderWaLockLabel,
  getProductDetailDescription,
  getStockStatusMeta,
  getStoreOpenStatusMeta,
  getUnsentWhatsAppOrders,
  groupOrderItemsByCategory,
  nikToInternalEmail,
  normalizeIndoPhone,
  sortAdminOrdersFifo,
  sortCatalogProducts,
  summarizeCatalogCategories,
  validateCheckoutWindow,
} from './formatters';
import { Order, Product } from '../types/spiritgo';

describe('formatters', () => {
  it('formats Rupiah cleanly', () => {
    expect(formatRupiah(70000)).toBe('Rp 70.000');
    expect(formatRupiah(0)).toBe('Rp 0');
  });

  it('formats monthly resetting SPG-MM00001 order codes using Asia/Makassar (WITA) month', () => {
    const septMs = Date.parse('2026-09-01T01:00:00+08:00');
    const novMs = Date.parse('2026-11-28T09:00:00+08:00');
    const janUtcEdgeMs = Date.parse('2026-12-31T16:30:00Z'); // 2027-01-01 00:30 WITA

    expect(formatMonthlyOrderCode(1, septMs)).toBe('SPG-0900001');
    expect(formatMonthlyOrderCode(42, novMs)).toBe('SPG-1100042');
    expect(formatMonthlyOrderCode(1, janUtcEdgeMs)).toBe('SPG-0100001');
  });

  it('clamps pickup expiry to closing time WITA when closer than expiry duration', () => {
    const morningMs = Date.parse('2026-11-28T10:00:00+08:00');
    expect(computePickupExpiryIso(morningMs, 120, '17:00')).toBe(
      new Date('2026-11-28T12:00:00+08:00').toISOString(),
    );

    const lateAfternoonMs = Date.parse('2026-11-28T16:15:00+08:00');
    expect(computePickupExpiryIso(lateAfternoonMs, 120, '17:00')).toBe(
      new Date('2026-11-28T17:00:00+08:00').toISOString(),
    );
  });

  it('normalizes Indonesian WhatsApp numbers and NIK emails', () => {
    expect(normalizeIndoPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeIndoPhone('+62 813 9988 1122')).toBe('6281399881122');
    expect(nikToInternalEmail(' 10293 ')).toBe('10293@spiritgo.internal');
  });

  it('computes countdown and expiration accurately', () => {
    const now = Date.parse('2026-11-28T08:00:00Z');
    const active = formatCountdown('2026-11-28T09:15:30Z', now);
    expect(active.expired).toBe(false);
    expect(active.urgent).toBe(false);
    expect(active.text).toBe('1j 15m 30d');

    const urgent = formatCountdown('2026-11-28T08:05:00Z', now);
    expect(urgent.urgent).toBe(true);

    const expired = formatCountdown('2026-11-28T07:59:00Z', now);
    expect(expired.expired).toBe(true);
    expect(expired.text).toBe('Waktu habis');
  });

  it('groups order items by shelf category and generates valid WA link', () => {
    const order: Order = {
      id: 'ord-1',
      order_code: 'SPG-0900001',
      user_id: 'u-1',
      total_harga: 117000,
      status: 'PENDING',
      notes: 'Tolong bungkus terpisah',
      expires_at: '2026-11-28T10:00:00Z',
      created_at: '2026-11-28T08:00:00Z',
      items: [
        {
          id: 'oi-1',
          order_id: 'ord-1',
          kode_barang: 'SMB-001',
          nama_barang_snapshot: 'Minyak Goreng 2L',
          kategori_snapshot: 'Sembako',
          qty: 2,
          harga_saat_pesan: 35000,
        },
        {
          id: 'oi-2',
          order_id: 'ord-1',
          kode_barang: 'SBK-001',
          nama_barang_snapshot: 'Sabun Cair 450ml',
          kategori_snapshot: 'Sabun & Kebersihan',
          qty: 1,
          harga_saat_pesan: 22000,
        },
        {
          id: 'oi-3',
          order_id: 'ord-1',
          kode_barang: 'SMB-003',
          nama_barang_snapshot: 'Gula Pasir 1kg',
          kategori_snapshot: 'Sembako',
          qty: 1,
          harga_saat_pesan: 25000,
        },
      ],
    };

    const grouped = groupOrderItemsByCategory(order.items);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].category).toBe('Sembako');
    expect(grouped[0].items).toHaveLength(2);

    const msg = buildWhatsAppOrderMessage(
      order,
      { nama_lengkap: 'Budi Santoso', nik: '10293' },
      { store_name: 'Koperasi Karyawan Spirit' },
      'https://spiritgo.my.id',
    );
    expect(msg).toContain('SPG-0900001');
    expect(msg).toContain('Budi Santoso (NIK: 10293)');
    expect(msg).toContain('Rp 117.000');

    const waUrl = buildWhatsAppUrl('087771998277', msg);
    expect(waUrl.startsWith('https://wa.me/6287771998277?text=')).toBe(true);
  });

  it('builds non-interleaved combined WA message and excludes already-sent or processed orders', () => {
    const member = { nama_lengkap: 'Budi Santoso', nik: '10293' };
    const settings = { store_name: 'Koperasi Karyawan Spirit' };
    const origin = 'http://localhost:3000';

    const order8: Order = {
      id: 'ord-8',
      order_code: 'SPG-1100008',
      user_id: 'u-1',
      total_harga: 60500,
      status: 'PENDING',
      notes: '',
      expires_at: '2026-11-28T10:00:00Z',
      wa_sent_at: null,
      created_at: '2026-11-28T03:00:00Z',
      items: [
        {
          id: 'oi-8a',
          order_id: 'ord-8',
          kode_barang: 'SBK-001',
          nama_barang_snapshot: 'Sabun Lifebuoy Cair 450ml',
          kategori_snapshot: 'Sabun & Kebersihan',
          qty: 1,
          harga_saat_pesan: 22000,
        },
        {
          id: 'oi-8b',
          order_id: 'ord-8',
          kode_barang: 'SBK-003',
          nama_barang_snapshot: 'Pasta Gigi Pepsodent 190g',
          kategori_snapshot: 'Sabun & Kebersihan',
          qty: 1,
          harga_saat_pesan: 14000,
        },
        {
          id: 'oi-8c',
          order_id: 'ord-8',
          kode_barang: 'SBK-002',
          nama_barang_snapshot: 'Detergen Rinso Anti Noda 770g',
          kategori_snapshot: 'Sabun & Kebersihan',
          qty: 1,
          harga_saat_pesan: 24500,
        },
      ],
    };

    const order9: Order = {
      id: 'ord-9',
      order_code: 'SPG-1100009',
      user_id: 'u-1',
      total_harga: 20000,
      status: 'PENDING',
      notes: 'Pisah kantong',
      expires_at: '2026-11-28T10:10:00Z',
      wa_sent_at: null,
      created_at: '2026-11-28T03:05:00Z',
      items: [
        {
          id: 'oi-9a',
          order_id: 'ord-9',
          kode_barang: 'MNM-001',
          nama_barang_snapshot: 'Kopi Kapal Api Special 165g',
          kategori_snapshot: 'Minuman & Snack',
          qty: 1,
          harga_saat_pesan: 16000,
        },
        {
          id: 'oi-9b',
          order_id: 'ord-9',
          kode_barang: 'MNM-002',
          nama_barang_snapshot: 'Teh Pucuk Harum 350ml',
          kategori_snapshot: 'Minuman & Snack',
          qty: 1,
          harga_saat_pesan: 4000,
        },
      ],
    };

    // Pass reversed order to verify chronological ordering + complete separation (zero interleaving)
    const combined = buildWhatsAppMultiOrderMessage([order9, order8], member, settings, origin);
    expect(combined).toContain('*2 pesanan baru*');
    expect(combined.match(/Halo Admin Koperasi Karyawan Spirit/g)).toHaveLength(1);
    expect(combined.match(/\*Nama:\* Budi Santoso \(NIK: 10293\)/g)).toHaveLength(1);

    const idxOrder8Header = combined.indexOf('SPG-1100008');
    const idxOrder8Sub = combined.indexOf('*Subtotal Order 1:* Rp 60.500');
    const idxOrder8Link = combined.indexOf('http://localhost:3000/#/admin/orders/SPG-1100008');
    const idxOrder9Header = combined.indexOf('SPG-1100009');
    const idxOrder9Sub = combined.indexOf('*Subtotal Order 2:* Rp 20.000');
    const idxGrandTotal = combined.indexOf('*Total Semua Pesanan (2 Order):* Rp 80.500');

    expect(idxOrder8Header).toBeGreaterThan(-1);
    expect(idxOrder8Sub).toBeGreaterThan(idxOrder8Header);
    expect(idxOrder8Link).toBeGreaterThan(idxOrder8Sub);
    expect(idxOrder9Header).toBeGreaterThan(idxOrder8Link);
    expect(idxOrder9Sub).toBeGreaterThan(idxOrder9Header);
    expect(idxGrandTotal).toBeGreaterThan(idxOrder9Sub);

    // Once order8 is marked sent, only order9 remains eligible and delegates to single-order text
    const sentOrder8: Order = { ...order8, wa_sent_at: '2026-11-28T03:06:00Z' };
    expect(canSendOrderWhatsApp(sentOrder8)).toBe(false);
    expect(getUnsentWhatsAppOrders([sentOrder8, order9]).map((o) => o.order_code)).toEqual([
      'SPG-1100009',
    ]);

    const onlyUnsent = buildWhatsAppMultiOrderMessage([sentOrder8, order9], member, settings, origin);
    expect(onlyUnsent).not.toContain('SPG-1100008');
    expect(onlyUnsent).toContain('SPG-1100009');
    expect(onlyUnsent).toContain('*Total Estimasi:* Rp 20.000');

    // Non-PENDING or all-sent orders must never produce resend WA text
    const allDone = buildWhatsAppMultiOrderMessage(
      [sentOrder8, { ...order9, status: 'SIAP_DIAMBIL' }],
      member,
      settings,
      origin,
    );
    expect(allDone).toBe('');

    expect(getOrderWaLockLabel({ wa_sent_at: '2026-11-28T03:37:00Z' })).toMatch(
      /^Sudah Lapor WA Kasir \(pukul \d{2}:\d{2}\)$/,
    );
    expect(getOrderWaLockLabel({ wa_sent_at: null })).toBe('Sudah diproses kasir');
  });

  it('sinks out-of-stock products to the bottom across default and price-asc catalog sorts', () => {
    const mk = (kode: string, nama: string, harga: number, stok: number): Product => ({
      kode_barang: kode,
      category_id: 'cat-1',
      nama_barang: nama,
      deskripsi: '',
      harga_satuan: harga,
      stok_tersedia: stok,
      image_url: '',
      is_active: true,
      updated_at: '',
    });

    const items = [
      mk('A', 'Item Habis Murah', 1000, 0),
      mk('B', 'Item Tersedia Mahal', 25000, 5),
      mk('C', 'Item Habis Kedua', 5000, 0),
      mk('D', 'Item Tersedia Murah', 4000, 12),
    ];

    expect(sortCatalogProducts(items, 'default').map((p) => p.kode_barang)).toEqual([
      'B',
      'D',
      'A',
      'C',
    ]);
    expect(sortCatalogProducts(items, 'price-asc').map((p) => p.kode_barang)).toEqual([
      'D',
      'B',
      'A',
      'C',
    ]);
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: 'Item',
        sortMode: 'default',
      }).map((p) => p.kode_barang),
    ).toEqual(['B', 'D', 'A', 'C']);

    const summary = summarizeCatalogCategories([
      ...items,
      { ...mk('E', 'Item Nonaktif', 1000, 0), is_active: false, category_id: 'cat-2' },
    ]);
    expect(summary).toEqual({
      totalActive: 4,
      outOfStockCount: 2,
      countByCategoryId: { 'cat-1': 4 },
    });
  });

  it('never claims a product is available in detail labels or fallback description when stock is 0', () => {
    expect(getStockStatusMeta(0)).toMatchObject({
      label: 'Habis',
      detailLabel: 'Stok Habis',
      available: false,
    });
    expect(getStockStatusMeta(3)).toMatchObject({
      label: 'Sisa 3',
      detailLabel: 'Sisa 3 tersedia',
      available: true,
    });
    expect(getStockStatusMeta(18)).toMatchObject({
      label: 'Stok 18',
      detailLabel: 'Stok 18 tersedia',
      available: true,
    });

    const emptyZeroWeb = getProductDetailDescription({ deskripsi: '', stok_tersedia: 0 }, 'web');
    const emptyZeroHp = getProductDetailDescription({ deskripsi: '', stok_tersedia: 0 }, 'mobile');
    expect(emptyZeroWeb.toLowerCase()).not.toContain('tersedia');
    expect(emptyZeroHp.toLowerCase()).not.toContain('tersedia');
    expect(emptyZeroHp).toBe('Stok sedang habis di Koperasi Karyawan Spirit.');

    expect(getProductDetailDescription({ deskripsi: '', stok_tersedia: 5 }, 'mobile')).toBe(
      'Produk tersedia di Koperasi Karyawan Spirit.',
    );

    expect(
      getStoreOpenStatusMeta({
        is_preorder_open: true,
        opening_time: '08:00:00',
        closing_time: '18:00:00',
      }),
    ).toMatchObject({
      isOpen: true,
      label: 'Buka 08:00 · Tutup 18:00 WITA',
      compactLabel: 'Buka 08:00–18:00 WITA',
    });
    expect(
      getStoreOpenStatusMeta({
        is_preorder_open: false,
        opening_time: '08:00:00',
        closing_time: '18:00:00',
      }),
    ).toMatchObject({
      isOpen: false,
      label: 'Pre-Order Tutup',
    });
  });

  it('enforces WITA 24-hour checkout window (earliest 1h before open, latest 30m before close) with friendly messages', () => {
    const settings = {
      is_preorder_open: true,
      opening_time: '08:00',
      closing_time: '17:00',
    };

    const tooEarly = validateCheckoutWindow(
      settings,
      Date.parse('2026-11-28T06:59:00+08:00'),
    );
    expect(tooEarly.allowed).toBe(false);
    expect(tooEarly.reason).toBe('BEFORE_OPEN_WINDOW');
    expect(tooEarly.earliestHhmm).toBe('07:00');
    expect(tooEarly.message).toContain('07:00 WITA');
    expect(tooEarly.message).toContain('08:00 WITA');

    expect(
      validateCheckoutWindow(settings, Date.parse('2026-11-28T07:00:00+08:00')).allowed,
    ).toBe(true);
    expect(
      validateCheckoutWindow(settings, Date.parse('2026-11-28T16:30:00+08:00')).allowed,
    ).toBe(true);

    const tooLate = validateCheckoutWindow(
      settings,
      Date.parse('2026-11-28T16:31:00+08:00'),
    );
    expect(tooLate.allowed).toBe(false);
    expect(tooLate.reason).toBe('AFTER_CLOSE_WINDOW');
    expect(tooLate.latestHhmm).toBe('16:30');
    expect(tooLate.message).toContain('16:30 WITA');
    expect(tooLate.message).toContain('17:00 WITA');
  });

  it('sorts admin queue FIFO for active orders (oldest first) and newest first for completed/closed history', () => {
    const mkOrder = (
      id: string,
      order_code: string,
      status: Order['status'],
      created_at: string,
    ): Order => ({
      id,
      order_code,
      user_id: 'u1',
      total_harga: 10000,
      status,
      notes: '',
      expires_at: created_at,
      created_at,
      items: [],
    });

    const sorted = sortAdminOrdersFifo([
      mkOrder('done-old', 'SPG-1100001', 'SELESAI', '2026-11-28T08:00:00+08:00'),
      mkOrder('pending-new', 'SPG-1100004', 'PENDING', '2026-11-28T10:30:00+08:00'),
      mkOrder('done-new', 'SPG-1100003', 'DIBATALKAN', '2026-11-28T09:45:00+08:00'),
      mkOrder('ready-oldest', 'SPG-1100002', 'SIAP_DIAMBIL', '2026-11-28T09:00:00+08:00'),
      mkOrder('pending-mid', 'SPG-1100005', 'PENDING', '2026-11-28T10:00:00+08:00'),
    ]);

    expect(sorted.map((o) => o.id)).toEqual([
      'ready-oldest',
      'pending-mid',
      'pending-new',
      'done-new',
      'done-old',
    ]);
  });

  it('formats enriched member-ready WhatsApp message with order code, total, and WITA deadline', () => {
    const msg = buildMemberReadyWhatsAppMessage({
      member_name: 'Doni Prianggodo',
      order_code: 'SPG-1200002',
      total_harga: 9417,
      expires_at: '2026-12-02T17:30:00+08:00',
    });

    expect(msg).toContain('Halo Doni Prianggodo');
    expect(msg).toContain('SPG-1200002');
    expect(msg).toContain('Rp 9.417');
    expect(msg).toContain('SIAP DIAMBIL di loket koperasi');
    expect(msg).toContain('17:30 WITA');
  });

  it('filters catalog products by stockFilter combined with category and search while keeping OUT_OF_STOCK fallback', () => {
    const mk = (
      kode: string,
      category_id: string,
      nama: string,
      stok: number,
      is_active = true,
    ): Product => ({
      kode_barang: kode,
      category_id,
      nama_barang: nama,
      deskripsi: '',
      harga_satuan: 10000,
      stok_tersedia: stok,
      image_url: '',
      is_active,
      updated_at: '',
    });

    const items = [
      mk('SMB-001', 'cat-sembako', 'Minyak Goreng 2L', 18),
      mk('SMB-004', 'cat-sembako', 'Indomie Goreng', 4),
      mk('SMB-009', 'cat-sembako', 'Gula Pasir 1kg', 0),
      mk('MNM-003', 'cat-minuman', 'Biskuit Kelapa', 0),
      mk('MNM-004', 'cat-minuman', 'Teh Kotak', 5),
      mk('ATK-002', 'cat-atk', 'Kertas A4', -1, false),
    ];

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        stockFilter: 'all',
        includeInactive: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-001', 'SMB-004', 'MNM-004', 'SMB-009', 'MNM-003', 'ATK-002']);

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        stockFilter: 'available',
        includeInactive: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-001', 'SMB-004', 'MNM-004']);

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        stockFilter: 'low',
        includeInactive: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-004', 'MNM-004']);

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        stockFilter: 'out_of_stock',
        includeInactive: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-009', 'MNM-003', 'ATK-002']);

    // Combined AND: stockFilter + category + searchQuery
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'cat-sembako',
        searchQuery: 'gula',
        stockFilter: 'out_of_stock',
        includeInactive: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-009']);

    // Defensive backward compatibility for legacy callers (CatalogView & AndroidMockupView)
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'OUT_OF_STOCK',
        searchQuery: '',
      }).map((p) => p.kode_barang),
    ).toEqual(['SMB-009', 'MNM-003']);
  });
});
