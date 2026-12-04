import { describe, expect, it } from 'vitest';
import {
  createDemoSimulationState,
  createInitialSimulationState,
  simCheckoutOrder,
  simClearCatalogAndTransactions,
  simClearSelectedData,
  simClearTransactionsOnly,
  simExpireOverdueOrders,
  simRequestWaBridgeLogout,
  simRetryWaOutboxItem,
  simUpdateOrderStatus,
  simUpsertPosStock,
  simVerifyUserPassword,
  stripPassword,
} from './localSimulationAdapter';
import { OFFICIAL_POS_CATEGORIES, upgradeLegacyCategoryOrder } from '../utils/officialCategories';
import { isCustomProductImageUrl } from '../utils/databaseCleanup';

describe('localSimulationAdapter transactional integrity', () => {
  it('starts clean by default with 0 products and 0 transactions and clears catalog/orders on demand', () => {
    const clean = createInitialSimulationState();
    expect(clean.products).toHaveLength(0);
    expect(clean.orders).toHaveLength(0);
    expect(clean.stockImports).toHaveLength(0);
    expect(clean.orderSeq).toBe(1);
    expect(clean.users.length).toBeGreaterThanOrEqual(3);
    expect(clean.categories).toHaveLength(17);

    const demo = createDemoSimulationState();
    expect(demo.products.length).toBeGreaterThan(0);
    expect(demo.orders.length).toBeGreaterThan(0);

    const cleared = simClearCatalogAndTransactions(demo);
    expect(cleared.products).toHaveLength(0);
    expect(cleared.orders).toHaveLength(0);
    expect(cleared.stockImports).toHaveLength(demo.stockImports.length);
    expect(cleared.orderSeq).toBe(1);
    expect(cleared.users).toHaveLength(demo.users.length);
    expect(cleared.categories).toHaveLength(demo.categories.length);
  });

  it('deducts stock atomically on checkout and restores on cancel', () => {
    const septMs = Date.parse('2026-09-15T10:00:00+07:00');
    const state0 = createDemoSimulationState(septMs);
    const member = stripPassword(state0.users[0]);
    const targetProd = state0.products.find((p) => p.kode_barang === 'SMB-001')!;
    const initialStock = targetProd.stok_tersedia;

    const { state: state1, order } = simCheckoutOrder(
      state0,
      member,
      [{ kode_barang: 'SMB-001', qty: 3 }],
      'Ambil jam 12',
      septMs,
    );
    expect(order.order_code).toBe('SPG-0900003');
    expect(order.status).toBe('PENDING');
    expect(state1.products.find((p) => p.kode_barang === 'SMB-001')?.stok_tersedia).toBe(
      initialStock - 3,
    );

    const { state: state2, order: cancelled } = simUpdateOrderStatus(
      state1,
      order.id,
      'DIBATALKAN',
      member,
      septMs + 60_000,
    );
    expect(cancelled.status).toBe('DIBATALKAN');
    expect(state2.products.find((p) => p.kode_barang === 'SMB-001')?.stok_tersedia).toBe(
      initialStock,
    );
  });

  it('resets order sequence automatically to 00001 at the start of a new month', () => {
    const septEndMs = Date.parse('2026-09-30T15:00:00+08:00');
    const octStartMs = Date.parse('2026-10-01T08:05:00+08:00');

    const state0 = createDemoSimulationState(septEndMs);
    const member = stripPassword(state0.users[0]);

    const { state: state1, order: septOrder } = simCheckoutOrder(
      state0,
      member,
      [{ kode_barang: 'SMB-001', qty: 1 }],
      '',
      septEndMs,
    );
    expect(septOrder.order_code).toBe('SPG-0900003');

    const { state: state2, order: octOrder1 } = simCheckoutOrder(
      state1,
      member,
      [{ kode_barang: 'SMB-001', qty: 1 }],
      '',
      octStartMs,
    );
    expect(octOrder1.order_code).toBe('SPG-1000001');
    expect(octOrder1.id).not.toBe(septOrder.id);

    const { order: octOrder2 } = simCheckoutOrder(
      state2,
      member,
      [{ kode_barang: 'SMB-001', qty: 1 }],
      '',
      octStartMs + 5_000,
    );
    expect(octOrder2.order_code).toBe('SPG-1000002');
  });

  it('allows custom pre-open checkout window and anchors pickup expiry at opening_time', () => {
    const preOpenMs = Date.parse('2026-11-28T06:15:00+08:00');
    const state0 = createDemoSimulationState(preOpenMs);
    state0.settings.opening_time = '08:00';
    state0.settings.closing_time = '17:00';
    state0.settings.checkout_start_time = '06:00';
    state0.settings.checkout_end_time = '16:30';
    state0.settings.pickup_expiry_minutes = 120;
    const member = stripPassword(state0.users[0]);

    const { order } = simCheckoutOrder(
      state0,
      member,
      [{ kode_barang: 'SMB-001', qty: 1 }],
      '',
      preOpenMs,
    );
    expect(order.expires_at).toBe(new Date('2026-11-28T10:00:00+08:00').toISOString());
  });

  it('prevents overselling when stock is insufficient', () => {
    const openMorningMs = Date.parse('2026-11-28T10:00:00+08:00');
    const state0 = createDemoSimulationState(openMorningMs);
    const member = stripPassword(state0.users[0]);
    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'MNM-003', qty: 1 }], '', openMorningMs),
    ).toThrow(/habis/i);
  });

  it('expires overdue orders and restores their stock', () => {
    const state0 = createDemoSimulationState();
    const prodBefore = state0.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia;
    const futureMs = new Date(state0.orders[0].expires_at).getTime() + 60_000;

    const { state: afterExpire, expiredCount } = simExpireOverdueOrders(state0, futureMs);
    expect(expiredCount).toBe(2);
    expect(afterExpire.orders[0].status).toBe('KADALUARSA');
    expect(afterExpire.products.find((p) => p.kode_barang === 'SMB-001')?.stok_tersedia).toBe(
      prodBefore + 2,
    );
  });

  it('upserts existing and inserts new products from POS import', () => {
    const state0 = createDemoSimulationState();
    const admin = stripPassword(state0.users.find((u) => u.role === 'admin')!);
    const {
      state: state1,
      updated,
      inserted,
    } = simUpsertPosStock(
      state0,
      [
        {
          kode_barang: 'SMB-001',
          nama_barang: 'Minyak Goreng Bimoli 2L',
          kategori: 'Sembako',
          harga_satuan: 36000,
          stok_akhir: 50,
        },
        {
          kode_barang: 'BRU-999',
          nama_barang: 'Susu UHT 1L',
          kategori: '',
          harga_satuan: 19500,
          stok_akhir: 12,
        },
      ],
      'pos_sore.xlsx',
      admin,
    );

    expect(updated).toBe(1);
    expect(inserted).toBe(1);
    expect(state1.products.find((p) => p.kode_barang === 'SMB-001')?.stok_tersedia).toBe(50);
    expect(state1.products.find((p) => p.kode_barang === 'BRU-999')).toBeTruthy();
  });

  // Seam A: Checkout & Order Status Guards
  it('rejects non-integer, NaN, closed-store, out-of-window, and deactivated-member checkouts', () => {
    const openMorningMs = Date.parse('2026-11-28T10:00:00+08:00');
    const state0 = createDemoSimulationState(openMorningMs);
    const member = stripPassword(state0.users[0]);

    expect(() =>
      simCheckoutOrder(
        state0,
        member,
        [{ kode_barang: 'SMB-001', qty: Number.NaN }],
        '',
        openMorningMs,
      ),
    ).toThrow(/jumlah item/i);

    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'SMB-001', qty: 1.5 }], '', openMorningMs),
    ).toThrow(/jumlah item/i);

    const closedState = {
      ...state0,
      settings: { ...state0.settings, is_preorder_open: false },
    };
    expect(() =>
      simCheckoutOrder(
        closedState,
        member,
        [{ kode_barang: 'SMB-001', qty: 1 }],
        '',
        openMorningMs,
      ),
    ).toThrow(/ditutup/i);

    // Before 07:00 WITA (1h before 08:00 open) & after 16:30 WITA (30m before 17:00 close)
    const tooEarlyMs = Date.parse('2026-11-28T06:30:00+08:00');
    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'SMB-001', qty: 1 }], '', tooEarlyMs),
    ).toThrow(/07:00 WITA/i);

    const tooLateMs = Date.parse('2026-11-28T16:40:00+08:00');
    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'SMB-001', qty: 1 }], '', tooLateMs),
    ).toThrow(/16:30 WITA/i);

    const inactiveMember = { ...member, is_active: false };
    expect(() =>
      simCheckoutOrder(
        state0,
        inactiveMember,
        [{ kode_barang: 'SMB-001', qty: 1 }],
        '',
        openMorningMs,
      ),
    ).toThrow(/dinonaktifkan/i);
  });

  it('enforces order role permissions and blocks double stock restoration on final statuses', () => {
    const state0 = createDemoSimulationState();
    const budi = stripPassword(state0.users[0]);
    const rina = stripPassword(state0.users[1]);
    const admin = stripPassword(state0.users.find((u) => u.role === 'admin')!);

    const budiPending = state0.orders.find((o) => o.user_id === budi.id && o.status === 'PENDING')!;
    const rinaReady = state0.orders.find(
      (o) => o.user_id === rina.id && o.status === 'SIAP_DIAMBIL',
    )!;

    // Budi cannot cancel Rina's order or advance status to SIAP_DIAMBIL/SELESAI
    expect(() => simUpdateOrderStatus(state0, rinaReady.id, 'DIBATALKAN', budi)).toThrow(
      /ditolak/i,
    );
    expect(() => simUpdateOrderStatus(state0, budiPending.id, 'SIAP_DIAMBIL', budi)).toThrow();
    expect(() => simUpdateOrderStatus(state0, budiPending.id, 'SELESAI', budi)).toThrow();

    // Even owner cannot cancel once Kasir marked order SIAP_DIAMBIL
    expect(() => simUpdateOrderStatus(state0, rinaReady.id, 'DIBATALKAN', rina)).toThrow(
      /Menunggu/i,
    );

    // Admin cancels Budi's pending order once -> restores stock; second cancel must fail without restoring again
    const stockBefore = state0.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia;
    const { state: afterCancel } = simUpdateOrderStatus(
      state0,
      budiPending.id,
      'DIBATALKAN',
      admin,
    );
    const stockAfterFirstCancel = afterCancel.products.find(
      (p) => p.kode_barang === 'SMB-001',
    )!.stok_tersedia;
    expect(stockAfterFirstCancel).toBe(stockBefore + 2);

    expect(() => simUpdateOrderStatus(afterCancel, budiPending.id, 'DIBATALKAN', admin)).toThrow(
      /final/i,
    );
  });

  it('enqueues idempotent WA outbox items on checkout/ready, skips on final status, and retries failed items cleanly', () => {
    const t0 = Date.parse('2026-11-28T09:00:00+08:00');
    const state0 = createDemoSimulationState(t0);
    const budi = stripPassword(state0.users[0]);
    const kasir = stripPassword(state0.users.find((u) => u.role === 'kasir')!);

    // Checkout creates CHECKOUT_NOTIFY_ADMIN PENDING item
    const { state: state1, order } = simCheckoutOrder(
      state0,
      budi,
      [{ kode_barang: 'SMB-001', qty: 1 }],
      'Tolong siapkan',
      t0 + 60_000,
    );
    const checkoutOutbox = state1.waOutbox.find(
      (q) => q.order_id === order.id && q.event_type === 'CHECKOUT_NOTIFY_ADMIN',
    );
    expect(checkoutOutbox).toBeDefined();
    expect(checkoutOutbox?.status).toBe('PENDING');
    expect(checkoutOutbox?.target_phone).toBe(state1.settings.admin_wa_number);

    // Ready creates READY_NOTIFY_MEMBER item
    const { state: state2 } = simUpdateOrderStatus(
      state1,
      order.id,
      'SIAP_DIAMBIL',
      kasir,
      t0 + 120_000,
    );
    const readyOutbox = state2.waOutbox.find(
      (q) => q.order_id === order.id && q.event_type === 'READY_NOTIFY_MEMBER',
    )!;
    expect(readyOutbox.status).toBe('PENDING');
    expect(readyOutbox.target_phone).toBe(budi.no_wa);

    // Simulate failed item & retry resets attempts=0 and refreshes phone
    readyOutbox.status = 'FAILED';
    readyOutbox.attempts = 3;
    readyOutbox.last_error = 'Timeout jaringan';
    const retried = simRetryWaOutboxItem(state2, readyOutbox.id, kasir, t0 + 180_000);
    const updatedRetry = retried.state.waOutbox.find((q) => q.id === readyOutbox.id)!;
    expect(updatedRetry.status).toBe('PENDING');
    expect(updatedRetry.attempts).toBe(0);
    expect(updatedRetry.last_error).toBeNull();

    // Finalizing order skips remaining PENDING outbox items
    const { state: stateDone } = simUpdateOrderStatus(
      retried.state,
      order.id,
      'SELESAI',
      kasir,
      t0 + 240_000,
    );
    expect(stateDone.waOutbox.find((q) => q.id === readyOutbox.id)?.status).toBe('SKIPPED');
    expect(stateDone.waOutbox.find((q) => q.id === checkoutOutbox?.id)?.status).toBe('SKIPPED');

    // Request logout marks command='LOGOUT'
    const loggedOut = simRequestWaBridgeLogout(stateDone, kasir, t0 + 300_000);
    expect(loggedOut.bridgeStatus.command).toBe('LOGOUT');
  });

  it('orders the 6 core household/food categories first and upgrades legacy alphabetical lists', () => {
    const clean = createInitialSimulationState();
    expect(clean.categories.slice(0, 6).map((c) => c.nama_kategori)).toEqual([
      'Sembako & Bumbu',
      'Susu, Kopi & Sirup',
      'Mie Instan & Bihun',
      'Kebersihan & Cuci Rumah Tangga',
      'Perawatan Tubuh & Rambut',
      'Perawatan Wajah & Kosmetik',
    ]);

    const legacyAlphabetical = [...OFFICIAL_POS_CATEGORIES]
      .sort((a, b) => a.nama_kategori.localeCompare(b.nama_kategori))
      .map((c, idx) => ({ ...c, urutan: idx + 1 }));
    // Move Lainnya to 17 like old seed 005
    const lainnyaIdx = legacyAlphabetical.findIndex((c) => c.nama_kategori === 'Lainnya');
    const [lainnya] = legacyAlphabetical.splice(lainnyaIdx, 1);
    legacyAlphabetical.push(lainnya);
    const oldSeed = legacyAlphabetical.map((c, idx) => ({ ...c, urutan: idx + 1 }));

    const upgraded = upgradeLegacyCategoryOrder(oldSeed);
    expect(upgraded.changed).toBe(true);
    expect(upgraded.categories.slice(0, 6).map((c) => c.nama_kategori)).toEqual([
      'Sembako & Bumbu',
      'Susu, Kopi & Sirup',
      'Mie Instan & Bihun',
      'Kebersihan & Cuci Rumah Tangga',
      'Perawatan Tubuh & Rambut',
      'Perawatan Wajah & Kosmetik',
    ]);
  });

  it('deletes order transactions, restores active order stocks, resets queue counter to 1, and selectively cleans attributes', () => {
    const demo = createDemoSimulationState();
    const admin = demo.users.find((u) => u.role === 'admin')!;
    expect(simVerifyUserPassword(demo, admin.id, 'wrong')).toBe(false);
    expect(simVerifyUserPassword(demo, admin.id, admin.password)).toBe(true);

    const sbkBefore = demo.products.find((p) => p.kode_barang === 'SBK-001')!.stok_tersedia;
    const smbBefore = demo.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia;
    const prodCountBefore = demo.products.length;
    const importsBefore = demo.stockImports.length;

    const cleared = simClearTransactionsOnly(demo);
    expect(cleared.orders).toHaveLength(0);
    expect(cleared.waOutbox).toHaveLength(0);
    expect(cleared.products).toHaveLength(prodCountBefore);
    expect(cleared.stockImports).toHaveLength(importsBefore);
    expect(cleared.orderSeq).toBe(1);
    expect(cleared.products.find((p) => p.kode_barang === 'SBK-001')!.stok_tersedia).toBe(
      sbkBefore + 1,
    );
    expect(cleared.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia).toBe(
      smbBefore + 2,
    );

    // Light selective cleanup clears only targeted attributes/logs without touching orders or catalog
    const seeded = createDemoSimulationState();
    seeded.users[0].wa_jid = '6281298765432@s.whatsapp.net';
    seeded.products[0].harga_sebelumnya = seeded.products[0].harga_satuan + 5000;
    seeded.products[0].image_url = 'data:image/jpeg;base64,/9j/4AAQ';
    seeded.activityLogs.push({
      id: 'log-1',
      actor_id: admin.id,
      actor_nik: admin.nik,
      actor_name: admin.nama_lengkap,
      actor_role: 'admin',
      category: 'SETTINGS',
      action: 'TEST',
      target_id: '1',
      summary: 'Log uji coba',
      created_at: new Date().toISOString(),
    });

    const selective = simClearSelectedData(seeded, {
      clearWaOutbox: false,
      clearActivityLogs: true,
      clearStockImports: true,
      clearWaJidCache: true,
      clearPriceDrops: true,
      clearProductPhotos: true,
      clearTransactions: false,
      clearProducts: false,
    });
    expect(selective.orders).toHaveLength(seeded.orders.length);
    expect(selective.products).toHaveLength(seeded.products.length);
    expect(selective.stockImports).toHaveLength(0);
    expect(selective.activityLogs).toHaveLength(0);
    expect(selective.users[0].wa_jid).toBeNull();
    expect(selective.products[0].harga_sebelumnya).toBeNull();
    expect(isCustomProductImageUrl(selective.products[0].image_url)).toBe(false);
  });

  it('enforces max_active_orders_per_member, min_order_amount, and optional WA cancel/expire triggers', () => {
    const morningMs = Date.parse('2026-11-28T10:00:00+08:00');
    const state0 = createDemoSimulationState(morningMs);
    const member = stripPassword(state0.users[0]); // Budi already has active orders in demo state
    const admin = stripPassword(state0.users.find((u) => u.role === 'admin')!);

    state0.settings.max_active_orders_per_member = 1;
    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'SMB-001', qty: 1 }], '', morningMs),
    ).toThrow(/pesanan aktif/i);

    state0.settings.max_active_orders_per_member = 0;
    state0.settings.min_order_amount = 100000;
    expect(() =>
      simCheckoutOrder(state0, member, [{ kode_barang: 'SMB-001', qty: 1 }], '', morningMs),
    ).toThrow(/Minimal total belanja/i);

    state0.settings.min_order_amount = 0;
    state0.settings.wa_auto_cancelled_member = true;
    state0.settings.wa_auto_expired_member = true;

    const pendingOrder = state0.orders.find((o) => o.status === 'PENDING')!;
    const { state: afterCancel } = simUpdateOrderStatus(
      state0,
      pendingOrder.id,
      'DIBATALKAN',
      admin,
      morningMs,
    );
    expect(
      afterCancel.waOutbox.some(
        (q) => q.order_id === pendingOrder.id && q.event_type === 'CANCELLED_NOTIFY_MEMBER',
      ),
    ).toBe(true);

    const readyOrder = afterCancel.orders.find((o) => o.status === 'SIAP_DIAMBIL')!;
    const futureMs = new Date(readyOrder.expires_at).getTime() + 60_000;
    const { state: afterExpire } = simExpireOverdueOrders(afterCancel, futureMs);
    expect(
      afterExpire.waOutbox.some(
        (q) => q.order_id === readyOrder.id && q.event_type === 'EXPIRED_NOTIFY_MEMBER',
      ),
    ).toBe(true);
  });
});
