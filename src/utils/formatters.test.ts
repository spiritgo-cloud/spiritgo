import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildArchiveExcelWorkbook,
  buildArchiveExportRows,
  computePickupExpiryIso,
  detectAdminOrderTransitions,
  detectMemberOrderTransitions,
  filterAndSortCatalogProducts,
  filterArchivedOrders,
  findCartStockIssues,
  formatCartStockIssueSummary,
  formatCountdown,
  formatDateTimeFullWita,
  formatMonthlyOrderCode,
  formatPickupDurationLabel,
  formatRupiah,
  formatWitaPeriodLabel,
  getArchivePeriodOptions,
  getOrderStatusMeta,
  getOrderWitaPeriodYm,
  getProductDetailDescription,
  getProductPriceDropMeta,
  getStockStatusMeta,
  getStoreOpenStatusMeta,
  getWaOutboxStatusMeta,
  groupOrderItemsByCategory,
  isWaBridgeOnline,
  nikToInternalEmail,
  normalizeIndoPhone,
  normalizePickupExpiryMinutes,
  partitionAdminOrdersByWitaMonth,
  resolveNextPreviousPrice,
  resolveUpdatedCartQty,
  sanitizeSpreadsheetCell,
  selectPrimaryWaOutboxByOrder,
  sortAdminOrdersFifo,
  sortCatalogProducts,
  summarizeArchivedOrders,
  summarizeCatalogCategories,
  validateAdminWaNumber,
  validateIndoWaNumber,
  formatAuto62PhoneInput,
  getWaChangeEligibility,
  WA_CHANGE_COOLDOWN_DAYS,
  WA_OUTBOX_PAGE_SIZE,
  filterWaOutboxItems,
  getWitaPeriodOptions,
  getWitaPeriodRangeIso,
  paginateWaOutboxItems,
  summarizeWaOutbox,
  validateCheckoutEligibility,
  validateCheckoutWindow,
  validatePasswordPolicy,
  DEFAULT_INITIAL_PASSWORD,
} from './formatters';
import { Order, Product, WaOutboxItem } from '../types/spiritgo';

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

    // Checkout sebelum jam buka (06:15 WITA, toko buka 08:00 WITA) -> dihitung dari 08:00 + 120m = 10:00
    const preOpenMs = Date.parse('2026-11-28T06:15:00+08:00');
    expect(computePickupExpiryIso(preOpenMs, 120, '17:00', '08:00')).toBe(
      new Date('2026-11-28T10:00:00+08:00').toISOString(),
    );
    // Tetap di-cap oleh jam tutup jika operational < durasi
    expect(computePickupExpiryIso(preOpenMs, 120, '09:00', '08:00')).toBe(
      new Date('2026-11-28T09:00:00+08:00').toISOString(),
    );
  });

  it('normalizes and validates Indonesian WhatsApp numbers and NIK emails', () => {
    expect(normalizeIndoPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeIndoPhone('+62 813 9988 1122')).toBe('6281399881122');
    expect(validateAdminWaNumber('0812-3456-7890')).toEqual({
      valid: true,
      normalized: '6281234567890',
    });
    expect(validateAdminWaNumber('abc-123').valid).toBe(false);
    expect(validateAdminWaNumber('08123').valid).toBe(false);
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
  });

  it('evaluates WA Bridge online heartbeat within 7 minutes and maps outbox white pill badges', () => {
    const nowMs = Date.parse('2026-12-04T09:00:00+08:00');
    expect(
      isWaBridgeOnline(
        {
          connection_state: 'CONNECTED',
          last_heartbeat_at: '2026-12-04T08:55:00+08:00',
        },
        nowMs,
      ),
    ).toBe(true);
    expect(
      isWaBridgeOnline(
        {
          connection_state: 'CONNECTED',
          last_heartbeat_at: '2026-12-04T08:52:00+08:00',
        },
        nowMs,
      ),
    ).toBe(false);
    expect(
      isWaBridgeOnline(
        {
          connection_state: 'WAITING_QR',
          last_heartbeat_at: '2026-12-04T08:59:00+08:00',
        },
        nowMs,
      ),
    ).toBe(false);

    expect(getWaOutboxStatusMeta({ status: 'PENDING' }).label).toBe('WA Antre');
    expect(
      getWaOutboxStatusMeta({ status: 'SENT', sent_at: '2026-12-04T01:05:00Z' }).label,
    ).toMatch(/^WA Terkirim · \d{2}:\d{2}$/);
    const failMeta = getWaOutboxStatusMeta({ status: 'FAILED' });
    expect(failMeta.label).toBe('WA Gagal');
    expect(failMeta.canRetry).toBe(true);
    expect(failMeta.pillClass).toContain('bg-paper-white');
    expect(getWaOutboxStatusMeta({ status: 'SKIPPED' }).canRetry).toBe(false);

    const mkOutbox = (
      id: string,
      order_id: string,
      event_type: WaOutboxItem['event_type'],
      status: WaOutboxItem['status'],
      created_at: string,
    ): WaOutboxItem => ({
      id,
      order_id,
      event_type,
      target_user_id: null,
      target_phone: '6281234567890',
      payload: {},
      status,
      attempts: 0,
      max_attempts: 3,
      scheduled_at: created_at,
      created_at,
    });
    const selected = selectPrimaryWaOutboxByOrder([
      mkOutbox('ob-checkout', 'ord-1', 'CHECKOUT_NOTIFY_ADMIN', 'SENT', '2026-12-04T09:00:00Z'),
      mkOutbox('ob-ready', 'ord-1', 'READY_NOTIFY_MEMBER', 'SKIPPED', '2026-12-04T09:05:00Z'),
      mkOutbox('ob-cancel', 'ord-1', 'CANCELLED_NOTIFY_MEMBER', 'FAILED', '2026-12-04T09:10:00Z'),
    ]);
    expect(selected.get('ord-1')?.id).toBe('ob-cancel');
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

  it('enforces custom Jam Checkout (and falls back to -1h/+30m when unset) with friendly WITA messages', () => {
    const fallbackSettings = {
      is_preorder_open: true,
      opening_time: '08:00',
      closing_time: '17:00',
    };

    const tooEarly = validateCheckoutWindow(
      fallbackSettings,
      Date.parse('2026-11-28T06:59:00+08:00'),
    );
    expect(tooEarly.allowed).toBe(false);
    expect(tooEarly.reason).toBe('BEFORE_OPEN_WINDOW');
    expect(tooEarly.earliestHhmm).toBe('07:00');
    expect(tooEarly.message).toContain('07:00–16:30 WITA');
    expect(tooEarly.message).toContain('07:00 WITA');

    expect(
      validateCheckoutWindow(fallbackSettings, Date.parse('2026-11-28T07:00:00+08:00')).allowed,
    ).toBe(true);
    expect(
      validateCheckoutWindow(fallbackSettings, Date.parse('2026-11-28T16:30:00+08:00')).allowed,
    ).toBe(true);

    const tooLate = validateCheckoutWindow(
      fallbackSettings,
      Date.parse('2026-11-28T16:31:00+08:00'),
    );
    expect(tooLate.allowed).toBe(false);
    expect(tooLate.reason).toBe('AFTER_CLOSE_WINDOW');
    expect(tooLate.latestHhmm).toBe('16:30');
    expect(tooLate.message).toContain('16:30 WITA');
    expect(tooLate.message).toContain('07:00–16:30 WITA');

    const customSettings = {
      is_preorder_open: true,
      opening_time: '08:00',
      closing_time: '17:00',
      checkout_start_time: '05:30',
      checkout_end_time: '21:15',
    };
    expect(
      validateCheckoutWindow(customSettings, Date.parse('2026-11-28T05:29:00+08:00')).allowed,
    ).toBe(false);
    expect(
      validateCheckoutWindow(customSettings, Date.parse('2026-11-28T05:30:00+08:00')).allowed,
    ).toBe(true);
    expect(
      validateCheckoutWindow(customSettings, Date.parse('2026-11-28T21:15:00+08:00')).allowed,
    ).toBe(true);
    expect(
      validateCheckoutWindow(customSettings, Date.parse('2026-11-28T21:16:00+08:00')).allowed,
    ).toBe(false);

    // Operating days holiday guard (2026-11-28 is Saturday dow=6)
    const holidayCheck = validateCheckoutWindow(
      {
        ...customSettings,
        operating_days: [1, 2, 3, 4, 5],
        holiday_message: 'Tutup hari Sabtu & Minggu.',
      },
      Date.parse('2026-11-28T10:00:00+08:00'),
    );
    expect(holidayCheck.allowed).toBe(false);
    expect(holidayCheck.reason).toBe('HOLIDAY');
    expect(holidayCheck.message).toBe('Tutup hari Sabtu & Minggu.');

    // Custom closed message, pickup duration formatting, stock threshold/mode, promo min %, & eligibility
    const closedCheck = validateCheckoutWindow(
      {
        ...customSettings,
        is_preorder_open: false,
        preorder_closed_message: 'Sedang stock opname.',
      },
      Date.parse('2026-11-28T10:00:00+08:00'),
    );
    expect(closedCheck.message).toBe('Sedang stock opname.');

    expect(formatPickupDurationLabel(30)).toBe('30 menit');
    expect(formatPickupDurationLabel(90)).toBe('1 jam 30 menit');

    expect(
      getStockStatusMeta(10, { lowStockThreshold: 12, displayMode: 'safe_status' }).label,
    ).toBe('Sisa 10');
    expect(getStockStatusMeta(20, { lowStockThreshold: 5, displayMode: 'safe_status' }).label).toBe(
      'Tersedia',
    );

    expect(
      getProductPriceDropMeta({ harga_satuan: 9600, harga_sebelumnya: 10000, stok_tersedia: 5 }, 10)
        .hasPriceDrop,
    ).toBe(false);
    expect(
      getProductPriceDropMeta({ harga_satuan: 8500, harga_sebelumnya: 10000, stok_tersedia: 5 }, 10)
        .discountPercent,
    ).toBe(15);

    expect(
      validateCheckoutEligibility(
        { max_active_orders_per_member: 2, min_order_amount: 20000 },
        2,
        50000,
      ).allowed,
    ).toBe(false);
    expect(
      validateCheckoutEligibility(
        { max_active_orders_per_member: 2, min_order_amount: 20000 },
        1,
        15000,
      ).allowed,
    ).toBe(false);
    expect(
      validateCheckoutEligibility(
        { max_active_orders_per_member: 2, min_order_amount: 20000 },
        1,
        25000,
      ).allowed,
    ).toBe(true);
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
      'No. Anggota': '10293',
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

  it('normalizes pickup expiry minutes between 5 and 720 and formats dynamic labels and urgent thresholds', () => {
    expect(normalizePickupExpiryMinutes(120)).toBe(120);
    expect(normalizePickupExpiryMinutes(45)).toBe(45);
    expect(normalizePickupExpiryMinutes(2)).toBe(5);
    expect(normalizePickupExpiryMinutes(999)).toBe(720);
    expect(normalizePickupExpiryMinutes(undefined)).toBe(120);
    expect(formatPickupDurationLabel(15)).toBe('15 menit');
    expect(formatPickupDurationLabel(45)).toBe('45 menit');
    expect(formatPickupDurationLabel(90)).toBe('1 jam 30 menit');
    expect(formatPickupDurationLabel(180)).toBe('3 jam');

    const nowMs = Date.UTC(2026, 4, 15, 2, 0, 0);
    const in10MinIso = new Date(nowMs + 10 * 60_000).toISOString();
    expect(formatCountdown(in10MinIso, nowMs, 30).urgent).toBe(false);
    expect(formatCountdown(in10MinIso, nowMs, 120).urgent).toBe(true);
    const in6MinIso = new Date(nowMs + 6 * 60_000).toISOString();
    expect(formatCountdown(in6MinIso, nowMs, 30).urgent).toBe(true);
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

  it('allows decrementing and clamping overstocked cart items when live stock drops', () => {
    expect(resolveUpdatedCartQty(8, 7, 4)).toEqual({
      nextQty: 4,
      rejected: false,
      clampedToStock: true,
    });
    expect(resolveUpdatedCartQty(8, 7, 0)).toEqual({
      nextQty: 0,
      rejected: false,
      clampedToStock: true,
    });
    expect(resolveUpdatedCartQty(4, 5, 4)).toEqual({
      nextQty: 4,
      rejected: true,
      clampedToStock: false,
    });
    expect(resolveUpdatedCartQty(3, 4, 4)).toEqual({
      nextQty: 4,
      rejected: false,
      clampedToStock: false,
    });

    const prodMap = new Map<string, Product>([
      [
        'P1',
        {
          kode_barang: 'P1',
          category_id: 'cat-1',
          nama_barang: 'Mie Goreng',
          deskripsi: '',
          harga_satuan: 3500,
          stok_tersedia: 4,
          image_url: '',
          is_active: true,
          updated_at: '',
        },
      ],
    ]);
    const issues = findCartStockIssues([{ kode_barang: 'P1', qty: 8 }], prodMap);
    expect(issues).toEqual([
      {
        kode_barang: 'P1',
        nama_barang: 'Mie Goreng',
        requestedQty: 8,
        availableStock: 4,
        isInactive: false,
      },
    ]);
    expect(formatCartStockIssueSummary(issues)).toContain('tersisa 4 pcs');
  });

  it('neutralizes CSV/Excel formula injection payloads on archive export rows', () => {
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('-10+20')).toBe("'-10+20");
    expect(sanitizeSpreadsheetCell('\t=2+2')).toBe("'\t=2+2");
    expect(sanitizeSpreadsheetCell('-')).toBe('-');
    expect(sanitizeSpreadsheetCell('  -  ')).toBe('  -  ');
    expect(sanitizeSpreadsheetCell('Budi Santoso')).toBe('Budi Santoso');
    expect(sanitizeSpreadsheetCell('')).toBe('');

    const dangerousOrder: Order = {
      id: 'ord-sec-1',
      order_code: 'SPG-1200009',
      user_id: 'usr-1',
      member_name: '=HYPERLINK("https://evil.example","Klik")',
      member_nik: undefined,
      total_harga: 15000,
      status: 'SELESAI',
      notes: '@SUM(1,2) titip ambil',
      created_at: '2026-12-04T09:00:00+08:00',
      expires_at: '2026-12-04T13:00:00+08:00',
      ready_at: null,
      completed_at: '2026-12-04T10:00:00+08:00',
      items: [
        {
          id: 'oi-1',
          order_id: 'ord-sec-1',
          kode_barang: 'A1',
          nama_barang_snapshot: '+CMD|calc',
          kategori_snapshot: 'Snack',
          qty: 2,
          harga_saat_pesan: 7500,
        },
      ],
    };

    const [row] = buildArchiveExportRows([dangerousOrder]);
    expect(row['Nama Anggota']).toBe('\'=HYPERLINK("https://evil.example","Klik")');
    expect(row['No. Anggota']).toBe('-');
    expect(row.Catatan).toBe("'@SUM(1,2) titip ambil");
    expect(row['Daftar Barang']).toBe('2x +CMD|calc');
  });

  it('validates strong password policy (min 8 chars, letter + digit + allowed symbol, rejects forbidden chars)', () => {
    expect(DEFAULT_INITIAL_PASSWORD).toBe('Spirit@123');

    expect(validatePasswordPolicy('Spirit@123')).toEqual({
      valid: true,
      password: 'Spirit@123',
      error: null,
    });
    expect(validatePasswordPolicy('  Koperasi#2026  ')).toEqual({
      valid: true,
      password: 'Koperasi#2026',
      error: null,
    });

    // Too short / too long
    expect(validatePasswordPolicy('Abc12!@').valid).toBe(false);
    expect(validatePasswordPolicy('123456').valid).toBe(false);
    expect(validatePasswordPolicy(`Abc1!${'a'.repeat(125)}`).valid).toBe(false);

    // Missing letter / digit / symbol
    expect(validatePasswordPolicy('12345678!').valid).toBe(false);
    expect(validatePasswordPolicy('Abcdefgh!').valid).toBe(false);
    expect(validatePasswordPolicy('Abcdef12').valid).toBe(false);

    // Forbidden characters: space, quotes, slashes, <, >, ;, |, emoji/non-ASCII
    expect(validatePasswordPolicy('Abc 1234!').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!"').valid).toBe(false);
    expect(validatePasswordPolicy("Abc1234!'").valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!`').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!/').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!\\').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!<').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!>').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!;').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!|').valid).toBe(false);
    expect(validatePasswordPolicy('Abc1234!😊').valid).toBe(false);
  });

  it('auto-formats Indonesian WhatsApp input to 62 prefix and computes change eligibility rules', () => {
    expect(formatAuto62PhoneInput('')).toBe('');
    expect(formatAuto62PhoneInput('0')).toBe('62');
    expect(formatAuto62PhoneInput('0812-3456-7890')).toBe('6281234567890');
    expect(formatAuto62PhoneInput('+62 813 9988 1122')).toBe('6281399881122');
    expect(formatAuto62PhoneInput('81234567890')).toBe('6281234567890');
    expect(formatAuto62PhoneInput('6208123456789')).toBe('628123456789');
    expect(formatAuto62PhoneInput('62628123456789')).toBe('628123456789');
    expect(formatAuto62PhoneInput('626208123456789')).toBe('628123456789');
    expect(formatAuto62PhoneInput('00628123456789')).toBe('628123456789');
    expect(formatAuto62PhoneInput('2812345', '62812345')).toBe('62812345');
    expect(formatAuto62PhoneInput('6812345', '62812345')).toBe('62812345');
    expect(formatAuto62PhoneInput('6')).toBe('6');
    expect(formatAuto62PhoneInput('62')).toBe('62');
    expect(formatAuto62PhoneInput('628')).toBe('628');

    expect(validateIndoWaNumber('0812-3456-7890', 'Nomor WhatsApp').valid).toBe(true);
    expect(validateIndoWaNumber('627123456789', 'Nomor WhatsApp').valid).toBe(false);
    expect(validateIndoWaNumber('', 'Nomor WhatsApp').valid).toBe(false);

    const nowMs = Date.parse('2026-12-07T08:00:00Z');
    expect(
      getWaChangeEligibility({
        waUpdatedAt: null,
        activeOrderCount: 0,
        nowMs,
      }),
    ).toMatchObject({ allowed: true, cooldownRemainingDays: 0, hasActiveOrders: false });

    expect(
      getWaChangeEligibility({
        waUpdatedAt: null,
        activeOrderCount: 1,
        nowMs,
      }),
    ).toMatchObject({ allowed: false, hasActiveOrders: true });

    const fiveDaysAgoIso = new Date(nowMs - 5 * 24 * 60 * 60 * 1000).toISOString();
    const blockedCooldown = getWaChangeEligibility({
      waUpdatedAt: fiveDaysAgoIso,
      activeOrderCount: 0,
      nowMs,
    });
    expect(blockedCooldown.allowed).toBe(false);
    expect(blockedCooldown.cooldownRemainingDays).toBe(WA_CHANGE_COOLDOWN_DAYS - 5);
    expect(blockedCooldown.reason).toContain('30 hari');

    const thirtyOneDaysAgoIso = new Date(nowMs - 31 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      getWaChangeEligibility({
        waUpdatedAt: thirtyOneDaysAgoIso,
        activeOrderCount: 0,
        nowMs,
      }).allowed,
    ).toBe(true);
  });

  it('computes WITA period options, ISO bounds, status summaries (all 5 DB statuses), filters, and 30/page pagination', () => {
    const mk = (id: string, status: WaOutboxItem['status'], createdAt: string): WaOutboxItem => ({
      id,
      order_id: `ord-${id}`,
      event_type: 'READY_NOTIFY_MEMBER',
      target_user_id: null,
      target_phone: '6281234567890',
      payload: { order_code: `SPG-${id}` },
      status,
      attempts: 0,
      max_attempts: 3,
      scheduled_at: createdAt,
      created_at: createdAt,
    });

    // 2026-11-30T16:30:00Z = 2026-12-01 00:30 WITA -> must belong to 2026-12
    const boundaryDecItem = mk('dec-boundary', 'PENDING', '2026-11-30T16:30:00Z');
    const decItems: WaOutboxItem[] = [
      boundaryDecItem,
      mk('dec-proc', 'PROCESSING', '2026-12-02T01:00:00Z'),
      mk('dec-sent', 'SENT', '2026-12-03T01:00:00Z'),
      mk('dec-fail', 'FAILED', '2026-12-04T01:00:00Z'),
      mk('dec-skip', 'SKIPPED', '2026-12-05T01:00:00Z'),
    ];
    const novItems: WaOutboxItem[] = Array.from({ length: 35 }, (_, idx) =>
      mk(
        `nov-${String(idx + 1).padStart(2, '0')}`,
        idx % 2 === 0 ? 'SENT' : 'FAILED',
        `2026-11-${String((idx % 28) + 1).padStart(2, '0')}T02:00:00Z`,
      ),
    );
    const allItems = [...decItems, ...novItems];

    const periods = getWitaPeriodOptions(allItems);
    expect(periods.years).toEqual(['2026']);
    expect(periods.monthsByYear['2026']).toEqual(['12', '11']);
    expect(periods.defaultYear).toBe('2026');
    expect(periods.defaultMonth).toBe('12');

    expect(getWitaPeriodRangeIso('2026', '12')).toEqual({
      startIso: '2026-12-01T00:00:00+08:00',
      endIso: '2027-01-01T00:00:00+08:00',
    });
    expect(getWitaPeriodRangeIso('2026', 'ALL')).toEqual({
      startIso: '2026-01-01T00:00:00+08:00',
      endIso: '2027-01-01T00:00:00+08:00',
    });
    expect(getWitaPeriodRangeIso('invalid', '12')).toBeNull();

    const decAll = filterWaOutboxItems(allItems, {
      year: '2026',
      month: '12',
      statusTab: 'ALL',
    });
    expect(decAll.map((i) => i.id)).toEqual([
      'dec-skip',
      'dec-fail',
      'dec-sent',
      'dec-proc',
      'dec-boundary',
    ]);
    expect(summarizeWaOutbox(decAll)).toEqual({
      all: 5,
      queued: 2,
      sent: 1,
      failed: 1,
      skipped: 1,
    });

    expect(
      filterWaOutboxItems(allItems, { year: '2026', month: '12', statusTab: 'QUEUED' }).map(
        (i) => i.id,
      ),
    ).toEqual(['dec-proc', 'dec-boundary']);
    expect(
      filterWaOutboxItems(allItems, { year: '2026', month: '12', statusTab: 'SKIPPED' }).map(
        (i) => i.id,
      ),
    ).toEqual(['dec-skip']);

    // 30 items per page pagination
    expect(WA_OUTBOX_PAGE_SIZE).toBe(30);
    const novAll = filterWaOutboxItems(allItems, {
      year: '2026',
      month: '11',
      statusTab: 'ALL',
    });
    const page1 = paginateWaOutboxItems(novAll, 1, WA_OUTBOX_PAGE_SIZE);
    expect(page1.items).toHaveLength(30);
    expect(page1.totalCount).toBe(35);
    expect(page1.totalPages).toBe(2);
    expect(page1.page).toBe(1);

    const page2 = paginateWaOutboxItems(novAll, 2, WA_OUTBOX_PAGE_SIZE);
    expect(page2.items).toHaveLength(5);
    expect(page2.page).toBe(2);
  });
});
