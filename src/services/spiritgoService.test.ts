import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoSimulationState, loadSimState, saveSimState } from './localSimulationAdapter';
import {
  bulkAssignCategory,
  changeOwnPassword,
  completeOwnWhatsapp,
  clearCatalogAndTransactions,
  clearSelectedDatabaseData,
  clearTransactionsOnly,
  createMember,
  deleteCategory,
  fetchBootstrapData,
  fetchWaOutboxLogs,
  getCurrentSessionUser,
  loginWithNik,
  logoutUser,
  moveCategoryPosition,
  recordActivityLog,
  reorderCategory,
  requestWaBridgeLogout,
  resetMemberPassword,
  retryWaOutboxItem,
  saveCategory,
  toggleMemberActive,
  updateMember,
  updateOwnWhatsapp,
  updateStoreSettings,
} from './spiritgoService';

describe('spiritgoService auth, member & category boundaries', () => {
  beforeEach(() => {
    saveSimState(createDemoSimulationState());
  });
  it('logs in with trimmed NIK, validates PIN changes, and revokes session when deactivated', async () => {
    const budi = await loginWithNik(' 10293 ', '123456');
    expect(budi.nik).toBe('10293');
    expect((await getCurrentSessionUser())?.id).toBe(budi.id);

    await expect(changeOwnPassword('123', budi.id, '123456')).rejects.toThrow(/minimal 8/i);
    await expect(changeOwnPassword('Abcdef12', budi.id, '123456')).rejects.toThrow(/simbol/i);
    await expect(changeOwnPassword('Abc 1234!', budi.id, '123456')).rejects.toThrow(
      /terlarang|spasi/i,
    );
    await expect(changeOwnPassword('Spirit@99', budi.id, '')).rejects.toThrow(/saat ini/i);
    await expect(changeOwnPassword('Spirit@99', budi.id, 'salah99')).rejects.toThrow(/salah/i);
    await expect(changeOwnPassword(`Abc1!${'a'.repeat(125)}`, budi.id, '123456')).rejects.toThrow(
      /128/i,
    );
    await changeOwnPassword('Spirit@99', budi.id, '123456');
    await logoutUser();
    expect(await getCurrentSessionUser()).toBeNull();

    await expect(loginWithNik('10293', '123456')).rejects.toThrow(/salah/i);
    await loginWithNik('10293', 'Spirit@99');

    // Admin deactivates Budi -> session & future login must be rejected
    await toggleMemberActive(budi.id, false);
    expect(await getCurrentSessionUser()).toBeNull();
    await expect(loginWithNik('10293', 'Spirit@99')).rejects.toThrow(/dinonaktifkan/i);
  });

  it('validates createMember and resetMemberPassword boundaries', async () => {
    await expect(
      createMember({
        nik: '   ',
        nama_lengkap: 'Karyawan Baru',
        no_wa: '0811223344',
        role: 'anggota',
        password: 'Password@1',
      }),
    ).rejects.toThrow(/Nomor Anggota/i);

    await expect(
      createMember({
        nik: '10999',
        nama_lengkap: '   ',
        no_wa: '0811223344',
        role: 'anggota',
        password: 'Password@1',
      }),
    ).rejects.toThrow(/nama/i);

    await expect(
      createMember({
        nik: '10999',
        nama_lengkap: 'Karyawan Baru',
        no_wa: '0811223344',
        role: 'anggota',
        password: '123',
      }),
    ).rejects.toThrow(/minimal 8/i);

    await expect(
      createMember({
        nik: '10999',
        nama_lengkap: 'Karyawan Baru',
        no_wa: '0811223344',
        role: 'anggota',
        password: 'Password1<',
      }),
    ).rejects.toThrow(/terlarang/i);

    await expect(
      createMember({
        nik: '10293',
        nama_lengkap: 'Duplikat',
        no_wa: '',
        role: 'anggota',
        password: 'Password@1',
      }),
    ).rejects.toThrow(/terdaftar/i);

    await createMember({
      nik: '10999',
      nama_lengkap: 'Andi Pratama',
      no_wa: '0811223344',
      role: 'anggota',
      password: 'Password@1',
    });

    const created = await loginWithNik('10999', 'Password@1');
    await expect(resetMemberPassword(created.id, '123')).rejects.toThrow(/minimal 8/i);
    await expect(resetMemberPassword(created.id, 'Baru1234')).rejects.toThrow(/simbol/i);
    await resetMemberPassword(created.id, 'Baru@1234');
    await expect(loginWithNik('10999', 'Baru@1234')).resolves.toMatchObject({ nik: '10999' });

    // Edit member profile & NIK uniqueness + self-demotion guard
    const kasir = await loginWithNik('90001', 'admin123');
    await expect(
      updateMember(
        {
          userId: created.id,
          nik: '10293', // duplicate of Budi
          nama_lengkap: 'Andi Duplikat',
          no_wa: '0811223344',
          role: 'anggota',
        },
        kasir,
      ),
    ).rejects.toThrow(/sudah dipakai/i);

    await expect(
      updateMember(
        {
          userId: kasir.id,
          nik: '90001',
          nama_lengkap: kasir.nama_lengkap,
          no_wa: kasir.no_wa,
          role: 'anggota',
        },
        kasir,
      ),
    ).rejects.toThrow(/akun sendiri/i);

    await expect(toggleMemberActive(kasir.id, false, kasir)).rejects.toThrow(/akun sendiri/i);

    await updateMember(
      {
        userId: created.id,
        nik: '10998',
        nama_lengkap: 'Andi Wijaya',
        no_wa: '6281122334455',
        role: 'admin',
      },
      kasir,
    );
    await expect(loginWithNik('10998', 'Baru@1234')).resolves.toMatchObject({
      nama_lengkap: 'Andi Wijaya',
      role: 'admin',
      no_wa: '6281122334455',
    });
  });

  it('protects in-use categories, reorders even with duplicate urutan, and bulk assigns products', async () => {
    const admin = await loginWithNik('90001', 'admin123');
    const boot0 = await fetchBootstrapData(admin);

    // Cannot delete category that has products
    await expect(deleteCategory(boot0.categories[0].id)).rejects.toThrow(/dipakai/i);

    // Create two categories with identical urutan = 50 (simulating POS auto-created categories)
    await saveCategory({
      nama_kategori: 'Beku A',
      icon_name: 'Package',
      accent_color: '#00a9dd',
      urutan: 50,
    });
    await saveCategory({
      nama_kategori: 'Beku B',
      icon_name: 'Package',
      accent_color: '#5856de',
      urutan: 50,
    });

    const boot1 = await fetchBootstrapData(admin);
    const bekuA = boot1.categories.find((c) => c.nama_kategori === 'Beku A')!;
    const bekuB = boot1.categories.find((c) => c.nama_kategori === 'Beku B')!;

    await reorderCategory(bekuB.id, 'up');
    const boot2 = await fetchBootstrapData(admin);
    const idxA = boot2.categories.findIndex((c) => c.id === bekuA.id);
    const idxB = boot2.categories.findIndex((c) => c.id === bekuB.id);
    expect(idxB).toBeLessThan(idxA);

    // Bulk assign a product to Beku B -> Beku B becomes non-empty; Beku A can still be deleted
    await bulkAssignCategory(['ATK-001'], bekuB.id);
    await expect(deleteCategory(bekuB.id)).rejects.toThrow(/dipakai/i);
    await deleteCategory(bekuA.id);

    const boot3 = await fetchBootstrapData(admin);
    expect(boot3.categories.some((c) => c.id === bekuA.id)).toBe(false);
    expect(boot3.products.find((p) => p.kode_barang === 'ATK-001')?.category_id).toBe(bekuB.id);

    // Non-admin cannot clear database; all cleanup paths require password and double-verification for critical targets
    const budi = await loginWithNik('10293', '123456');
    await expect(clearCatalogAndTransactions(budi, '123456', 'HAPUS SEMUA PRODUK')).rejects.toThrow(
      /admin/i,
    );
    await expect(clearTransactionsOnly(admin, 'wrong-pass', 'HAPUS TRANSAKSI')).rejects.toThrow(
      /salah/i,
    );
    await expect(clearTransactionsOnly(admin, 'admin123', 'SALAH')).rejects.toThrow(
      /HAPUS TRANSAKSI/,
    );
    await expect(clearCatalogAndTransactions(admin, 'admin123', 'HAPUS TRANSAKSI')).rejects.toThrow(
      /HAPUS SEMUA PRODUK/,
    );

    // Light cleanup clears waOutbox, activityLogs, stockImports, wa_jid, priceDrops, and custom photos independently with password only
    const beforeLight = loadSimState();
    beforeLight.users[0].wa_jid = '6281298765432@s.whatsapp.net';
    beforeLight.products[0].harga_sebelumnya = beforeLight.products[0].harga_satuan + 5000;
    beforeLight.products[0].image_url = 'data:image/jpeg;base64,/9j/4AAQ';
    beforeLight.activityLogs.push({
      id: 'log-svc-1',
      actor_id: admin.id,
      actor_nik: admin.nik,
      actor_name: admin.nama_lengkap,
      actor_role: 'admin',
      category: 'SETTINGS',
      action: 'TEST',
      target_id: '1',
      summary: 'Log uji service',
      created_at: new Date().toISOString(),
    });
    saveSimState(beforeLight);

    await clearSelectedDatabaseData(admin, 'admin123', {
      clearWaOutbox: true,
      clearActivityLogs: true,
      clearStockImports: true,
      clearWaJidCache: true,
      clearPriceDrops: true,
      clearProductPhotos: true,
      clearTransactions: false,
      clearProducts: false,
    });
    const afterLightClear = await fetchBootstrapData(admin);
    expect(afterLightClear.waOutbox).toHaveLength(0);
    expect(afterLightClear.activityLogs).toHaveLength(0);
    expect(afterLightClear.stockImports).toHaveLength(0);
    expect(afterLightClear.users[0].wa_jid).toBeNull();
    expect(afterLightClear.products[0].harga_sebelumnya).toBeNull();
    expect(afterLightClear.products.length).toBeGreaterThan(0);
    expect(afterLightClear.orders.length).toBeGreaterThan(0);

    await clearCatalogAndTransactions(admin, 'admin123', 'HAPUS SEMUA PRODUK');
    const bootCleared = await fetchBootstrapData(admin);
    expect(bootCleared.products).toHaveLength(0);
    expect(bootCleared.orders).toHaveLength(0);
    expect(bootCleared.categories.length).toBeGreaterThan(0);
  });

  it('moves category directly to target position 1..N and normalizes duplicate urutan values', async () => {
    const admin = await loginWithNik('90001', 'admin123');

    await saveCategory({
      nama_kategori: 'Kategori Duplikat A',
      icon_name: 'Package',
      accent_color: '#00a9dd',
      urutan: 50,
    });
    await saveCategory({
      nama_kategori: 'Kategori Duplikat B',
      icon_name: 'Package',
      accent_color: '#5856de',
      urutan: 50,
    });

    const bootBefore = await fetchBootstrapData(admin);
    const total = bootBefore.categories.length;
    const dupB = bootBefore.categories.find((c) => c.nama_kategori === 'Kategori Duplikat B')!;
    const firstBefore = bootBefore.categories[0];

    // Move last/duplicate category directly to position 1
    await moveCategoryPosition(dupB.id, 1);

    const bootAfterTop = await fetchBootstrapData(admin);
    expect(bootAfterTop.categories[0].id).toBe(dupB.id);
    expect(bootAfterTop.categories[1].id).toBe(firstBefore.id);
    expect(bootAfterTop.categories.map((c) => c.urutan)).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );

    // Clamp out-of-range target positions cleanly (e.g. 999 -> last position N)
    await moveCategoryPosition(dupB.id, 999);
    const bootAfterBottom = await fetchBootstrapData(admin);
    expect(bootAfterBottom.categories[total - 1].id).toBe(dupB.id);
    expect(bootAfterBottom.categories.map((c) => c.urutan)).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );
  });

  it('restricts database reset and Admin/other-Kasir account changes from Kasir while keeping Kasir visibility to self + anggota and logging staff', async () => {
    const budi = await loginWithNik('10293', '123456');
    const admin = await loginWithNik('90001', 'admin123');
    await createMember(
      {
        nik: '90003',
        nama_lengkap: 'Kasir Dua',
        no_wa: '081211112222',
        role: 'kasir',
        password: 'Password@1',
      },
      admin,
    );

    const kasir = await loginWithNik('90002', 'kasir123');

    await expect(
      clearCatalogAndTransactions(kasir, 'kasir123', 'HAPUS SEMUA PRODUK'),
    ).rejects.toThrow(/Hanya Admin/i);
    await expect(
      createMember(
        {
          nik: '90099',
          nama_lengkap: 'Admin Illegal',
          no_wa: '08120000',
          role: 'admin',
          password: 'Password@1',
        },
        kasir,
      ),
    ).rejects.toThrow(/hanya dapat membuat akun dengan peran Anggota/i);
    await expect(
      createMember(
        {
          nik: '90098',
          nama_lengkap: 'Kasir Illegal',
          no_wa: '08120000',
          role: 'kasir',
          password: 'Password@1',
        },
        kasir,
      ),
    ).rejects.toThrow(/hanya dapat membuat akun dengan peran Anggota/i);

    await recordActivityLog(budi, {
      category: 'SETTINGS',
      action: 'SHOULD_NOT_LOG',
      summary: 'Aksi anggota tidak boleh masuk log',
    });
    await recordActivityLog(kasir, {
      category: 'SETTINGS',
      action: 'UPDATE_STORE_SETTINGS',
      summary: 'Kasir ubah jam tutup',
    });
    const kasirBoot = await fetchBootstrapData(kasir);
    expect(kasirBoot.activityLogs).toHaveLength(1);
    expect(kasirBoot.activityLogs[0].summary).toBe('Kasir ubah jam tutup');
    expect(kasirBoot.users.some((u) => u.role === 'admin')).toBe(false);
    expect(kasirBoot.users.some((u) => u.nik === '90003')).toBe(false);
    expect(kasirBoot.users.some((u) => u.id === kasir.id)).toBe(true);
    expect(kasirBoot.users.some((u) => u.id === budi.id)).toBe(true);
  });

  it('scopes WA outbox/bridge bootstrap to staff and enforces staff permissions on retryWaOutboxItem and requestWaBridgeLogout', async () => {
    const budi = await loginWithNik('10293', '123456');
    const kasir = await loginWithNik('90002', 'kasir123');

    const sim = loadSimState();
    const pendingOrder = sim.orders.find((o) => o.status === 'PENDING')!;
    sim.waOutbox.unshift({
      id: 'outbox-svc-fail',
      order_id: pendingOrder.id,
      event_type: 'CHECKOUT_NOTIFY_ADMIN',
      target_user_id: null,
      target_phone: '6287771998277',
      payload: { order_code: pendingOrder.order_code },
      message_body: null,
      status: 'FAILED',
      attempts: 3,
      max_attempts: 3,
      last_error: 'Timeout sementara',
      scheduled_at: new Date().toISOString(),
      sent_at: null,
      created_at: new Date().toISOString(),
    });
    saveSimState(sim);

    const memberBoot = await fetchBootstrapData(budi);
    expect(memberBoot.waOutbox).toEqual([]);
    expect(memberBoot.waBridgeStatus).toBeNull();

    const kasirBoot = await fetchBootstrapData(kasir);
    expect(kasirBoot.waOutbox.length).toBeGreaterThanOrEqual(1);
    expect(kasirBoot.waBridgeStatus?.id).toBe(1);

    await expect(retryWaOutboxItem('outbox-svc-fail', budi)).rejects.toThrow(/Admin atau Kasir/i);
    await expect(requestWaBridgeLogout(budi)).rejects.toThrow(/Admin atau Kasir/i);

    const retried = await retryWaOutboxItem('outbox-svc-fail', kasir);
    expect(retried.status).toBe('PENDING');
    expect(retried.attempts).toBe(0);

    const nextStatus = await requestWaBridgeLogout(kasir);
    expect(nextStatus.command).toBe('LOGOUT');
  });

  it('validates and normalizes store_name and admin_wa_number in updateStoreSettings and restricts Kasir governance fields', async () => {
    await expect(updateStoreSettings({ store_name: '   ' })).rejects.toThrow(/minimal 2 karakter/i);
    await expect(updateStoreSettings({ admin_wa_number: 'bukan-nomor' })).rejects.toThrow(/valid/i);
    await expect(updateStoreSettings({ store_name: 'Diubah Kasir' }, 'kasir')).rejects.toThrow(
      /Hanya Admin/i,
    );
    await expect(updateStoreSettings({ admin_wa_number: '081977889900' }, 'kasir')).rejects.toThrow(
      /Hanya Admin/i,
    );
    await expect(
      updateStoreSettings({ webapp_origin_url: 'https://other.example' }, 'kasir'),
    ).rejects.toThrow(/Hanya Admin/i);

    await updateStoreSettings({ low_stock_threshold: 8, operating_days: [1, 2, 3, 4, 5] }, 'kasir');
    expect(loadSimState().settings.low_stock_threshold).toBe(8);
    expect(loadSimState().settings.operating_days).toEqual([1, 2, 3, 4, 5]);

    await expect(updateStoreSettings({ pickup_expiry_minutes: 3 })).rejects.toThrow(/5.*720/i);
    await expect(updateStoreSettings({ pickup_expiry_minutes: 800 })).rejects.toThrow(/5.*720/i);
    await updateStoreSettings({ pickup_expiry_minutes: 45 });
    expect(loadSimState().settings.pickup_expiry_minutes).toBe(45);

    await updateStoreSettings({
      store_name: '  Koperasi Spirit Sentosa  ',
      admin_wa_number: '0819-7788-9900',
    });
    const saved = loadSimState().settings;
    expect(saved.store_name).toBe('Koperasi Spirit Sentosa');
    expect(saved.admin_wa_number).toBe('6281977889900');
  });

  it('enforces onboarding WhatsApp completion, unique 628 format, active-order block, password check, and 30-day cooldown on self-service WA updates', async () => {
    const admin = await loginWithNik('90001', 'admin123');

    // createMember normalizes non-empty no_wa to 628... and rejects malformed non-empty no_wa
    await expect(
      createMember(
        {
          nik: '10888',
          nama_lengkap: 'Siti Invalid WA',
          no_wa: '0812',
          role: 'anggota',
          password: 'Password@1',
        },
        admin,
      ),
    ).rejects.toThrow(/valid/i);

    await createMember(
      {
        nik: '10889',
        nama_lengkap: 'Anggota Baru Tanpa WA',
        no_wa: '',
        role: 'anggota',
        password: 'Password@1',
      },
      admin,
    );

    // createMember enforces active-only 1 WA = 1 NIK and ignores deactivated duplicates
    await expect(
      createMember(
        {
          nik: '10890',
          nama_lengkap: 'WA Duplikat Rina',
          no_wa: '0813-7778-8899',
          role: 'anggota',
          password: 'Password@1',
        },
        admin,
      ),
    ).rejects.toThrow(/sudah digunakan/i);

    const deactivatedSim = loadSimState();
    deactivatedSim.users.push({
      id: 'user-nonaktif-wa',
      nik: '10891',
      nama_lengkap: 'Eks Karyawan',
      no_wa: '6281911112222',
      role: 'anggota',
      is_active: false,
      password: 'Password@1',
      created_at: new Date().toISOString(),
    });
    saveSimState(deactivatedSim);

    await createMember(
      {
        nik: '10892',
        nama_lengkap: 'Karyawan Pakai Ulang',
        no_wa: '081911112222',
        role: 'anggota',
        password: 'Password@1',
      },
      admin,
    );

    const newcomer = await loginWithNik('10889', 'Password@1');
    expect(newcomer.no_wa).toBe('');

    // Onboarding rejects invalid & duplicate numbers, accepts 08... and stores 628... without burning cooldown
    await expect(completeOwnWhatsapp(newcomer.id, '0812')).rejects.toThrow(/valid/i);
    await expect(completeOwnWhatsapp(newcomer.id, '081377788899')).rejects.toThrow(
      /sudah digunakan/i,
    );

    const onboarded = await completeOwnWhatsapp(newcomer.id, '0819-5555-6666');
    expect(onboarded.no_wa).toBe('6281955556666');
    expect(onboarded.wa_jid).toBeNull();
    expect(onboarded.wa_updated_at ?? null).toBeNull();

    // Calling onboarding again once valid is rejected
    await expect(completeOwnWhatsapp(newcomer.id, '081977778888')).rejects.toThrow(
      /sudah terdaftar/i,
    );

    // Self-service update rejects wrong password, identical number, and duplicate number
    await expect(updateOwnWhatsapp(onboarded, '081988889999', 'Salah@123')).rejects.toThrow(
      /salah/i,
    );
    await expect(updateOwnWhatsapp(onboarded, '6281955556666', 'Password@1')).rejects.toThrow(
      /sama dengan/i,
    );
    await expect(updateOwnWhatsapp(onboarded, '081377788899', 'Password@1')).rejects.toThrow(
      /sudah digunakan/i,
    );

    // Budi (10293) still has active seeded orders -> blocked from self-service WA change
    const budi = await loginWithNik('10293', '123456');
    await expect(updateOwnWhatsapp(budi, '081912345678', '123456')).rejects.toThrow(
      /pesanan aktif/i,
    );

    // Complete/cancel Budi's active orders, then Budi can change WA once -> enters 30-day cooldown
    const sim = loadSimState();
    sim.orders = sim.orders.map((o) =>
      o.user_id === budi.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL')
        ? { ...o, status: 'SELESAI' }
        : o,
    );
    saveSimState(sim);

    const budiUpdated = await updateOwnWhatsapp(budi, '0819-1234-5678', '123456');
    expect(budiUpdated.no_wa).toBe('6281912345678');
    expect(budiUpdated.wa_updated_at).toBeTruthy();

    // Second change immediately hits 30-day cooldown
    await expect(updateOwnWhatsapp(budiUpdated, '0819-9999-0000', '123456')).rejects.toThrow(
      /hari lagi|batas waktu|30 hari/i,
    );

    // Simulate 31 days passing -> allowed again
    const simAfter31Days = loadSimState();
    const targetBudi = simAfter31Days.users.find((u) => u.id === budi.id)!;
    targetBudi.wa_updated_at = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
    saveSimState(simAfter31Days);

    const budiAgain = await updateOwnWhatsapp(targetBudi, '0819-9999-0000', '123456');
    expect(budiAgain.no_wa).toBe('6281999990000');
  });

  it('queries WA outbox logs by WITA period, status tab, and 30/page pagination for staff only', async () => {
    const budi = await loginWithNik('10293', '123456');
    const kasir = await loginWithNik('90002', 'kasir123');

    const sim = loadSimState();
    sim.waOutbox = Array.from({ length: 34 }, (_, idx) => ({
      id: `outbox-nov-${idx}`,
      order_id: 'ord-init-1',
      event_type: 'READY_NOTIFY_MEMBER' as const,
      target_user_id: budi.id,
      target_phone: '6281234567890',
      payload: { order_code: `SPG-11${String(idx).padStart(5, '0')}` },
      status: idx < 2 ? ('SKIPPED' as const) : ('SENT' as const),
      attempts: 1,
      max_attempts: 3,
      last_error: null,
      scheduled_at: `2026-11-10T0${idx % 9}:00:00Z`,
      sent_at: idx < 2 ? null : `2026-11-10T0${idx % 9}:01:00Z`,
      created_at: `2026-11-${String((idx % 20) + 1).padStart(2, '0')}T03:00:00Z`,
      updated_at: `2026-11-${String((idx % 20) + 1).padStart(2, '0')}T03:01:00Z`,
    }));
    sim.waOutbox.unshift({
      id: 'outbox-dec-fail',
      order_id: 'ord-init-2',
      event_type: 'CHECKOUT_NOTIFY_ADMIN',
      target_user_id: null,
      target_phone: '6287771998277',
      payload: { order_code: 'SPG-1200001' },
      status: 'FAILED',
      attempts: 3,
      max_attempts: 3,
      last_error: 'Timeout',
      scheduled_at: '2026-12-03T01:00:00Z',
      sent_at: null,
      created_at: '2026-12-03T01:00:00Z',
      updated_at: '2026-12-03T01:00:00Z',
    });
    saveSimState(sim);

    await expect(
      fetchWaOutboxLogs(budi, { year: '2026', month: '11', statusTab: 'ALL', page: 1 }),
    ).rejects.toThrow(/Admin atau Kasir/i);

    const novPage1 = await fetchWaOutboxLogs(kasir, {
      year: '2026',
      month: '11',
      statusTab: 'ALL',
      page: 1,
    });
    expect(novPage1.items).toHaveLength(30);
    expect(novPage1.totalCount).toBe(34);
    expect(novPage1.totalPages).toBe(2);
    expect(novPage1.summary).toEqual({
      all: 34,
      queued: 0,
      sent: 32,
      failed: 0,
      skipped: 2,
    });

    const novSkipped = await fetchWaOutboxLogs(kasir, {
      year: '2026',
      month: '11',
      statusTab: 'SKIPPED',
      page: 1,
    });
    expect(novSkipped.items).toHaveLength(2);
    expect(novSkipped.totalCount).toBe(2);

    const novPage2 = await fetchWaOutboxLogs(kasir, {
      year: '2026',
      month: '11',
      statusTab: 'ALL',
      page: 2,
    });
    expect(novPage2.items).toHaveLength(4);
  });
});
