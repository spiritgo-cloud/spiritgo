import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../../App';
import {
  createDemoSimulationState,
  loadSimState,
  saveSimState,
  SIM_STORAGE_KEY,
  simExpireOverdueOrders,
} from '../../services/localSimulationAdapter';
import { formatMonthlyOrderCode } from '../../utils/formatters';
import { __resetSoundStateForTests, SOUND_VOLUME_STORAGE_KEY } from '../../utils/sound';
import { setupSpiritGoFlowClock, TEST_OPEN_WITA_MS } from './testHelpers';

describe('SpiritGo admin orders UI flows (Seam D)', () => {
  setupSpiritGoFlowClock();

  it('allows admin cashier to process live orders from PENDING to SIAP_DIAMBIL to SELESAI', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Masuk Anggota & Kasir/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Admin · No\. Anggota 90001/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /Antrean Pesanan Masuk/i }),
    ).toBeInTheDocument();
    const adminNav = screen.getByRole('navigation', { name: /Menu Admin Kasir/i });
    expect(within(adminNav).getByRole('button', { name: /Pesanan Masuk/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pesanan Masuk \(/i })).toBeInTheDocument();

    const getSidebarSvg = (name: RegExp) =>
      within(adminNav).getByRole('button', { name }).querySelector('svg');
    expect(getSidebarSvg(/Pesanan Masuk/i)?.style.color).toBe('rgb(255, 84, 6)');
    expect(getSidebarSvg(/Master Katalog/i)?.style.color).toBe('rgb(2, 132, 199)');
    expect(getSidebarSvg(/Data Anggota/i)?.style.color).toBe('rgb(88, 86, 222)');
    expect(getSidebarSvg(/Log Aktivitas/i)?.style.color).toBe('rgb(13, 148, 136)');
    expect(getSidebarSvg(/Pengaturan Toko/i)?.style.color).toBe('rgb(148, 83, 0)');
    expect(getSidebarSvg(/Lihat Katalog/i)?.style.color).toBe('rgb(0, 179, 63)');
    const logoutBtn = screen.getByRole('button', { name: /Keluar/i });
    expect(logoutBtn.querySelector('svg')?.style.color).toBe('rgb(225, 29, 72)');

    const pendingCardText = formatMonthlyOrderCode(2);
    const pendingCardEl = (await screen.findByText(pendingCardText)).closest('article');
    expect(pendingCardEl).not.toBeNull();
    expect(pendingCardEl!.className).toContain('bg-[#fffcf5]');
    expect(pendingCardEl!.className).toContain('border-l-ember-orange');
    const pendingCard = within(pendingCardEl!);
    expect(pendingCard.getByText('Menunggu Disiapkan').className).toContain('bg-paper-white');

    expect(screen.getByText(/WA Bot: Offline/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /wa\.me|Kirim Pesan/i })).not.toBeInTheDocument();
    expect(pendingCard.getByRole('button', { name: /Langsung Selesai/i })).toBeInTheDocument();

    const detailBtn = pendingCard.getByRole('button', { name: /Detail pesanan/i });
    const chevronSvg = detailBtn.querySelector('svg');
    expect(chevronSvg?.getAttribute('class') ?? '').not.toContain('rotate-180');
    await user.click(detailBtn);
    expect(chevronSvg?.getAttribute('class') ?? '').toContain('rotate-180');
    expect(pendingCardEl!.querySelector('.spirit-panel-reveal')).not.toBeNull();

    const readyBtn = pendingCard.getByRole('button', { name: /Tandai Siap Diambil/i });
    await user.click(readyBtn);

    await waitFor(() => {
      expect(
        pendingCard.queryByRole('button', { name: /Tandai Siap Diambil/i }),
      ).not.toBeInTheDocument();
    });
    expect(pendingCardEl!.className).toContain('bg-[#f6fbf8]');
    expect(pendingCardEl!.className).toContain('border-l-verdant-green');
    expect(pendingCard.getByText('Siap Diambil').className).toContain('bg-paper-white');
    expect(pendingCard.getByText('WA Antre')).toBeInTheDocument();
    expect(pendingCard.queryByRole('link', { name: /Kirim Pesan/i })).not.toBeInTheDocument();

    const completeBtn = pendingCard.getByRole('button', {
      name: /^Selesaikan$/i,
    });
    await user.click(completeBtn);

    await waitFor(() => {
      expect(pendingCard.queryByRole('link', { name: /Kirim Pesan/i })).not.toBeInTheDocument();
      expect(pendingCard.getByText('Selesai')).toBeInTheDocument();
    });
    expect(pendingCard.getByText('WA Dilewati')).toBeInTheDocument();
    expect(pendingCardEl!.className).toContain('bg-[#f6f6f6]');
    expect(pendingCardEl!.className).toContain('border-l-[#595959]');
    expect(pendingCard.getByText('Selesai').className).toContain('bg-paper-white');
  });

  it('separates Antrean Live from read-only Arsip Bulanan, tracks Limpahan Bulan Lalu, and scopes monthly Selesai KPI', async () => {
    const user = userEvent.setup();
    const state = createDemoSimulationState(TEST_OPEN_WITA_MS);
    // Add a previous-month PENDING order (Limpahan Bulan Lalu) and a 2-month-old DIBATALKAN order
    state.orders.push(
      {
        id: 'ord-carryover-oct',
        order_code: 'SPG-1000040',
        user_id: 'user-budi',
        member_name: 'Budi Santoso',
        member_nik: '10293',
        member_wa: '6281298765432',
        total_harga: 30000,
        status: 'PENDING',
        notes: 'Limpahan akhir bulan',
        expires_at: '2026-11-28T12:00:00+08:00',
        created_at: '2026-10-31T23:45:00+08:00',
        items: [
          {
            id: 'oi-carry-1',
            order_id: 'ord-carryover-oct',
            kode_barang: 'SMB-003',
            nama_barang_snapshot: 'Gula Pasir Gulaku 1kg',
            kategori_snapshot: 'Sembako & Bumbu',
            qty: 2,
            harga_saat_pesan: 15000,
          },
        ],
      },
      {
        id: 'ord-sep-cancel',
        order_code: 'SPG-0900012',
        user_id: 'user-rina',
        member_name: 'Rina Wijaya',
        member_nik: '10294',
        member_wa: '6281377788899',
        total_harga: 22000,
        status: 'DIBATALKAN',
        notes: '',
        expires_at: '2026-09-15T12:00:00+08:00',
        created_at: '2026-09-15T10:00:00+08:00',
        items: [
          {
            id: 'oi-sep-1',
            order_id: 'ord-sep-cancel',
            kode_barang: 'SBK-001',
            nama_barang_snapshot: 'Sabun Lifebuoy Cair 450ml',
            kategori_snapshot: 'Perawatan Tubuh & Rambut',
            qty: 1,
            harga_saat_pesan: 22000,
          },
        ],
      },
    );
    saveSimState(state);

    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));

    // 1. Antrean Live excludes previous-month finalized orders (SPG-1000039 & SPG-0900012),
    // keeps previous-month active order (SPG-1000040) with "Limpahan Bulan Lalu" badge,
    // and counts Selesai KPI strictly for current WITA month (0 initially, not 1 from ord-init-prev).
    expect(await screen.findByText('SPG-1000040')).toBeInTheDocument();
    expect(screen.queryByText('SPG-1000039')).not.toBeInTheDocument();
    expect(screen.queryByText('SPG-0900012')).not.toBeInTheDocument();

    const carryoverArticle = screen.getByText('SPG-1000040').closest('article')!;
    expect(within(carryoverArticle).getByText(/Limpahan Bulan Lalu/i)).toBeInTheDocument();

    const selesaiFilterBtn = screen.getByRole('button', { name: /^Selesai \(/i });
    expect(within(selesaiFilterBtn).getByText('0')).toBeInTheDocument();

    // Expand Detail on SPG-1000040 to inspect category-grouped item breakdown & notes
    await user.click(
      within(carryoverArticle).getByRole('button', { name: /Detail pesanan SPG-1000040/i }),
    );
    expect(within(carryoverArticle).getByText('Gula Pasir Gulaku 1kg')).toBeInTheDocument();
    expect(within(carryoverArticle).getByText('Limpahan akhir bulan')).toBeInTheDocument();

    // 2. Finalizing Limpahan Bulan Lalu moves it to Arsip Bulanan in its original month (Oktober 2026)
    // and keeps current-month Selesai pill count at 0.
    await user.click(within(carryoverArticle).getByRole('button', { name: /Langsung Selesai/i }));
    await waitFor(() => {
      expect(screen.queryByText('SPG-1000040')).not.toBeInTheDocument();
    });
    expect(within(selesaiFilterBtn).getByText('0')).toBeInTheDocument();

    // Finalizing current-month order SPG-1100002 increments Selesai pill count to 1
    const novArticle = screen.getByText(formatMonthlyOrderCode(2)).closest('article')!;
    await user.click(within(novArticle).getByRole('button', { name: /Langsung Selesai/i }));
    await waitFor(() => {
      expect(within(selesaiFilterBtn).getByText('1')).toBeInTheDocument();
    });

    // 3. Switch to Arsip Bulanan -> defaults to latest archived month with data (2026-10 / Oktober)
    await user.click(screen.getByRole('button', { name: /Arsip Bulanan/i }));
    expect(await screen.findByText('SPG-1000039')).toBeInTheDocument();
    expect(screen.getByText('SPG-1000040')).toBeInTheDocument();
    expect(screen.queryByText('SPG-0900012')).not.toBeInTheDocument();

    // Read-only: no status-change action buttons in archive cards, and status card tint applies
    const archivedCarryoverCard = screen.getByText('SPG-1000040').closest('article')!;
    expect(archivedCarryoverCard.className).toContain('bg-[#f6f6f6]');
    expect(
      within(archivedCarryoverCard).queryByRole('button', {
        name: /Tandai Siap Diambil|Langsung Selesai|Selesaikan|Batalkan/i,
      }),
    ).not.toBeInTheDocument();

    // Period KPI summary for Oktober 2026: 2 completed, Rp 65.500 (35.500 + 30.000), 0 cancelled/expired
    expect(screen.getByText('Rp 65.500')).toBeInTheDocument();

    // 4. Filter by Semua Bulan in selected year -> September DIBATALKAN order appears with its status tint
    const monthSelect = screen.getByLabelText(/Filter bulan arsip/i);
    await user.selectOptions(monthSelect, 'ALL');
    const cancelledArchiveCard = (await screen.findByText('SPG-0900012')).closest('article')!;
    expect(cancelledArchiveCard.className).toContain('bg-[#fdf8f8]');
    expect(cancelledArchiveCard.className).toContain('border-l-alert-red');

    // 5. Search by order code / NIK and verify Export button state
    const exportBtn = screen.getByRole('button', { name: /Ekspor Excel/i });
    expect(exportBtn).toBeEnabled();

    const searchInput = screen.getByLabelText(/Cari pesanan di arsip/i);
    await user.type(searchInput, '10294');
    expect(screen.getByText('SPG-0900012')).toBeInTheDocument();
    expect(screen.queryByText('SPG-1000039')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, 'TIDAKADA999');
    expect(screen.queryByText('SPG-0900012')).not.toBeInTheDocument();
    expect(exportBtn).toBeDisabled();
  });

  it('plays MP3 sound and shows toast for admin when an order automatically expires', async () => {
    const user = userEvent.setup();
    __resetSoundStateForTests();
    const playSpy = vi.fn();
    class MockAudio {
      preload = '';
      muted = false;
      currentTime = 0;
      play = () => {
        if (!this.muted) playSpy();
        return Promise.resolve();
      };
      pause = vi.fn();
    }
    vi.stubGlobal('Audio', MockAudio);

    let nowMs = TEST_OPEN_WITA_MS;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    try {
      render(<App />);
      await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
      expect(
        await screen.findByRole('heading', { level: 1, name: /Antrean/i }),
      ).toBeInTheDocument();
      expect(playSpy).not.toHaveBeenCalled();

      nowMs += 3000;
      const state = loadSimState();
      const targetOrder = state.orders.find((o) => o.id === 'ord-init-2')!;
      targetOrder.status = 'SIAP_DIAMBIL';
      targetOrder.expires_at = new Date(nowMs - 1000).toISOString();
      simExpireOverdueOrders(state, nowMs);
      saveSimState(state);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      expect(
        await screen.findByText(
          new RegExp(
            `Pesanan ${targetOrder.order_code} otomatis kadaluarsa \\(stok dikembalikan\\)\\.`,
            'i',
          ),
        ),
      ).toBeInTheDocument();
      expect(playSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.localStorage.removeItem(SOUND_VOLUME_STORAGE_KEY);
      vi.unstubAllGlobals();
      __resetSoundStateForTests();
    }
  });

  it('prioritizes CANCELLED_NOTIFY_MEMBER over earlier WA events and allows retrying failed cancellation WA from OrderQueueRow', async () => {
    const seeded = createDemoSimulationState(TEST_OPEN_WITA_MS);
    seeded.settings.wa_auto_cancelled_member = true;
    const pendingOrder = seeded.orders.find((o) => o.status === 'PENDING')!;
    // Member lacks phone so CANCELLED_NOTIFY_MEMBER fails immediately while CHECKOUT_NOTIFY_ADMIN is older
    pendingOrder.member_wa = '';
    const member = seeded.users.find((u) => u.id === pendingOrder.user_id)!;
    member.no_wa = '';
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));

    const pendingCardEl = (await screen.findByText(pendingOrder.order_code)).closest('article')!;
    await user.click(within(pendingCardEl).getByRole('button', { name: /Batalkan/i }));

    await waitFor(() => {
      const updatedCard = screen.getByText(pendingOrder.order_code).closest('article')!;
      expect(within(updatedCard).getByText('WA Gagal')).toBeInTheDocument();
      expect(
        within(updatedCard).getByRole('button', {
          name: new RegExp(`Kirim Ulang WA ${pendingOrder.order_code}`, 'i'),
        }),
      ).toBeEnabled();
    });
  });

  it('opens product photo preview modal when kasir clicks an item name inside expanded Detail, supports multi-item paging and missing-product fallback', async () => {
    const seeded = createDemoSimulationState(TEST_OPEN_WITA_MS);
    const targetOrder = seeded.orders.find((o) => o.status === 'PENDING')!;
    targetOrder.notes = 'Ambil minyak kemasan pouch';
    targetOrder.items = [
      {
        id: 'oi-kasir-1',
        order_id: targetOrder.id,
        kode_barang: 'SMB-001',
        nama_barang_snapshot: 'Minyak Goreng Bimoli 2L',
        kategori_snapshot: 'Sembako & Bumbu',
        qty: 3,
        harga_saat_pesan: 34000,
      },
      {
        id: 'oi-kasir-2',
        order_id: targetOrder.id,
        kode_barang: 'DEL-999',
        nama_barang_snapshot: 'Produk Lama Terhapus',
        kategori_snapshot: 'Lainnya',
        qty: 2,
        harga_saat_pesan: 12000,
      },
    ];
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));

    const cardEl = (await screen.findByText(targetOrder.order_code)).closest('article')!;
    await user.click(within(cardEl).getByRole('button', { name: /Detail pesanan/i }));

    const itemBtn = await within(cardEl).findByRole('button', {
      name: /Lihat foto Minyak Goreng Bimoli 2L/i,
    });
    await user.click(itemBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('spirit-fade-in');
    expect(
      within(dialog).getByRole('heading', { name: 'Minyak Goreng Bimoli 2L' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByAltText('Minyak Goreng Bimoli 2L')).toHaveAttribute(
      'src',
      '/images/products/smb-001-minyak.jpg',
    );
    expect(within(dialog).getByText(/Diminta:\s*3×/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ambil minyak kemasan pouch/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Harga katalog saat ini/i)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Tambah/i })).not.toBeInTheDocument();

    // Navigate to second item whose master product no longer exists -> fallback works cleanly
    await user.click(within(dialog).getByRole('button', { name: /Berikutnya/i }));
    expect(
      await within(dialog).findByRole('heading', { name: 'Produk Lama Terhapus' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Tidak lagi aktif di Master Katalog/i)).toBeInTheDocument();
    expect(within(dialog).getByAltText('Produk Lama Terhapus')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Tutup detail produk/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
