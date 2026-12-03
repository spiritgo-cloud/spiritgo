import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import {
  createDemoSimulationState,
  loadSimState,
  saveSimState,
  SIM_STORAGE_KEY,
  simUpdateOrderStatus,
} from '../../services/localSimulationAdapter';
import { formatMonthlyOrderCode } from '../../utils/formatters';
import { __resetSoundStateForTests, SOUND_VOLUME_STORAGE_KEY } from '../../utils/sound';

const TEST_OPEN_WITA_MS = Date.parse('2026-11-28T10:00:00+08:00');

describe('SpiritGo UI integration flows (Seam D)', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(TEST_OPEN_WITA_MS);
    saveSimState(createDemoSimulationState(TEST_OPEN_WITA_MS));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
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
    expect(pulpenEl.compareDocumentPosition(romaEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
    await user.click(screen.getByRole('button', { name: /Checkout Pesanan Sekarang/i }));

    // Verify order confirmation modal displays item details, monthly order code, and cashier WA link
    const dialog = await screen.findByRole('dialog');
    const expectedCode = formatMonthlyOrderCode(3);
    expect(within(dialog).getByText(expectedCode)).toBeInTheDocument();
    expect(within(dialog).getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 × Rp 35\.000/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ambil jam 12 siang/i)).toBeInTheDocument();

    const waLink = within(dialog).getByRole('link', { name: /Kirim Notifikasi ke WA Kasir/i });
    expect(waLink.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/6287771998277\?text=/);

    // Navigate to Pesanan Saya and verify itemized breakdown renders on order cards
    await user.click(within(dialog).getByRole('button', { name: /Lihat di Pesanan Saya/i }));
    expect(await screen.findByText('Sabun Lifebuoy Cair 450ml')).toBeInTheDocument();
    expect(screen.getAllByText(/Rincian Pesanan/i).length).toBeGreaterThanOrEqual(2);
  });

  it('allows admin cashier to process live orders from PENDING to SIAP_DIAMBIL to SELESAI', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Masuk Anggota & Kasir/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));

    expect(await screen.findByRole('heading', { level: 1, name: /Antrean/i })).toBeInTheDocument();
    const pendingCardText = formatMonthlyOrderCode(2);
    const pendingCardEl = (await screen.findByText(pendingCardText)).closest('article');
    expect(pendingCardEl).not.toBeNull();
    const pendingCard = within(pendingCardEl!);

    expect(screen.queryByText(/WA Terkirim/i)).not.toBeInTheDocument();
    expect(pendingCard.queryByRole('link', { name: /WA Anggota/i })).not.toBeInTheDocument();
    expect(pendingCard.getByRole('button', { name: /Langsung Selesai/i })).toBeInTheDocument();

    const readyBtn = pendingCard.getByRole('button', { name: /Tandai Siap Diambil/i });
    await user.click(readyBtn);

    await waitFor(() => {
      expect(pendingCard.queryByRole('button', { name: /Tandai Siap Diambil/i })).not.toBeInTheDocument();
    });

    const waLink = await pendingCard.findByRole('link', { name: /WA Anggota/i });
    expect(waLink.getAttribute('href')).toContain('SIAP%20DIAMBIL');

    const completeBtn = pendingCard.getByRole('button', { name: /Selesaikan \(Sudah Input POS\)/i });
    await user.click(completeBtn);

    await waitFor(() => {
      expect(pendingCard.queryByRole('link', { name: /WA Anggota/i })).not.toBeInTheDocument();
      expect(pendingCard.getByText('Selesai')).toBeInTheDocument();
    });
  });

  it('opens Android Mockup Simulator via direct hash route, hides mockup button on Login, and toggles 5-screen showcase', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole('button', { name: /Model Android \(Mockup\)/i })).not.toBeInTheDocument();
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
    expect(screen.queryByText(/Produk tersedia di Koperasi Karyawan Spirit/i)).not.toBeInTheDocument();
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
    await user.click(await screen.findByRole('button', { name: /Checkout Pesanan Sekarang/i }));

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
    expect(decodedText.indexOf(code3)).toBeGreaterThan(decodedText.indexOf(`/#/admin/orders/${code2}`));
    expect(decodedText).toContain('*Subtotal Order 1:*');
    expect(decodedText).toContain('*Total Semua Pesanan (2 Order):*');

    // Individual cards show queued badge instead of separate WA links (prevents draft interleaving)
    expect(screen.queryByRole('link', { name: /Chat WA Kasir/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Masuk antrean WA gabungan/i)).toHaveLength(2);

    // Click combined WA send -> both orders lock permanently with explicit member-facing notice
    await user.click(sendBatchLink);
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Kirim 2 Pesanan ke WA Kasir/i })).not.toBeInTheDocument();
      expect(screen.getAllByText(/Sudah Lapor WA Kasir \(pukul \d{2}:\d{2}\)/i)).toHaveLength(2);
    });

    // Place a 3rd order (00004): 00002 & 00003 stay locked and NEVER appear in new WA text
    await user.click(within(desktopNav).getByRole('button', { name: /Beranda/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
    await user.click(await screen.findByRole('button', { name: /Checkout Pesanan Sekarang/i }));

    const dialog3 = await screen.findByRole('dialog');
    const code4 = formatMonthlyOrderCode(4);
    expect(within(dialog3).queryByText(/pesanan sebelumnya/i)).not.toBeInTheDocument();
    await user.click(within(dialog3).getByRole('button', { name: /Lihat di Pesanan Saya/i }));

    // Only ONE single WA link exists now (for 00004), and neither 00002 nor 00003 is re-sent
    const singleLinks = await screen.findAllByRole('link', { name: /Chat WA Kasir/i });
    expect(singleLinks).toHaveLength(1);
    const singleDecoded = decodeURIComponent((singleLinks[0].getAttribute('href') || '').split('?text=')[1] || '');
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

  it('allows admin to use all 3 member management menus: Edit, Reset PIN, and Aktif/Nonaktif', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Data Anggota/i }));

    expect(await screen.findByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.getByText('Rina Wijaya')).toBeInTheDocument();

    // 1. Edit Budi Santoso via three-dot kebab menu
    await user.click(screen.getByRole('button', { name: /Aksi untuk Budi Santoso/i }));
    const budiMenu = await screen.findByRole('menu', { name: /Menu aksi Budi Santoso/i });
    await user.click(within(budiMenu).getByRole('menuitem', { name: /Edit Data/i }));

    const editDialog = await screen.findByRole('dialog');
    const nameInput = within(editDialog).getByLabelText(/Nama Lengkap/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Budi Hartono');
    const waInput = within(editDialog).getByLabelText(/Nomor WhatsApp/i);
    await user.clear(waInput);
    await user.type(waInput, '6281999888777');
    await user.click(within(editDialog).getByRole('button', { name: /Simpan Perubahan/i }));

    expect(await screen.findByText('Budi Hartono')).toBeInTheDocument();
    expect(screen.getByText('6281999888777')).toBeInTheDocument();

    // 2. Reset PIN Rina Wijaya via three-dot kebab menu
    await user.click(screen.getByRole('button', { name: /Aksi untuk Rina Wijaya/i }));
    const rinaMenu1 = await screen.findByRole('menu', { name: /Menu aksi Rina Wijaya/i });
    await user.click(within(rinaMenu1).getByRole('menuitem', { name: /Reset PIN/i }));

    const resetDialog = await screen.findByRole('dialog');
    expect(within(resetDialog).getByText(/Rina Wijaya · NIK 10294/i)).toBeInTheDocument();
    const pinInput = within(resetDialog).getByLabelText(/PIN \/ Password Baru/i);
    await user.clear(pinInput);
    await user.type(pinInput, '654321');
    await user.click(within(resetDialog).getByRole('button', { name: /Perbarui PIN/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // 3. Nonaktifkan & Aktifkan kembali Rina Wijaya via three-dot kebab menu
    await user.click(screen.getByRole('button', { name: /Aksi untuk Rina Wijaya/i }));
    const rinaMenu2 = await screen.findByRole('menu', { name: /Menu aksi Rina Wijaya/i });
    await user.click(within(rinaMenu2).getByRole('menuitem', { name: /Nonaktifkan/i }));
    expect(await screen.findByText('Nonaktif')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Aksi untuk Rina Wijaya/i }));
    const rinaMenu3 = await screen.findByRole('menu', { name: /Menu aksi Rina Wijaya/i });
    await user.click(within(rinaMenu3).getByRole('menuitem', { name: /Aktifkan/i }));
    await waitFor(() => {
      expect(screen.queryByText('Nonaktif')).not.toBeInTheDocument();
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
    await user.click(await screen.findByRole('button', { name: /Checkout Pesanan Sekarang/i }));
    const earlyAlert = await screen.findByRole('alert');
    expect(earlyAlert).toHaveTextContent(/07:00 WITA/i);
    expect(earlyAlert).toHaveTextContent(/1 jam sebelum koperasi buka/i);

    // Simulate 16:40 WITA (> 16:30 latest) -> friendly AFTER_CLOSE_WINDOW message
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T16:40:00+08:00'));
    await user.click(screen.getByRole('button', { name: /Checkout Pesanan Sekarang/i }));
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
    await user.click(within(screen.getByRole('navigation', { name: /Navigasi anggota/i })).getByRole('button', { name: /Profil/i }));
    await user.click(await screen.findByRole('button', { name: /Keluar/i }));
    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));

    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan/i }));
    expect(screen.getByRole('tab', { name: /Pengaturan Toko/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Pengaturan Database/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('button', { name: /Kosongkan Semua Transaksi & Data Barang/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    expect(screen.getByRole('tab', { name: /Pengaturan Database/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByLabelText(/Nama Koperasi \/ Toko/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Status Koneksi Backend/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/001_spiritgo_schema\.sql/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Kosongkan Semua Transaksi & Data Barang/i }));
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
        await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
      );
      expect(screen.queryByText(/ditambahkan ke keranjang/i)).not.toBeInTheDocument();

      // Checkout -> no toast and NO member sound on own checkout
      const desktopNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
      await user.click(within(desktopNav).getByRole('button', { name: /Keranjang/i }));
      await user.click(await screen.findByRole('button', { name: /Checkout Pesanan Sekarang/i }));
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
      expect(within(readyBanner).getByRole('button', { name: /Lihat Pesanan/i })).toBeInTheDocument();
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Simulate cashier completing ord-init-2 -> MP3 plays on member screen & ready banner auto-clears
      nowMs += 3000;
      const stateBeforeDone = loadSimState();
      simUpdateOrderStatus(stateBeforeDone, 'ord-init-2', 'SELESAI', adminActor, nowMs);
      window.dispatchEvent(new StorageEvent('storage', { key: SIM_STORAGE_KEY }));

      await waitFor(() => {
        expect(playSpy).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(/sudah SIAP DIAMBIL di loket koperasi!/i)).not.toBeInTheDocument();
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

  it('allows admin to configure cashier notification volume and clear transactions only after password confirmation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    expect(await screen.findByText(/Volume Suara Notifikasi Kasir/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Volume suara notifikasi/i)).toHaveValue('100');
    expect(screen.queryByRole('button', { name: /Hapus Transaksi Pesanan Saja/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    await user.click(screen.getByRole('button', { name: /Hapus Transaksi Pesanan Saja/i }));
    const passInput = await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i);

    await user.type(passInput, 'salah123');
    await user.click(screen.getByRole('button', { name: /Ya, Hapus Transaksi Pesanan/i }));
    expect(await screen.findByText(/Password admin salah\./i)).toBeInTheDocument();

    await user.clear(passInput);
    await user.type(passInput, 'admin123');
    await user.click(screen.getByRole('button', { name: /Ya, Hapus Transaksi Pesanan/i }));
    expect(await screen.findByText(/Transaksi pesanan dihapus/i)).toBeInTheDocument();

    // Confirm catalog products are still intact while orders are empty
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Master Katalog/i,
      }),
    );
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
  });

  it('displays grouped store settings cards, validates 1h operational gap, and saves updated store settings', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    expect(await screen.findByRole('heading', { name: /Identitas & Kontak WhatsApp/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Jam Operasional WITA & Batas Pengambilan/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Status Layanan Pre-Order/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Volume Suara Notifikasi Kasir/i })).toBeInTheDocument();

    // Validate minimum 1-hour operational gap
    const closeHourSelect = screen.getByLabelText(/Jam Tutup Operasional \(WITA, 24 Jam\) \(Jam 24h\)/i);
    await user.selectOptions(closeHourSelect, '08');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(
      await screen.findByText(/Jam tutup operasional minimal 1 jam setelah jam buka\./i),
    ).toBeInTheDocument();

    // Set valid updated settings and verify live WITA preview + save
    const storeNameInput = screen.getByLabelText(/Nama Koperasi \/ Toko/i);
    await user.clear(storeNameInput);
    await user.type(storeNameInput, 'Koperasi Spirit Sejahtera');

    const waInput = screen.getByLabelText(/Nomor WhatsApp Admin Kasir/i);
    await user.clear(waInput);
    await user.type(waInput, '6281122334455');

    const openHourSelect = screen.getByLabelText(/Jam Buka Operasional \(WITA, 24 Jam\) \(Jam 24h\)/i);
    const openMinuteSelect = screen.getByLabelText(/Jam Buka Operasional \(WITA, 24 Jam\) \(Menit\)/i);
    await user.selectOptions(openHourSelect, '07');
    await user.selectOptions(openMinuteSelect, '30');
    await user.selectOptions(closeHourSelect, '18');
    expect(screen.getByText(/06:30–17:30 WITA/i)).toBeInTheDocument();

    const expiryInput = screen.getByLabelText(/Batas Waktu Pengambilan \(Menit\)/i);
    await user.clear(expiryInput);
    await user.type(expiryInput, '90');

    const preorderCheckbox = screen.getByRole('checkbox', { name: /Status Layanan Pre-Order/i });
    expect(preorderCheckbox).toBeChecked();
    await user.click(preorderCheckbox);
    expect(preorderCheckbox).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(await screen.findByText(/Pengaturan toko disimpan\./i)).toBeInTheDocument();

    // Switch to Pengaturan Database and back to verify persisted values
    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    await user.click(screen.getByRole('tab', { name: /Pengaturan Toko/i }));
    expect(screen.getByLabelText(/Nama Koperasi \/ Toko/i)).toHaveValue('Koperasi Spirit Sejahtera');
    expect(screen.getByLabelText(/Nomor WhatsApp Admin Kasir/i)).toHaveValue('6281122334455');
    expect(screen.getByLabelText(/Batas Waktu Pengambilan \(Menit\)/i)).toHaveValue(90);
    expect(screen.getByRole('checkbox', { name: /Status Layanan Pre-Order/i })).not.toBeChecked();
  });

  it('shows active storage mode, live record counts, and updates counts on maintenance actions in Pengaturan Database', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));

    expect(await screen.findByText(/Mode Penyimpanan Aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulasi Lokal/i)).toBeInTheDocument();

    const summaryRegion = screen.getByRole('region', { name: /Ringkasan Data Tersimpan/i });
    expect(within(summaryRegion).getByText('Kategori').parentElement).toHaveTextContent('17');
    expect(within(summaryRegion).getByText('Produk').parentElement).toHaveTextContent('14');
    expect(within(summaryRegion).getByText('Anggota').parentElement).toHaveTextContent('3');
    expect(within(summaryRegion).getByText('Pesanan').parentElement).toHaveTextContent('3');
    expect(within(summaryRegion).getByText('Riwayat Import POS').parentElement).toHaveTextContent('1');

    // Clear orders only -> Pesanan count drops to 0 while catalog & users stay intact
    await user.click(screen.getByRole('button', { name: /Hapus Transaksi Pesanan Saja/i }));
    await user.type(
      await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i),
      'admin123',
    );
    await user.click(screen.getByRole('button', { name: /Ya, Hapus Transaksi Pesanan/i }));
    expect(await screen.findByText(/Transaksi pesanan dihapus/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(within(summaryRegion).getByText('Pesanan').parentElement).toHaveTextContent('0');
    });
    expect(within(summaryRegion).getByText('Kategori').parentElement).toHaveTextContent('17');
    expect(within(summaryRegion).getByText('Produk').parentElement).toHaveTextContent('14');
    expect(within(summaryRegion).getByText('Anggota').parentElement).toHaveTextContent('3');

    // Load demo simulation data -> logs out to login screen with toast, and logging back in shows restored 3 orders
    await user.click(screen.getByRole('button', { name: /Muat Contoh Data Simulasi \(Demo\)/i }));
    expect(
      await screen.findByText(/Contoh data barang & transaksi simulasi berhasil dimuat\./i),
    ).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Admin \/ Kasir · NIK 90001/i }));
    const nextAdminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(nextAdminNav).getByRole('button', { name: /Pengaturan Toko/i }));
    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    const restoredSummary = screen.getByRole('region', { name: /Ringkasan Data Tersimpan/i });
    expect(within(restoredSummary).getByText('Pesanan').parentElement).toHaveTextContent('3');
  });
});
