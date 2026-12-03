import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../../App';
import {
  loadSimState,
  saveSimState,
  SIM_STORAGE_KEY,
  simExpireOverdueOrders,
  simUpdateOrderStatus,
} from '../../services/localSimulationAdapter';
import {
  filterAndSortCatalogProducts,
  formatMonthlyOrderCode,
  formatRupiah,
} from '../../utils/formatters';
import { __resetSoundStateForTests, SOUND_VOLUME_STORAGE_KEY } from '../../utils/sound';
import { setupSpiritGoFlowClock, TEST_OPEN_WITA_MS } from './testHelpers';

describe('SpiritGo member UI flows (Seam D)', () => {
  setupSpiritGoFlowClock();

  it('allows member login via NIK, adding item to cart, checkout receipt with item details, and Orders view item breakdown', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Closed-system login: no public sign-up button
    expect(await screen.findByText(/Masuk Anggota & Kasir/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /daftar|sign up/i })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/NIK \/ Nomor Anggota/i), '10293');
    await user.type(screen.getByLabelText(/Password \/ PIN/i), '123456');
    await user.click(screen.getByRole('button', { name: /Masuk ke SpiritGo/i }));

    // Catalog loads and sinks out-of-stock item ("Biskuit Roma Kelapa 300g") after available items ("Pulpen Standard AE7 Hitam")
    const pulpenEl = await screen.findByText('Pulpen Standard AE7 Hitam');
    const romaEl = screen.getByText('Biskuit Roma Kelapa 300g');
    expect(
      pulpenEl.compareDocumentPosition(romaEl) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Web Opsi 1: Left sidebar puts top-6 priority categories first, displays counts, sort "Termurah" works, and "Habis" / "Semua" filter cleanly
    const catNav = screen.getByRole('region', { name: /Filter kategori produk/i });
    expect(within(catNav).getByText('Semua Barang')).toBeInTheDocument();
    const catButtons = within(catNav)
      .getAllByRole('button')
      .map((btn) => btn.getAttribute('aria-label'))
      .filter((label): label is string => Boolean(label && label !== 'Semua' && label !== 'Habis'));
    expect(catButtons.slice(0, 6)).toEqual([
      'Sembako & Bumbu',
      'Susu, Kopi & Sirup',
      'Mie Instan & Bihun',
      'Kebersihan & Cuci Rumah Tangga',
      'Perawatan Tubuh & Rambut',
      'Perawatan Wajah & Kosmetik',
    ]);
    await user.click(screen.getByRole('button', { name: /^Termurah$/i }));
    await user.click(within(catNav).getByRole('button', { name: /^Habis$/i }));
    expect(await screen.findByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();

    // Open out-of-stock detail modal -> verify "Stok Habis" badge without "Habis tersedia" contradiction
    await user.click(screen.getByText('Biskuit Roma Kelapa 300g'));
    const prodDialog = await screen.findByRole('dialog');
    expect(within(prodDialog).queryByText(/Habis tersedia/i)).not.toBeInTheDocument();
    expect(within(prodDialog).getByRole('button', { name: /Stok Habis/i })).toBeDisabled();
    await user.click(within(prodDialog).getByRole('button', { name: /Tutup detail produk/i }));

    // Reset filter to "Semua" before adding to cart
    await user.click(within(catNav).getByRole('button', { name: /^Semua$/i }));
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Add item to cart and navigate to Cart
    await user.click(
      screen.getByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));

    expect(await screen.findByText(/Ringkasan Pre-Order/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Catatan untuk Kasir/i), 'Ambil jam 12 siang');
    await user.click(screen.getByRole('button', { name: /Checkout Sekarang/i }));

    // Verify order confirmation modal displays item details, monthly order code, and cashier WA link
    const dialog = await screen.findByRole('dialog');
    const expectedCode = formatMonthlyOrderCode(3);
    expect(within(dialog).getByText(expectedCode)).toBeInTheDocument();
    expect(within(dialog).getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 × Rp 35\.000/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ambil jam 12 siang/i)).toBeInTheDocument();

    const waLink = within(dialog).getByRole('link', { name: /Kirim Pesan Ke Kasir/i });
    expect(waLink.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/6287771998277\?text=/);

    // Navigate to Pesanan Saya and verify itemized breakdown renders on order cards
    await user.click(within(dialog).getByRole('button', { name: /Lihat di Pesanan Saya/i }));
    expect(await screen.findByText('Sabun Lifebuoy Cair 450ml')).toBeInTheDocument();
    expect(screen.getAllByText(/Rincian Pesanan/i).length).toBeGreaterThanOrEqual(2);
  });

  it('opens Android Mockup Simulator via direct hash route, hides mockup button on Login, and toggles 5-screen showcase', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.queryByRole('button', { name: /Model Android \(Mockup\)/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Supabase Live/i)).not.toBeInTheDocument();

    window.location.hash = '#/android-mockup';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByText(/Aplikasi Android SpiritGo/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /1-Tap Simulasi Masuk: Budi \(NIK 10293\)/i }),
    );
    expect(await screen.findByPlaceholderText(/Cari kebutuhan koperasi/i)).toBeInTheDocument();
    expect(screen.getByText(/Buka 08:00–17:00 WITA/i)).toBeInTheDocument();

    // Verify "Habis" category pill inside Android simulator filters to out-of-stock item & detail never says "tersedia"
    await user.click(screen.getByRole('button', { name: /^Habis$/i }));
    expect(await screen.findByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();

    await user.click(screen.getByText('Biskuit Roma Kelapa 300g'));
    expect(await screen.findByRole('button', { name: /^Stok Habis$/i })).toBeDisabled();
    expect(
      screen.queryByText(/Produk tersedia di Koperasi Karyawan Spirit/i),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Kembali$/i }));

    // HP Opsi 1: Open Category Bottom Sheet, search for "Sembako", select "Sembako & Bumbu", verify sheet closes & filters
    await user.click(screen.getByRole('button', { name: /Kategori \(\d+\)/i }));
    const hpCatSheet = await screen.findByRole('dialog', { name: /Pilih kategori HP/i });
    await user.type(within(hpCatSheet).getByLabelText(/Cari kategori HP/i), 'Sembako');
    await user.click(within(hpCatSheet).getByRole('button', { name: /Sembako & Bumbu/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Pilih kategori HP/i })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(screen.queryByText('Biskuit Roma Kelapa 300g')).not.toBeInTheDocument();

    // Jump to Android Orders screen and verify item details inside order cards
    await user.click(screen.getByRole('button', { name: /4\. Pesanan \(SPG\)/i }));
    expect((await screen.findAllByText(/Rincian Pesanan/i)).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(screen.getByText('Sabun Lifebuoy Cair 450ml')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Galeri 5 Layar/i }));
    expect(await screen.findByText(/1\. Login Tertutup \(NIK\)/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. Struk Digital & WA Kasir/i)).toBeInTheDocument();
  });

  it('combines multiple unsent orders into non-interleaved WA text, locks sent orders, and never resends them with future orders', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Checkout second order without clicking modal WA link yet -> Budi now has 2 unsent PENDING orders (00002 & 00003)
    await user.click(
      screen.getByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));

    const dialog = await screen.findByRole('dialog');
    const code2 = formatMonthlyOrderCode(2);
    const code3 = formatMonthlyOrderCode(3);
    expect(within(dialog).getByText(code3)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 pesanan sebelumnya/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Lihat di Pesanan Saya/i }));

    // Batch banner is displayed cleanly above individual cards
    const batchSection = await screen.findByRole('region', {
      name: /Kirim gabungan pesanan baru ke WhatsApp Kasir/i,
    });
    const sendBatchLink = within(batchSection).getByRole('link', {
      name: /Kirim 2 Pesanan ke WA Kasir/i,
    });
    const batchHref = sendBatchLink.getAttribute('href') || '';
    const decodedText = decodeURIComponent(batchHref.split('?text=')[1] || '');
    expect(decodedText.indexOf(code2)).toBeGreaterThan(-1);
    expect(decodedText.indexOf(code3)).toBeGreaterThan(
      decodedText.indexOf(`/#/admin/orders/${code2}`),
    );
    expect(decodedText).toContain('*Subtotal Order 1:*');
    expect(decodedText).toContain('*Total Semua Pesanan (2 Order):*');

    // Individual cards show queued badge instead of separate WA links (prevents draft interleaving)
    expect(screen.queryByRole('link', { name: /Chat WA Kasir/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Masuk antrean WA gabungan/i)).toHaveLength(2);

    // Click combined WA send -> both orders lock permanently with explicit member-facing notice
    await user.click(sendBatchLink);
    await waitFor(() => {
      expect(
        screen.queryByRole('link', { name: /Kirim 2 Pesanan ke WA Kasir/i }),
      ).not.toBeInTheDocument();
      expect(screen.getAllByText(/Sudah Lapor WA Kasir \(pukul \d{2}:\d{2}\)/i)).toHaveLength(2);
    });

    // Place a 3rd order (00004): 00002 & 00003 stay locked and NEVER appear in new WA text
    await user.click(within(desktopNav).getByRole('button', { name: /Beranda/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));

    const dialog3 = await screen.findByRole('dialog');
    const code4 = formatMonthlyOrderCode(4);
    expect(within(dialog3).queryByText(/pesanan sebelumnya/i)).not.toBeInTheDocument();
    await user.click(within(dialog3).getByRole('button', { name: /Lihat di Pesanan Saya/i }));

    // Only ONE single WA link exists now (for 00004), and neither 00002 nor 00003 is re-sent
    const singleLinks = await screen.findAllByRole('link', { name: /Chat WA Kasir/i });
    expect(singleLinks).toHaveLength(1);
    const singleDecoded = decodeURIComponent(
      (singleLinks[0].getAttribute('href') || '').split('?text=')[1] || '',
    );
    expect(singleDecoded).toContain(code4);
    expect(singleDecoded).not.toContain(code2);
    expect(singleDecoded).not.toContain(code3);

    // Sending 00004 also locks it permanently -> zero active WA links remain
    await user.click(singleLinks[0]);
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Chat WA Kasir/i })).not.toBeInTheDocument();
      expect(screen.getAllByText(/Sudah Lapor WA Kasir \(pukul \d{2}:\d{2}\)/i)).toHaveLength(3);
    });
  });

  it('shows friendly WITA messages when pressing checkout outside 1h pre-open or 30m pre-close windows', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));

    // Simulate 06:30 WITA (< 07:00 earliest) -> friendly BEFORE_OPEN_WINDOW message
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T06:30:00+08:00'));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));
    const earlyAlert = await screen.findByRole('alert');
    expect(earlyAlert).toHaveTextContent(/07:00 WITA/i);
    expect(earlyAlert).toHaveTextContent(/1 jam sebelum koperasi buka/i);

    // Simulate 16:40 WITA (> 16:30 latest) -> friendly AFTER_CLOSE_WINDOW message
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T16:40:00+08:00'));
    await user.click(screen.getByRole('button', { name: /Checkout Sekarang/i }));
    const lateAlert = await screen.findByRole('alert');
    expect(lateAlert).toHaveTextContent(/16:30 WITA/i);
    expect(lateAlert).toHaveTextContent(/30 menit sebelum koperasi tutup/i);
  });

  it('scrolls to top on category switch, grayscales out-of-stock images, and guards clear-all with HAPUS SEMUA', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
    const outOfStockImg = await screen.findByAltText('Biskuit Roma Kelapa 300g');
    expect(outOfStockImg).toHaveClass('grayscale');

    const desktopCatNav = screen.getByRole('region', { name: /Filter kategori produk/i });
    await user.click(within(desktopCatNav).getByRole('button', { name: /Habis/i }));
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

    // Log out member and log in as Admin -> verify Settings HAPUS SEMUA guard + no developer SQL/Supabase Live cards
    await user.click(
      within(screen.getByRole('navigation', { name: /Navigasi anggota/i })).getByRole('button', {
        name: /Profil/i,
      }),
    );
    await user.click(await screen.findByRole('button', { name: /Keluar/i }));
    await user.click(await screen.findByRole('button', { name: /Admin · NIK 90001/i }));

    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan/i }));
    expect(screen.getByRole('tab', { name: /Pengaturan Toko/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: /Pengaturan Database/i })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(
      screen.queryByRole('button', { name: /Kosongkan Semua Transaksi & Data Barang/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    expect(screen.getByRole('tab', { name: /Pengaturan Database/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByLabelText(/Nama Koperasi \/ Toko/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Status Koneksi Backend/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/001_spiritgo_schema\.sql/i)).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Kosongkan Semua Transaksi & Data Barang/i }),
    );
    const confirmBtn = screen.getByRole('button', { name: /Ya, Kosongkan Semua/i });
    expect(confirmBtn).toBeDisabled();
    await user.type(screen.getByPlaceholderText(/Ketik HAPUS SEMUA/i), 'HAPUS SEMUA');
    expect(confirmBtn).toBeEnabled();

    // Verify Master Catalog edit modal has Hapus Foto button and resets to default preview
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Master Katalog/i,
      }),
    );
    const editButtons = await screen.findAllByRole('button', { name: /^Edit$/i });
    await user.click(editButtons[0]);
    const deletePhotoBtn = await screen.findByRole('button', { name: /Hapus Foto/i });
    await user.click(deletePhotoBtn);
    expect(await screen.findByText(/Gambar Default Aktif/i)).toBeInTheDocument();
  });

  it('suppresses noisy toasts and checkout sound, and shows persistent ready banner with MP3 on ready and completion', async () => {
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

      // Login -> no "Selamat datang" toast
      await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
      expect(await screen.findByLabelText(/Cari produk koperasi/i)).toBeInTheDocument();
      expect(screen.queryByText(/Selamat datang/i)).not.toBeInTheDocument();
      expect(playSpy).not.toHaveBeenCalled();

      // Add to cart -> no toast
      await user.click(
        await screen.findByRole('button', {
          name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i,
        }),
      );
      expect(screen.queryByText(/ditambahkan ke keranjang/i)).not.toBeInTheDocument();

      // Checkout -> no toast and NO member sound on own checkout
      const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
      await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
      await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));
      const checkoutDialog = await screen.findByRole('dialog');
      expect(within(checkoutDialog).getByText(formatMonthlyOrderCode(3))).toBeInTheDocument();
      expect(screen.queryByText(/Pesanan .* berhasil dibuat!/i)).not.toBeInTheDocument();
      expect(playSpy).not.toHaveBeenCalled();

      // Simulate cashier marking member's seeded PENDING order (ord-init-2) as SIAP_DIAMBIL -> MP3 + persistent green banner
      nowMs += 3000;
      const stateBeforeReady = loadSimState();
      const adminActor = stateBeforeReady.users.find((u) => u.role === 'admin')!;
      simUpdateOrderStatus(stateBeforeReady, 'ord-init-2', 'SIAP_DIAMBIL', adminActor, nowMs);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      const readyBanner = await screen.findByRole('status');
      expect(readyBanner).toHaveTextContent(/sudah SIAP DIAMBIL di loket koperasi!/i);
      expect(
        within(readyBanner).getByRole('button', { name: /Lihat Pesanan/i }),
      ).toBeInTheDocument();
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Simulate cashier completing ord-init-2 -> MP3 plays on member screen & ready banner auto-clears
      nowMs += 3000;
      const stateBeforeDone = loadSimState();
      simUpdateOrderStatus(stateBeforeDone, 'ord-init-2', 'SELESAI', adminActor, nowMs);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      await waitFor(() => {
        expect(playSpy).toHaveBeenCalledTimes(2);
        expect(
          screen.queryByText(/sudah SIAP DIAMBIL di loket koperasi!/i),
        ).not.toBeInTheDocument();
      });

      // Member Profile -> verify notification volume slider & Tes Suara button
      await user.click(within(desktopNav).getByRole('button', { name: /Profil/i }));
      const memberVolumeHeading = await screen.findByText(/Volume Suara Notifikasi Pesanan/i);
      expect(memberVolumeHeading).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Tes Suara/i }));
      expect(playSpy).toHaveBeenCalledTimes(3);
    } finally {
      window.localStorage.removeItem(SOUND_VOLUME_STORAGE_KEY);
      vi.unstubAllGlobals();
      __resetSoundStateForTests();
    }
  });

  it('plays MP3 sound, shows toast, and renders dismissible banners when member order is cancelled or expires', async () => {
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
      await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
      expect(await screen.findByLabelText(/Cari produk koperasi/i)).toBeInTheDocument();

      // Create a second order via checkout so we can test both DIBATALKAN and KADALUARSA
      await user.click(
        await screen.findByRole('button', {
          name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i,
        }),
      );
      const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
      await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
      await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));
      await screen.findByRole('dialog');
      await user.click(screen.getByRole('button', { name: /Tutup/i }));
      expect(playSpy).not.toHaveBeenCalled();

      // 1. Admin cancels the newly created order -> MP3 + toast + dismissible red banner
      nowMs += 3000;
      const stateBeforeCancel = loadSimState();
      const adminActor = stateBeforeCancel.users.find((u) => u.role === 'admin')!;
      const createdCode = formatMonthlyOrderCode(3);
      const createdOrder = stateBeforeCancel.orders.find((o) => o.order_code === createdCode)!;
      simUpdateOrderStatus(stateBeforeCancel, createdOrder.id, 'DIBATALKAN', adminActor, nowMs);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      const cancelBanner = await screen.findByRole('alert');
      expect(cancelBanner).toHaveTextContent(createdCode);
      expect(cancelBanner).toHaveTextContent(/Dibatalkan/i);
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText(new RegExp(`Pesanan ${createdCode} dibatalkan oleh kasir\\.`, 'i')),
      ).toBeInTheDocument();

      await user.click(
        within(cancelBanner).getByRole('button', {
          name: new RegExp(`Tutup notifikasi pesanan ${createdCode}`, 'i'),
        }),
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      // 2. Seeded order ord-init-2 expires automatically -> MP3 + toast + dismissible amber banner
      nowMs += 3000;
      const stateBeforeExpire = loadSimState();
      const seededOrder = stateBeforeExpire.orders.find((o) => o.id === 'ord-init-2')!;
      seededOrder.status = 'SIAP_DIAMBIL';
      seededOrder.expires_at = new Date(nowMs - 1000).toISOString();
      simExpireOverdueOrders(stateBeforeExpire, nowMs);
      saveSimState(stateBeforeExpire);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      const expireCloseBtn = await screen.findByRole('button', {
        name: new RegExp(`Tutup notifikasi pesanan ${seededOrder.order_code}`, 'i'),
      });
      const expireBanner = expireCloseBtn.closest('[role="status"]') as HTMLElement;
      expect(expireBanner).not.toBeNull();
      expect(expireBanner).toHaveTextContent(seededOrder.order_code);
      expect(expireBanner).toHaveTextContent(/Kadaluarsa/i);
      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(new RegExp(`Pesanan ${seededOrder.order_code} otomatis kadaluarsa`, 'i')),
      ).toBeInTheDocument();

      await user.click(expireCloseBtn);
      expect(
        screen.queryByRole('button', {
          name: new RegExp(`Tutup notifikasi pesanan ${seededOrder.order_code}`, 'i'),
        }),
      ).not.toBeInTheDocument();
    } finally {
      window.localStorage.removeItem(SOUND_VOLUME_STORAGE_KEY);
      vi.unstubAllGlobals();
      __resetSoundStateForTests();
    }
  });

  it('allows member to toggle showing 0-stock catalog items from Profile and keeps filters/search synergistic', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));
    expect(await screen.findByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();

    const catNav = screen.getByRole('region', { name: /Filter kategori produk/i });
    expect(within(catNav).getByRole('button', { name: /^Habis$/i })).toBeInTheDocument();

    // Go to Profile and toggle OFF "Tampilkan barang stok 0 di katalog"
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Profil/i }));
    const zeroStockSwitch = await screen.findByRole('switch', {
      name: /Tampilkan barang stok 0 di katalog/i,
    });
    expect(zeroStockSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(zeroStockSwitch);
    expect(zeroStockSwitch).toHaveAttribute('aria-checked', 'false');

    // Back to Catalog -> 0-stock item and Stok Habis filter are hidden
    await user.click(within(desktopNav).getByRole('button', { name: /Beranda/i }));
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(screen.queryByText('Biskuit Roma Kelapa 300g')).not.toBeInTheDocument();
    const updatedCatNav = screen.getByRole('region', { name: /Filter kategori produk/i });
    expect(
      within(updatedCatNav).queryByRole('button', { name: /^Habis$/i }),
    ).not.toBeInTheDocument();

    // Searching hidden 0-stock item offers one-click restore shortcut
    const searchInput = screen.getByLabelText(/Cari produk koperasi/i);
    await user.type(searchInput, 'Biskuit Roma');
    expect(
      await screen.findByText(/barang cocok dengan stok 0 yang sedang disembunyikan/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tampilkan Barang Stok 0/i }));

    expect(await screen.findByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();
    expect(within(updatedCatNav).getByRole('button', { name: /^Habis$/i })).toBeInTheDocument();
  });

  it('floats price-dropped items with Hemat % to top only in Semua + Standar, preserves badge in Termurah & specific category', async () => {
    const simState = loadSimState();
    const catMap = new Map(simState.categories.map((c) => [c.id, c]));
    const activeInStock = simState.products.filter((p) => p.is_active && p.stok_tersedia > 0);
    const cheapest = activeInStock.reduce((min, cur) =>
      cur.harga_satuan < min.harga_satuan ? cur : min,
    );
    const baselineAll = filterAndSortCatalogProducts(simState.products, {
      selectedCategoryId: 'ALL',
      searchQuery: '',
      sortMode: 'default',
      categoryMap: catMap,
      includeOutOfStock: true,
    });

    const target = activeInStock
      .slice()
      .reverse()
      .find((p) => {
        if (p.kode_barang === cheapest.kode_barang) return false;
        if (baselineAll[0]?.kode_barang === p.kode_barang) return false;
        if (Math.round(p.harga_satuan * 0.8) <= cheapest.harga_satuan) return false;
        const catOrder = filterAndSortCatalogProducts(simState.products, {
          selectedCategoryId: p.category_id,
          searchQuery: '',
          sortMode: 'default',
          categoryMap: catMap,
          includeOutOfStock: true,
        });
        return catOrder.length >= 2 && catOrder[0].kode_barang !== p.kode_barang;
      })!;

    const oldPrice = target.harga_satuan;
    const newPrice = Math.round(oldPrice * 0.8);
    target.harga_sebelumnya = oldPrice;
    target.harga_satuan = newPrice;

    // Also include a non-discounted product with harga_sebelumnya = null (simulating price rise / normal item)
    const normalItem = activeInStock.find((p) => p.kode_barang === baselineAll[0].kode_barang)!;
    normalItem.harga_sebelumnya = null;
    saveSimState(simState);

    const targetCategoryName = catMap.get(target.category_id)!.nama_kategori;

    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · NIK 10293/i }));

    const gridSection = await screen.findByRole('region', { name: /Daftar produk koperasi/i });
    const getCards = () => Array.from(gridSection.querySelectorAll('article'));

    await waitFor(() => {
      expect(getCards().length).toBeGreaterThan(1);
      expect(getCards()[0]).toHaveTextContent(target.nama_barang);
    });

    const firstCard = getCards()[0];
    expect(within(firstCard).getByText('Hemat 20%')).toBeInTheDocument();
    expect(within(firstCard).getByText(formatRupiah(oldPrice))).toBeInTheDocument();
    expect(within(firstCard).getByText(formatRupiah(newPrice))).toBeInTheDocument();

    // Detail modal also shows Hemat 20% and old price
    await user.click(within(firstCard).getByText(target.nama_barang));
    const detailModal = await screen.findByRole('dialog');
    expect(within(detailModal).getByText('Hemat 20%')).toBeInTheDocument();
    expect(within(detailModal).getByText(formatRupiah(oldPrice))).toBeInTheDocument();
    await user.click(within(detailModal).getByRole('button', { name: /Tutup detail produk/i }));

    // Switching to Termurah sorts strictly by lowest price while keeping the Hemat 20% badge
    await user.click(screen.getByRole('button', { name: /^Termurah$/i }));
    await waitFor(() => {
      expect(getCards()[0]).toHaveTextContent(cheapest.nama_barang);
    });
    expect(getCards()[0]).not.toHaveTextContent(target.nama_barang);
    const termurahTargetCard = getCards().find((c) => c.textContent?.includes(target.nama_barang))!;
    expect(within(termurahTargetCard).getByText('Hemat 20%')).toBeInTheDocument();

    // Switching to Standar and filtering a specific category keeps normal order (does not float target to top)
    await user.click(screen.getByRole('button', { name: /^Standar$/i }));
    const catSidebar = screen.getByRole('region', { name: /Filter kategori produk/i });
    await user.click(within(catSidebar).getByRole('button', { name: targetCategoryName }));

    await waitFor(() => {
      const catCards = getCards();
      expect(catCards.length).toBeGreaterThanOrEqual(2);
      expect(catCards[0]).not.toHaveTextContent(target.nama_barang);
    });
    const catTargetCard = getCards().find((c) => c.textContent?.includes(target.nama_barang))!;
    expect(within(catTargetCard).getByText('Hemat 20%')).toBeInTheDocument();
  });
});
