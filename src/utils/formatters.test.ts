import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildArchiveExcelWorkbook,
  buildMemberReadyWhatsAppMessage,
  buildWhatsAppMultiOrderMessage,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  canSendOrderWhatsApp,
  computePickupExpiryIso,
  detectAdminOrderTransitions,
  detectMemberOrderTransitions,
  filterAndSortCatalogProducts,
  filterArchivedOrders,
  formatCountdown,
  formatDateTimeFullWita,
  formatMonthlyOrderCode,
  formatPickupDurationLabel,
  formatRupiah,
  formatWitaPeriodLabel,
  getArchivePeriodOptions,
  getOrderStatusMeta,
  getOrderWaLockLabel,
  getOrderWitaPeriodYm,
  getProductDetailDescription,
  getProductPriceDropMeta,
  getStockStatusMeta,
  getStoreOpenStatusMeta,
  getUnsentWhatsAppOrders,
  groupOrderItemsByCategory,
  minutesToPickupHours,
  nikToInternalEmail,
  normalizeIndoPhone,
  partitionAdminOrdersByWitaMonth,
  pickupHoursToMinutes,
  resolveNextPreviousPrice,
  sortAdminOrdersFifo,
  sortCatalogProducts,
  summarizeArchivedOrders,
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

    const onlyUnsent = buildWhatsAppMultiOrderMessage(
      [sentOrder8, order9],
      member,
      settings,
      origin,
    );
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

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: 'Item',
        sortMode: 'default',
        includeOutOfStock: false,
      }).map((p) => p.kode_barang),
    ).toEqual(['B', 'D']);

    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'OUT_OF_STOCK',
        searchQuery: '',
        includeOutOfStock: false,
      }),
    ).toEqual([]);

    expect(
      summarizeCatalogCategories(
        [
          ...items,
          { ...mk('E', 'Item Nonaktif', 1000, 0), is_active: false, category_id: 'cat-2' },
        ],
        { includeOutOfStock: false },
      ),
    ).toEqual({
      totalActive: 2,
      outOfStockCount: 2,
      countByCategoryId: { 'cat-1': 2 },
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

    const tooEarly = validateCheckoutWindow(settings, Date.parse('2026-11-28T06:59:00+08:00'));
    expect(tooEarly.allowed).toBe(false);
    expect(tooEarly.reason).toBe('BEFORE_OPEN_WINDOW');
    expect(tooEarly.earliestHhmm).toBe('07:00');
    expect(tooEarly.message).toContain('07:00 WITA');
    expect(tooEarly.message).toContain('08:00 WITA');

    expect(validateCheckoutWindow(settings, Date.parse('2026-11-28T07:00:00+08:00')).allowed).toBe(
      true,
    );
    expect(validateCheckoutWindow(settings, Date.parse('2026-11-28T16:30:00+08:00')).allowed).toBe(
      true,
    );

    const tooLate = validateCheckoutWindow(settings, Date.parse('2026-11-28T16:31:00+08:00'));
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

  it('partitions orders into Antrean Live vs Arsip Bulanan across WITA month boundary (31 -> 1)', () => {
    const mkOrder = (
      id: string,
      order_code: string,
      status: Order['status'],
      created_at: string,
      total_harga = 25000,
    ): Order => ({
      id,
      order_code,
      user_id: 'u1',
      member_name: 'Budi Santoso',
      member_nik: '10293',
      total_harga,
      status,
      notes: '',
      expires_at: created_at,
      created_at,
      items: [],
    });

    // 2026-10-31 23:59:59 WITA is still 2026-10; 2026-10-31T16:30:00Z is 2026-11-01 00:30:00 WITA
    expect(getOrderWitaPeriodYm('2026-10-31T23:59:59+08:00')).toBe('2026-10');
    expect(getOrderWitaPeriodYm('2026-10-31T16:30:00Z')).toBe('2026-11');

    const nowNovMs = Date.parse('2026-11-01T09:00:00+08:00');
    const orders: Order[] = [
      // Previous month finalized -> Arsip Bulanan
      mkOrder('oct-done', 'SPG-1000010', 'SELESAI', '2026-10-31T23:59:59+08:00', 50000),
      mkOrder('oct-cancel', 'SPG-1000009', 'DIBATALKAN', '2026-10-28T14:00:00+08:00', 15000),
      mkOrder('oct-exp', 'SPG-1000008', 'KADALUARSA', '2026-10-25T11:00:00+08:00', 20000),
      // Previous month still active -> stays in Antrean Live as Limpahan Bulan Lalu
      mkOrder('oct-pending', 'SPG-1000011', 'PENDING', '2026-10-31T23:45:00+08:00', 30000),
      mkOrder('oct-ready', 'SPG-1000012', 'SIAP_DIAMBIL', '2026-10-31T23:50:00+08:00', 40000),
      // Current WITA month (even when UTC is still Oct 31!) -> Antrean Live (not carryover)
      mkOrder('nov-done', 'SPG-1100001', 'SELESAI', '2026-10-31T16:30:00Z', 60000),
      mkOrder('nov-pending', 'SPG-1100002', 'PENDING', '2026-11-01T08:30:00+08:00', 25000),
    ];

    const partitioned = partitionAdminOrdersByWitaMonth(orders, nowNovMs);

    expect(partitioned.currentPeriodYm).toBe('2026-11');
    expect(partitioned.carryoverCount).toBe(2);
    expect(partitioned.currentMonthDoneCount).toBe(1);

    expect(partitioned.archivedOrders.map((o) => o.id)).toEqual([
      'oct-done',
      'oct-cancel',
      'oct-exp',
    ]);
    expect(partitioned.liveItems.map((item) => item.order.id)).toEqual([
      'oct-pending',
      'oct-ready',
      'nov-pending',
      'nov-done',
    ]);
    expect(partitioned.liveItems.filter((item) => item.isCarryover).map((i) => i.order.id)).toEqual(
      ['oct-pending', 'oct-ready'],
    );

    // Once Limpahan Bulan Lalu is finalized, it moves automatically to Arsip Bulanan in its original month
    const afterFinalized = partitionAdminOrdersByWitaMonth(
      orders.map((o) => (o.id === 'oct-pending' ? { ...o, status: 'SELESAI' } : o)),
      nowNovMs,
    );
    expect(afterFinalized.carryoverCount).toBe(1);
    expect(afterFinalized.currentMonthDoneCount).toBe(1); // still only nov-done!
    expect(afterFinalized.archivedOrders.map((o) => o.id)).toContain('oct-pending');
    expect(afterFinalized.liveItems.map((i) => i.order.id)).not.toContain('oct-pending');
  });

  it('derives archive Year/Month options, filters by year/month/search, and summarizes period KPIs', () => {
    const mkArchived = (
      id: string,
      order_code: string,
      status: Order['status'],
      created_at: string,
      total_harga: number,
      member_name: string,
      member_nik: string,
    ): Order => ({
      id,
      order_code,
      user_id: `u-${member_nik}`,
      member_name,
      member_nik,
      total_harga,
      status,
      notes: '',
      expires_at: created_at,
      created_at,
      items: [],
    });

    const archived: Order[] = [
      mkArchived(
        'a1',
        'SPG-1000001',
        'SELESAI',
        '2026-10-15T10:00:00+08:00',
        45000,
        'Budi Santoso',
        '10293',
      ),
      mkArchived(
        'a2',
        'SPG-1000002',
        'DIBATALKAN',
        '2026-10-20T11:00:00+08:00',
        25000,
        'Rina Wijaya',
        '10294',
      ),
      mkArchived(
        'a3',
        'SPG-0900005',
        'SELESAI',
        '2026-09-12T09:00:00+08:00',
        80000,
        'Siti Aminah',
        '10300',
      ),
      mkArchived(
        'a4',
        'SPG-0900006',
        'KADALUARSA',
        '2026-09-18T17:00:00+08:00',
        12000,
        'Budi Santoso',
        '10293',
      ),
      mkArchived(
        'a5',
        'SPG-1200099',
        'SELESAI',
        '2025-12-28T15:00:00+08:00',
        30000,
        'Andi Pratama',
        '10400',
      ),
    ];

    const options = getArchivePeriodOptions(archived);
    expect(options.years).toEqual(['2026', '2025']);
    expect(options.defaultYear).toBe('2026');
    expect(options.defaultMonth).toBe('10');
    expect(options.monthsByYear['2026']).toEqual(['10', '09']);
    expect(options.monthsByYear['2025']).toEqual(['12']);

    expect(formatWitaPeriodLabel('2026', '10')).toBe('Oktober 2026');
    expect(formatWitaPeriodLabel('2026', 'ALL')).toBe('Semua Bulan 2026');
    expect(formatDateTimeFullWita('2026-10-15T10:00:00+08:00')).toContain('2026');

    const octOnly = filterArchivedOrders(archived, { year: '2026', month: '10', searchQuery: '' });
    expect(octOnly.map((o) => o.id)).toEqual(['a2', 'a1']);
    expect(summarizeArchivedOrders(octOnly)).toEqual({
      totalOrders: 2,
      completedCount: 1,
      completedRevenue: 45000,
      closedCount: 1,
    });

    const all2026 = filterArchivedOrders(archived, { year: '2026', month: 'ALL', searchQuery: '' });
    expect(all2026).toHaveLength(4);
    expect(summarizeArchivedOrders(all2026)).toEqual({
      totalOrders: 4,
      completedCount: 2,
      completedRevenue: 125000,
      closedCount: 2,
    });

    // Search by NIK, name, or order code
    expect(
      filterArchivedOrders(archived, { year: '2026', month: 'ALL', searchQuery: '10293' }).map(
        (o) => o.id,
      ),
    ).toEqual(['a1', 'a4']);
    expect(
      filterArchivedOrders(archived, { year: '2026', month: 'ALL', searchQuery: 'rina' }).map(
        (o) => o.id,
      ),
    ).toEqual(['a2']);
    expect(
      filterArchivedOrders(archived, {
        year: '2026',
        month: 'ALL',
        searchQuery: 'SPG-0900005',
      }).map((o) => o.id),
    ).toEqual(['a3']);
  });

  it('builds an Excel workbook for filtered Arsip Bulanan orders and period summary', async () => {
    const orders: Order[] = [
      {
        id: 'arch-1',
        order_code: 'SPG-1000039',
        user_id: 'user-budi',
        member_name: 'Budi Santoso',
        member_nik: '10293',
        total_harga: 35500,
        status: 'SELESAI',
        notes: 'Ambil sore',
        expires_at: '2026-10-27T12:00:00+08:00',
        created_at: '2026-10-27T10:00:00+08:00',
        items: [
          {
            id: 'oi-1',
            order_id: 'arch-1',
            kode_barang: 'MNM-001',
            nama_barang_snapshot: 'Kopi Kapal Api Special 165g',
            kategori_snapshot: 'Susu, Kopi & Sirup',
            qty: 1,
            harga_saat_pesan: 16000,
          },
          {
            id: 'oi-2',
            order_id: 'arch-1',
            kode_barang: 'MNM-002',
            nama_barang_snapshot: 'Teh Pucuk Harum 350ml',
            kategori_snapshot: 'Minuman Kemasan & Seduh',
            qty: 4,
            harga_saat_pesan: 4000,
          },
        ],
      },
      {
        id: 'arch-2',
        order_code: 'SPG-1000040',
        user_id: 'user-rina',
        member_name: 'Rina Wijaya',
        member_nik: '10294',
        total_harga: 25000,
        status: 'DIBATALKAN',
        notes: '',
        expires_at: '2026-10-28T12:00:00+08:00',
        created_at: '2026-10-28T10:00:00+08:00',
        items: [],
      },
    ];

    const { workbook, filename } = await buildArchiveExcelWorkbook(orders, {
      year: '2026',
      month: '10',
    });

    expect(filename).toBe('arsip_pesanan_spiritgo_2026-10.xlsx');
    expect(workbook.SheetNames).toEqual(['Arsip_Transaksi', 'Ringkasan_Periode']);

    const txRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['Arsip_Transaksi'],
    );
    expect(txRows).toHaveLength(2);
    expect(txRows[0]).toMatchObject({
      'Kode Order': 'SPG-1000039',
      'Bulan Periode': '2026-10',
      'Nama Anggota': 'Budi Santoso',
      NIK: '10293',
      Status: 'Selesai',
      Catatan: 'Ambil sore',
      'Total (Rp)': 35500,
    });
    expect(String(txRows[0]['Daftar Barang'])).toContain('1x Kopi Kapal Api Special 165g');
    expect(String(txRows[0]['Daftar Barang'])).toContain('4x Teh Pucuk Harum 350ml');

    const summaryRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['Ringkasan_Periode'],
    );
    expect(summaryRows[0]).toMatchObject({
      Periode: 'Oktober 2026',
      'Jumlah Transaksi': 2,
      'Pesanan Selesai': 1,
      'Total Omzet Selesai (Rp)': 35500,
      'Batal / Kadaluarsa': 1,
    });

    const allYear = await buildArchiveExcelWorkbook(orders, { year: '2026', month: 'ALL' });
    expect(allYear.filename).toBe('arsip_pesanan_spiritgo_2026_semua.xlsx');
  });

  it('detects member order transitions only after initial load and covers all terminal statuses', () => {
    const baseOrder = {
      id: 'ord-1',
      order_code: 'PO-001',
      user_id: 'user-1',
      member_name: 'Budi',
      member_nik: '1001',
      total_harga: 10000,
      status: 'PENDING' as const,
      notes: '',
      expires_at: '2026-10-10T03:00:00Z',
      created_at: '2026-10-10T01:00:00Z',
      items: [],
    };

    const initial = detectMemberOrderTransitions([baseOrder], null);
    expect(initial.newlyReady).toHaveLength(0);
    expect(initial.newlyDone).toHaveLength(0);
    expect(initial.newlyCancelled).toHaveLength(0);
    expect(initial.newlyExpired).toHaveLength(0);
    expect(initial.nextStatuses.get('ord-1')).toBe('PENDING');

    const ready = detectMemberOrderTransitions(
      [{ ...baseOrder, status: 'SIAP_DIAMBIL' }],
      initial.nextStatuses,
    );
    expect(ready.newlyReady.map((o) => o.id)).toEqual(['ord-1']);

    const cancelled = detectMemberOrderTransitions(
      [{ ...baseOrder, status: 'DIBATALKAN' }],
      initial.nextStatuses,
    );
    expect(cancelled.newlyCancelled.map((o) => o.id)).toEqual(['ord-1']);

    const expired = detectMemberOrderTransitions(
      [{ ...baseOrder, status: 'KADALUARSA' }],
      ready.nextStatuses,
    );
    expect(expired.newlyExpired.map((o) => o.id)).toEqual(['ord-1']);

    const done = detectMemberOrderTransitions(
      [{ ...baseOrder, status: 'SELESAI' }],
      ready.nextStatuses,
    );
    expect(done.newlyDone.map((o) => o.id)).toEqual(['ord-1']);
  });

  it('detects admin new PENDING orders and newly KADALUARSA transitions after initial load', () => {
    const orderPending = {
      id: 'ord-p',
      order_code: 'PO-001',
      user_id: 'user-1',
      member_name: 'Budi',
      member_nik: '1001',
      total_harga: 10000,
      status: 'PENDING' as const,
      notes: '',
      expires_at: '2026-10-10T03:00:00Z',
      created_at: '2026-10-10T01:00:00Z',
      items: [],
    };
    const orderReady = {
      ...orderPending,
      id: 'ord-r',
      order_code: 'PO-002',
      status: 'SIAP_DIAMBIL' as const,
    };

    const initial = detectAdminOrderTransitions([orderPending, orderReady], null);
    expect(initial.newPending).toHaveLength(0);
    expect(initial.newlyExpired).toHaveLength(0);

    const next = detectAdminOrderTransitions(
      [
        orderPending,
        { ...orderReady, status: 'KADALUARSA' },
        { ...orderPending, id: 'ord-new', order_code: 'PO-003', status: 'PENDING' },
      ],
      initial.nextStatuses,
    );
    expect(next.newPending.map((o) => o.id)).toEqual(['ord-new']);
    expect(next.newlyExpired.map((o) => o.id)).toEqual(['ord-r']);
  });

  it('converts and clamps pickup expiry settings between 1 and 12 hours', () => {
    expect(minutesToPickupHours(120)).toBe(2);
    expect(minutesToPickupHours(90)).toBe(2);
    expect(minutesToPickupHours(15)).toBe(1);
    expect(minutesToPickupHours(999)).toBe(12);
    expect(pickupHoursToMinutes(1)).toBe(60);
    expect(pickupHoursToMinutes(12)).toBe(720);
    expect(pickupHoursToMinutes(20)).toBe(720);
    expect(formatPickupDurationLabel(180)).toBe('3 jam');
  });

  it('computes Hemat X% price-drop metadata and prioritizes discounted in-stock items only in ALL category default sort', () => {
    const prodNormal = {
      kode_barang: 'P1',
      category_id: 'cat-1',
      nama_barang: 'Gula Normal',
      deskripsi: '',
      harga_satuan: 15000,
      harga_sebelumnya: null,
      stok_tersedia: 10,
      image_url: '',
      is_active: true,
      updated_at: '2026-11-28T00:00:00Z',
    };
    const prodDrop10 = {
      ...prodNormal,
      kode_barang: 'P2',
      nama_barang: 'Beras Hemat 10%',
      harga_satuan: 45000,
      harga_sebelumnya: 50000,
    };
    const prodDrop25 = {
      ...prodNormal,
      kode_barang: 'P3',
      nama_barang: 'Minyak Hemat 25%',
      harga_satuan: 30000,
      harga_sebelumnya: 40000,
    };
    const prodDropOutOfStock = {
      ...prodNormal,
      kode_barang: 'P4',
      nama_barang: 'Biskuit Habis',
      harga_satuan: 8000,
      harga_sebelumnya: 10000,
      stok_tersedia: 0,
    };

    expect(getProductPriceDropMeta(prodDrop25)).toEqual({
      hasPriceDrop: true,
      previousPrice: 40000,
      discountPercent: 25,
      badgeLabel: 'Hemat 25%',
    });
    expect(getProductPriceDropMeta(prodDropOutOfStock).hasPriceDrop).toBe(false);

    // Price drop rule: drop -> save prev, same -> preserve prev, rise -> null, clearFlag -> null
    expect(resolveNextPreviousPrice(prodNormal, 12000)).toBe(15000);
    expect(resolveNextPreviousPrice(prodDrop10, 45000)).toBe(50000);
    expect(resolveNextPreviousPrice(prodDrop10, 48000)).toBeNull();
    expect(resolveNextPreviousPrice(prodDrop10, 45000, true)).toBeNull();

    const items = [prodNormal, prodDrop10, prodDropOutOfStock, prodDrop25];

    // ALL + default + prioritizePriceDrops: P3 (25%), P2 (10%), P1 (normal), P4 (out of stock)
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        sortMode: 'default',
        prioritizePriceDrops: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['P3', 'P2', 'P1', 'P4']);

    // ALL + price-asc (Termurah): pure price ascending while keeping stock>0 above stock=0
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'ALL',
        searchQuery: '',
        sortMode: 'price-asc',
        prioritizePriceDrops: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['P1', 'P3', 'P2', 'P4']);

    // Specific category + default: normal order (price-drop does NOT jump to top)
    expect(
      filterAndSortCatalogProducts(items, {
        selectedCategoryId: 'cat-1',
        searchQuery: '',
        sortMode: 'default',
        prioritizePriceDrops: true,
      }).map((p) => p.kode_barang),
    ).toEqual(['P1', 'P2', 'P3', 'P4']);
  });

  it('provides distinct Editorial Ledger (Opsi 1) queue card styles and white non-clashing pills per order status', () => {
    const statuses = ['PENDING', 'SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN', 'KADALUARSA'] as const;
    const metas = statuses.map((s) => getOrderStatusMeta(s));

    const queueBgSet = new Set(metas.map((m) => m.queueBgClass));
    expect(queueBgSet.size).toBe(5);

    const queueBorderSet = new Set(metas.map((m) => m.queueBorderClass));
    expect(queueBorderSet.size).toBe(5);

    for (const meta of metas) {
      expect(meta.queuePillClass).toContain('bg-paper-white');
      expect(meta.queueBorderClass).toContain('border-l-4');
    }
  });
});
