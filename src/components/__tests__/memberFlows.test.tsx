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

    const nikInput = screen.getByLabelText(/Nomor Anggota Koperasi/i);
    const passwordInput = screen.getByLabelText(/Password \/ PIN/i);
    const nikIcon = nikInput.parentElement?.querySelector('svg.lucide-user');
    const lockIcon = passwordInput.parentElement?.querySelector('svg.lucide-lock');
    expect(nikIcon).toBeInTheDocument();
    expect(nikIcon).toHaveAttribute('aria-hidden', 'true');
    expect(lockIcon).toBeInTheDocument();
    expect(lockIcon).toHaveAttribute('aria-hidden', 'true');

    await user.type(nikInput, '10293');
    await user.type(passwordInput, '123456');
    await user.click(screen.getByRole('button', { name: /Masuk ke SpiritGo/i }));

    // Catalog loads and sinks out-of-stock item ("Biskuit Roma Kelapa 300g") after available items ("Pulpen Standard AE7 Hitam")
    const pulpenEl = await screen.findByText('Pulpen Standard AE7 Hitam');
    const romaEl = screen.getByText('Biskuit Roma Kelapa 300g');
    expect(
      pulpenEl.compareDocumentPosition(romaEl) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Web Opsi 1: Left sidebar puts top-6 priority categories first, displays counts, sort "Termurah" works, and "Habis" / "Semua" filter cleanly
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    const getBtnSvg = (root: HTMLElement, name: RegExp) =>
      within(root).getByRole('button', { name }).querySelector('svg');
    expect(getBtnSvg(desktopNav, /Beranda/i)?.style.color).toBe('rgb(255, 84, 6)');
    expect(getBtnSvg(desktopNav, /Keranjang/i)?.style.color).toBe('rgb(0, 179, 63)');
    expect(getBtnSvg(desktopNav, /Pesanan/i)?.style.color).toBe('rgb(2, 132, 199)');
    expect(getBtnSvg(desktopNav, /Profil/i)?.style.color).toBe('rgb(88, 86, 222)');
    expect(getBtnSvg(desktopNav, /Beranda/i)?.getAttribute('fill')).toBe('none');

    const catNav = screen.getByRole('region', { name: /Filter kategori produk/i });
    expect(within(catNav).getByText('Semua Barang')).toBeInTheDocument();
    expect(getBtnSvg(catNav, /^Semua$/i)?.style.color).toBe('rgb(88, 86, 222)');
    expect(getBtnSvg(catNav, /^Sembako & Bumbu$/i)?.style.color).toBe('rgb(255, 84, 6)');
    expect(getBtnSvg(catNav, /^Lainnya$/i)?.style.color).toBe('rgb(189, 75, 229)');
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
    const romaImg = (await screen.findByText('Biskuit Roma Kelapa 300g'))
      .closest('article')
      ?.querySelector('img');
    expect(romaImg?.className).not.toContain('group-hover:scale-[1.03]');
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();

    // Open out-of-stock detail modal -> verify "Stok Habis" badge without "Habis tersedia" contradiction
    await user.click(screen.getByText('Biskuit Roma Kelapa 300g'));
    const prodDialog = await screen.findByRole('dialog');
    expect(prodDialog.className).toContain('spirit-fade-in');
    expect((prodDialog.firstElementChild as HTMLElement | null)?.className).toContain(
      'spirit-modal-in',
    );
    expect(within(prodDialog).queryByText(/Habis tersedia/i)).not.toBeInTheDocument();
    expect(within(prodDialog).getByRole('button', { name: /Stok Habis/i })).toBeDisabled();
    await user.click(within(prodDialog).getByRole('button', { name: /Tutup detail produk/i }));

    // Reset filter to "Semua" before adding to cart
    await user.click(within(catNav).getByRole('button', { name: /^Semua$/i }));
    const bimoliImg = (await screen.findByText('Minyak Goreng Bimoli 2L'))
      .closest('article')
      ?.querySelector('img');
    expect(bimoliImg?.className).toContain('group-hover:scale-[1.03]');

    // Add item to cart -> floating Mini-Cart Bar (Opsi D) appears and navigates cleanly to Cart checkout
    await user.click(
      screen.getByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const cartNavBtn = within(desktopNav).getByRole('button', { name: /Keranjang/i });
    expect(cartNavBtn.querySelector('.spirit-pop')).not.toBeNull();
    const miniCartBar = await screen.findByRole('region', {
      name: /Ringkasan keranjang belanja/i,
    });
    expect(within(miniCartBar).getByText(/1 barang/i)).toBeInTheDocument();
    expect(within(miniCartBar).getByText(/Rp 35\.000/i)).toBeInTheDocument();
    await user.click(within(miniCartBar).getByRole('button', { name: /Lanjut Checkout/i }));

    expect(await screen.findByText(/Ringkasan Pre-Order/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Catatan untuk Kasir/i), 'Ambil jam 12 siang');
    await user.click(screen.getByRole('button', { name: /Checkout Sekarang/i }));

    // Verify order confirmation modal displays item details, monthly order code, and auto WA notice (no wa.me link)
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('spirit-fade-in');
    expect((dialog.firstElementChild as HTMLElement | null)?.className).toContain(
      'spirit-modal-in',
    );
    expect(dialog.querySelector('.spirit-check-pop')).not.toBeNull();
    const expectedCode = formatMonthlyOrderCode(3);
    expect(within(dialog).getByText(expectedCode)).toBeInTheDocument();
    expect(within(dialog).getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 × Rp 35\.000/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ambil jam 12 siang/i)).toBeInTheDocument();

    expect(
      within(dialog).getByText(/Pesanan otomatis diteruskan ke dashboard & WhatsApp kasir/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('link', { name: /Kirim Pesan|wa\.me/i }),
    ).not.toBeInTheDocument();

    // Navigate to Pesanan Saya and verify itemized breakdown renders on order cards
    await user.click(within(dialog).getByRole('button', { name: /Lihat di Pesanan Saya/i }));
    expect(await screen.findByText('Sabun Lifebuoy Cair 450ml')).toBeInTheDocument();
    expect(screen.getAllByText(/Rincian Pesanan/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('link', { name: /Chat WA Kasir|Kirim/i })).not.toBeInTheDocument();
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
      screen.getByRole('button', { name: /1-Tap Simulasi Masuk: Budi \(No\. Anggota 10293\)/i }),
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

    // Android HP Simulator: adding item reveals Mini-Cart Bar inside frame & jumps straight to Android Checkout
    await user.click(screen.getByRole('button', { name: /^Tambah Minyak Goreng Bimoli 2L$/i }));
    const hpMiniBar = await screen.findByRole('region', { name: /Ringkasan keranjang HP/i });
    expect(within(hpMiniBar).getByText(/1 barang/i)).toBeInTheDocument();
    await user.click(within(hpMiniBar).getByRole('button', { name: /Lanjut Checkout/i }));
    expect(await screen.findByText(/Keranjang Belanja/i)).toBeInTheDocument();

    // Jump to Android Orders screen and verify item details inside order cards
    await user.click(screen.getByRole('button', { name: /4\. Pesanan \(SPG\)/i }));
    expect((await screen.findAllByText(/Rincian Pesanan/i)).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(screen.getByText('Sabun Lifebuoy Cair 450ml')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Galeri 5 Layar/i }));
    expect(await screen.findByText(/1\. Login Tertutup \(No\. Anggota\)/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. Struk Digital & WA Kasir/i)).toBeInTheDocument();
  });

  it('records automatic WA outbox notifications on member checkouts without exposing wa.me links', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Checkout order #3
    await user.click(
      screen.getByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));

    const dialog = await screen.findByRole('dialog');
    const code3 = formatMonthlyOrderCode(3);
    expect(within(dialog).getByText(code3)).toBeInTheDocument();
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Lihat di Pesanan Saya/i }));

    expect(
      await screen.findByText(
        /Pesanan aktif diteruskan otomatis ke kasir dan notifikasi Siap Diambil/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Chat WA Kasir|Kirim/i })).not.toBeInTheDocument();

    // Place order #4 -> verify outbox records CHECKOUT_NOTIFY_ADMIN for both new orders
    await user.click(within(desktopNav).getByRole('button', { name: /Beranda/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));

    const dialog4 = await screen.findByRole('dialog');
    const code4 = formatMonthlyOrderCode(4);
    expect(within(dialog4).getByText(code4)).toBeInTheDocument();
    await user.click(within(dialog4).getByRole('button', { name: /Lihat di Pesanan Saya/i }));

    const sim = loadSimState();
    const adminCheckouts = sim.waOutbox.filter((q) => q.event_type === 'CHECKOUT_NOTIFY_ADMIN');
    expect(adminCheckouts.map((q) => q.payload.order_code)).toEqual(
      expect.arrayContaining([code3, code4]),
    );
  });

  it('shows friendly WITA messages when pressing checkout outside configured Jam Checkout', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));

    // Simulate 06:30 WITA (< 07:00 checkout_start_time) -> friendly BEFORE_OPEN_WINDOW message
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T06:30:00+08:00'));
    await user.click(await screen.findByRole('button', { name: /Checkout Sekarang/i }));
    const earlyAlert = await screen.findByRole('alert');
    expect(earlyAlert).toHaveTextContent(/Jadwal checkout aktif pukul 07:00–16:30 WITA/i);
    expect(earlyAlert).toHaveTextContent(/mulai pukul 07:00 WITA/i);

    // Simulate 16:40 WITA (> 16:30 checkout_end_time) -> friendly AFTER_CLOSE_WINDOW message
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T16:40:00+08:00'));
    await user.click(screen.getByRole('button', { name: /Checkout Sekarang/i }));
    const lateAlert = await screen.findByRole('alert');
    expect(lateAlert).toHaveTextContent(
      /batas waktu checkout hari ini sudah berakhir pukul 16:30 WITA/i,
    );
    expect(lateAlert).toHaveTextContent(/07:00–16:30 WITA/i);
  });

  it('scrolls to top on category switch, grayscales out-of-stock images, and guards clear-all with HAPUS SEMUA', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));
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
    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));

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
      screen.queryByRole('heading', { name: /Pemeliharaan Data Toko/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    expect(screen.getByRole('tab', { name: /Pengaturan Database/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByLabelText(/Nama Koperasi \/ Toko/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Status Koneksi Backend/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/001_spiritgo_schema\.sql/i)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/Katalog Produk Total/i));
    await user.click(screen.getByRole('button', { name: /Hapus Data Terpilih/i }));
    const confirmBtn = screen.getByRole('button', { name: /Ya, Bersihkan/i });
    expect(confirmBtn).toBeDisabled();
    await user.type(screen.getByLabelText(/Masukkan Password Admin untuk Konfirmasi/i), 'admin123');
    expect(confirmBtn).toBeDisabled();
    await user.type(screen.getByLabelText(/Verifikasi Ganda/i), 'HAPUS SEMUA PRODUK');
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
      await user.click(
        await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }),
      );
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
      await user.click(
        await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }),
      );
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

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));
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

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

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

  it('automatically displays preorder_closed_message and holiday_message banners in Catalog and Cart', async () => {
    const user = userEvent.setup();
    vi.spyOn(Date, 'now').mockReturnValue(TEST_OPEN_WITA_MS);

    try {
      const closedSeed = loadSimState();
      const budiUser = closedSeed.users.find((u) => u.nik === '10293')!;
      closedSeed.settings.is_preorder_open = false;
      closedSeed.settings.preorder_closed_message = 'Stock opname akhir bulan, buka kembali Senin.';
      saveSimState(closedSeed);
      window.localStorage.setItem(
        `spiritgo_cart_${budiUser.id}`,
        JSON.stringify([{ kode_barang: closedSeed.products[0].kode_barang, qty: 1 }]),
      );

      const { unmount } = render(<App />);
      await user.click(
        await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }),
      );

      expect(
        await screen.findByText('Stock opname akhir bulan, buka kembali Senin.'),
      ).toBeInTheDocument();

      const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
      await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));

      expect(
        await screen.findByText('Stock opname akhir bulan, buka kembali Senin.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Pre-Order Sedang Tutup/i })).toBeDisabled();

      // Test holiday_message when operating_days excludes current WITA weekday (2026-12-04 is Friday dow=5)
      const holidaySeed = loadSimState();
      holidaySeed.settings.is_preorder_open = true;
      holidaySeed.settings.operating_days = [1, 2, 3, 4];
      holidaySeed.settings.holiday_message = 'Tutup memperingati hari libur nasional.';
      saveSimState(holidaySeed);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      expect(
        await screen.findByText('Tutup memperingati hari libur nasional.'),
      ).toBeInTheDocument();
      await user.click(within(desktopNav).getByRole('button', { name: /Beranda/i }));
      expect(
        await screen.findByText('Tutup memperingati hari libur nasional.'),
      ).toBeInTheDocument();
      unmount();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('recovers cleanly when live stock drops below cart qty: shows warning, clamps on minus, supports 1-tap adjust, and checks out remaining stock', async () => {
    const user = userEvent.setup();
    const seed = loadSimState();
    const budiUser = seed.users.find((u) => u.nik === '10293')!;
    const targetProd = seed.products.find((p) => p.kode_barang === 'SMB-001')!;
    targetProd.stok_tersedia = 10;
    saveSimState(seed);
    window.localStorage.setItem(
      `spiritgo_cart_${budiUser.id}`,
      JSON.stringify([{ kode_barang: targetProd.kode_barang, qty: 8 }]),
    );

    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

    const desktopNav = await screen.findByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    expect(await screen.findByText('Sisa stok: 10')).toBeInTheDocument();

    // Pelanggan 1 buys 6 pcs -> remaining stock drops from 10 to 4
    const updated1 = loadSimState();
    updated1.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia = 4;
    saveSimState(updated1);
    window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

    expect(await screen.findByText('Sisa stok: 4')).toBeInTheDocument();
    expect(screen.getByText(/Melebihi stok \(tersisa 4 pcs\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Checkout Sekarang/i })).toBeDisabled();

    // Clicking Kurangi (-) clamps 8 directly down to available stock (4), instead of getting stuck
    await user.click(screen.getByRole('button', { name: /Kurangi/i }));
    expect(await screen.findByText(/Jumlah.*disesuaikan ke sisa stok 4 pcs/i)).toBeInTheDocument();
    expect(screen.queryByText(/Melebihi stok/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Checkout Sekarang/i })).toBeEnabled();

    // Stock drops again (4 -> 2) -> test 1-tap Sesuaikan ke 2 pcs button and finish checkout
    const updated2 = loadSimState();
    updated2.products.find((p) => p.kode_barang === 'SMB-001')!.stok_tersedia = 2;
    saveSimState(updated2);
    window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

    const adjustBtn = await screen.findByRole('button', { name: /Sesuaikan ke 2 pcs/i });
    await user.click(adjustBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Checkout Sekarang/i })).toBeEnabled();
    });

    await user.click(screen.getByRole('button', { name: /Checkout Sekarang/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('requires WhatsApp onboarding after login when no_wa is empty, enforces auto-62 input, and supports eye toggles & guarded WA change in redesigned Profile', async () => {
    const seed = loadSimState();
    const budi = seed.users.find((u) => u.nik === '10293')!;
    budi.no_wa = '';
    saveSimState(seed);

    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

    // Blocked at WhatsApp onboarding gate (catalog must not render yet)
    expect(
      await screen.findByRole('heading', { name: /Lengkapi Nomor WhatsApp Aktif/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Cari produk koperasi/i)).not.toBeInTheDocument();

    const waInput = screen.getByLabelText(/^Nomor WhatsApp Aktif$/i);
    const confirmWaInput = screen.getByLabelText(/Konfirmasi Nomor WhatsApp/i);

    await user.type(waInput, '0815-1122-3344');
    expect(waInput).toHaveValue('6281511223344');

    // Mismatch confirmation rejected
    await user.type(confirmWaInput, '0815-1122-9999');
    await user.click(screen.getByRole('button', { name: /Simpan & Masuk/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/tidak cocok/i);

    await user.clear(confirmWaInput);
    await user.type(confirmWaInput, '0815-1122-3344');
    expect(confirmWaInput).toHaveValue('6281511223344');

    await user.click(screen.getByRole('button', { name: /Simpan & Masuk/i }));

    // Unlocks Catalog after valid WA saved
    expect(await screen.findByLabelText(/Cari produk koperasi/i)).toBeInTheDocument();

    // Open redesigned Profile
    const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(desktopNav).getByRole('button', { name: /Profil/i }));

    expect(await screen.findByText('6281511223344')).toBeInTheDocument();

    // Expand Security / Password section and verify independent eye toggles
    const toggleSecBtn = screen.getByRole('button', { name: /Ubah Password \/ PIN/i });
    await user.click(toggleSecBtn);

    const currentPinInput = await screen.findByLabelText(/Password \/ PIN Saat Ini/i);
    const newPinInput = screen.getByLabelText(/^Password \/ PIN Baru$/i);
    const confirmPinInput = screen.getByLabelText(/Ulangi Password \/ PIN Baru/i);

    expect(currentPinInput).toHaveAttribute('type', 'password');
    expect(newPinInput).toHaveAttribute('type', 'password');
    expect(confirmPinInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /Tampilkan password saat ini/i }));
    expect(currentPinInput).toHaveAttribute('type', 'text');
    expect(newPinInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /Tampilkan password baru$/i }));
    expect(newPinInput).toHaveAttribute('type', 'text');
    expect(confirmPinInput).toHaveAttribute('type', 'password');

    // Clicking Ubah WA while Budi has active seeded orders shows block reason in dialog / control
    await user.click(screen.getByRole('button', { name: /Ubah Nomor WA/i }));
    const waDialog = await screen.findByRole('dialog', { name: /Ubah Nomor WhatsApp/i });
    expect(within(waDialog).getByText(/pesanan aktif/i)).toBeInTheDocument();

    // Complete Budi's active orders, then open modal & change WA with password + cooldown check
    await user.click(within(waDialog).getByRole('button', { name: /^Tutup$/i }));
    const stateAfter = loadSimState();
    stateAfter.orders = stateAfter.orders.map((o) =>
      o.user_id === budi.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL')
        ? { ...o, status: 'SELESAI' }
        : o,
    );
    saveSimState(stateAfter);
    window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

    await user.click(screen.getByRole('button', { name: /Ubah Nomor WA/i }));
    const openWaDialog = await screen.findByRole('dialog', { name: /Ubah Nomor WhatsApp/i });
    const newWaField = within(openWaDialog).getByLabelText(/Nomor WhatsApp Baru/i);
    const passCheckField = within(openWaDialog).getByLabelText(/Konfirmasi Password Saat Ini/i);

    await user.type(newWaField, '0819-4444-5555');
    expect(newWaField).toHaveValue('6281944445555');
    await user.type(passCheckField, '123456');
    await user.click(within(openWaDialog).getByRole('button', { name: /Simpan Nomor Baru/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /Ubah Nomor WhatsApp/i }),
      ).not.toBeInTheDocument();
    });
    expect(await screen.findByText('6281944445555')).toBeInTheDocument();

    // Immediately attempting another WA change triggers 30-day cooldown notice in UI
    await user.click(screen.getByRole('button', { name: /Ubah Nomor WA/i }));
    const cooldownDialog = await screen.findByRole('dialog', { name: /Ubah Nomor WhatsApp/i });
    expect(within(cooldownDialog).getByText(/1x setiap 30 hari/i)).toBeInTheDocument();
  });
});
