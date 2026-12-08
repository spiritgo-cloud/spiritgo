import * as XLSX from 'xlsx';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../../App';
import { loadSimState, saveSimState } from '../../services/localSimulationAdapter';
import { setupSpiritGoFlowClock } from './testHelpers';

describe('SpiritGo admin members and settings UI flows (Seam D)', () => {
  setupSpiritGoFlowClock();

  it('allows admin to use all 3 member management menus: Edit, Reset PIN, and Aktif/Nonaktif', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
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
    expect(within(resetDialog).getByText(/Rina Wijaya · No\. Anggota 10294/i)).toBeInTheDocument();
    const pinInput = within(resetDialog).getByLabelText(/PIN \/ Password Baru/i);
    await user.clear(pinInput);
    await user.type(pinInput, 'Spirit@99');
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

  it('allows admin to configure cashier notification volume and clear transactions only after password confirmation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    expect(await screen.findByText(/Volume Suara Notifikasi Kasir/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Volume suara notifikasi/i)).toHaveValue('100');
    expect(
      screen.queryByRole('heading', { name: /Pemeliharaan Data Toko/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    await user.click(screen.getByLabelText(/Transaksi Pesanan & Reset Nomor Antrian/i));
    await user.click(screen.getByRole('button', { name: /Hapus Data Terpilih \(2 item\)/i }));
    const passInput = await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i);
    const phraseInput = screen.getByLabelText(/Verifikasi Ganda/i);

    await user.type(passInput, 'salah123');
    await user.type(phraseInput, 'HAPUS TRANSAKSI');
    await user.click(screen.getByRole('button', { name: /Ya, Bersihkan 2 Data Terpilih/i }));
    expect(await screen.findByText(/Password admin salah\./i)).toBeInTheDocument();

    await user.clear(passInput);
    await user.type(passInput, 'admin123');
    await user.click(screen.getByRole('button', { name: /Ya, Bersihkan 2 Data Terpilih/i }));
    expect(await screen.findByText(/Data terpilih berhasil dibersihkan/i)).toBeInTheDocument();

    // Confirm catalog products are still intact while orders are empty
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Master Katalog/i,
      }),
    );
    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();
  });

  it('allows admin to download template and bulk upload members via Excel with skip/error preview and sequential creation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Data Anggota/i }));

    expect(await screen.findByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Unduh Template \(\.xlsx\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Upload Massal/i }));
    const dialog = await screen.findByRole('dialog');

    const ws = XLSX.utils.json_to_sheet([
      {
        nik: 10301,
        nama_lengkap: 'Dewi Lestari',
        no_wa: '081234567890',
        role: '',
        password: '',
      },
      {
        nik: '10302',
        nama_lengkap: 'Andi Kasir',
        no_wa: '81398765499',
        role: 'admin',
        password: 'Password@88',
      },
      {
        nik: '10293',
        nama_lengkap: 'Budi Jangan Ditimpa',
        no_wa: '081100001111',
        role: 'admin',
        password: 'password99',
      },
      {
        nik: '10301',
        nama_lengkap: 'Dewi Duplikat',
        no_wa: '081200009999',
        role: 'anggota',
        password: '123456',
      },
      {
        nik: '10303',
        nama_lengkap: 'PIN Pendek',
        no_wa: '',
        role: 'anggota',
        password: '123',
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Anggota');
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxFile = new File([xlsxBytes], 'anggota_massal.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const fileInput = within(dialog).getByLabelText(/Pilih file spreadsheet anggota/i);
    await user.upload(fileInput, xlsxFile);

    // Preview table renders classifications
    expect(await within(dialog).findByText('Dewi Lestari')).toBeInTheDocument();
    expect(within(dialog).getByText('6281234567890')).toBeInTheDocument();
    expect(within(dialog).getByText('Andi Kasir')).toBeInTheDocument();
    expect(within(dialog).getByText('Budi Jangan Ditimpa')).toBeInTheDocument();
    expect(within(dialog).getByText('Dewi Duplikat')).toBeInTheDocument();
    expect(within(dialog).getByText('PIN Pendek')).toBeInTheDocument();

    expect(within(dialog).getByText(/2 Baru/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 Dilewati/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 Error/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Simpan 2 Anggota Baru/i }));

    // Final summary displayed in modal
    expect(await within(dialog).findByText(/2 Berhasil Ditambahkan/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 Dilewati/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Selesai & Tutup/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // New members appear in table; existing member 10293 remains untouched
    expect(await screen.findByText('Dewi Lestari')).toBeInTheDocument();
    expect(screen.getByText('Andi Kasir')).toBeInTheDocument();
    expect(screen.getByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.queryByText('Budi Jangan Ditimpa')).not.toBeInTheDocument();
    expect(screen.queryByText('Dewi Duplikat')).not.toBeInTheDocument();
    expect(screen.queryByText('PIN Pendek')).not.toBeInTheDocument();

    // Verify persisted state in simulation storage
    const sim = loadSimState();
    const budi = sim.users.find((u) => u.nik === '10293');
    expect(budi?.nama_lengkap).toBe('Budi Santoso');
    expect(budi?.role).toBe('anggota');
    const dewi = sim.users.find((u) => u.nik === '10301');
    expect(dewi?.password).toBe('Spirit@123');
    expect(dewi?.no_wa).toBe('6281234567890');
  });

  it('displays grouped store settings cards, validates 1h operational gap, and saves updated store settings', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    expect(
      await screen.findByRole('heading', { name: /Identitas, Kontak & Loket Pengambilan/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Jam Operasional WITA & Batas Pengambilan/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Status Layanan Pre-Order & Batas Checkout/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Katalog, Tampilan Stok & Default Import POS/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Volume Suara Notifikasi Kasir/i }),
    ).toBeInTheDocument();

    // Validate minimum 1-hour operational gap
    const closeHourSelect = screen.getByLabelText(
      /Jam Tutup Operasional \(WITA, 24 Jam\) \(Jam 24h\)/i,
    );
    await user.selectOptions(closeHourSelect, '08');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(
      await screen.findByText(/Jam tutup operasional minimal 1 jam setelah jam buka\./i),
    ).toBeInTheDocument();

    // Set valid operational hours, then validate minimum 30-minute Jam Checkout gap
    const openHourSelect = screen.getByLabelText(
      /Jam Buka Operasional \(WITA, 24 Jam\) \(Jam 24h\)/i,
    );
    const openMinuteSelect = screen.getByLabelText(
      /Jam Buka Operasional \(WITA, 24 Jam\) \(Menit\)/i,
    );
    await user.selectOptions(openHourSelect, '07');
    await user.selectOptions(openMinuteSelect, '30');
    await user.selectOptions(closeHourSelect, '18');

    const checkoutStartHourSelect = screen.getByLabelText(
      /Jam Mulai Checkout \(WITA, 24 Jam\) \(Jam 24h\)/i,
    );
    const checkoutStartMinuteSelect = screen.getByLabelText(
      /Jam Mulai Checkout \(WITA, 24 Jam\) \(Menit\)/i,
    );
    const checkoutEndHourSelect = screen.getByLabelText(
      /Jam Akhir Checkout \(WITA, 24 Jam\) \(Jam 24h\)/i,
    );
    const checkoutEndMinuteSelect = screen.getByLabelText(
      /Jam Akhir Checkout \(WITA, 24 Jam\) \(Menit\)/i,
    );
    await user.selectOptions(checkoutEndHourSelect, '07');
    await user.selectOptions(checkoutEndMinuteSelect, '15');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(
      await screen.findByText(/Jam akhir checkout minimal 30 menit setelah jam mulai checkout\./i),
    ).toBeInTheDocument();

    // Verify unsaved-changes guard + Reset + validation against whitespace name and invalid WA number
    const storeNameInput = screen.getByLabelText(/Nama Koperasi \/ Toko/i);
    await user.clear(storeNameInput);
    await user.type(storeNameInput, '   ');
    expect(screen.getByText(/Ada perubahan belum disimpan/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reset/i }));
    expect(storeNameInput).toHaveValue('Koperasi Karyawan Spirit');

    await user.clear(storeNameInput);
    await user.type(storeNameInput, '   ');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(
      await screen.findByText(/Nama koperasi \/ toko minimal 2 karakter dan tidak boleh kosong\./i),
    ).toBeInTheDocument();

    // Set valid updated settings including custom Jam Checkout and verify live WITA preview + save
    await user.clear(storeNameInput);
    await user.type(storeNameInput, 'Koperasi Spirit Sejahtera');

    const waInput = screen.getByLabelText(/Nomor WhatsApp Admin Kasir/i);
    await user.clear(waInput);
    await user.type(waInput, 'abc-08');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(
      await screen.findByText(/Nomor WhatsApp Admin Kasir harus berupa nomor seluler/i),
    ).toBeInTheDocument();

    await user.clear(waInput);
    await user.type(waInput, '0811-2233-4455');

    await user.selectOptions(checkoutStartHourSelect, '06');
    await user.selectOptions(checkoutStartMinuteSelect, '00');
    await user.selectOptions(checkoutEndHourSelect, '18');
    await user.selectOptions(checkoutEndMinuteSelect, '30');
    expect(screen.getByText(/06:00–18:30 WITA/i)).toBeInTheDocument();

    const expirySelect = screen.getByLabelText(/Batas Waktu Pengambilan/i) as HTMLSelectElement;
    expect(Array.from(expirySelect.options).map((o) => o.value)).toEqual([
      '15',
      '30',
      '45',
      '60',
      '90',
      '120',
      '180',
      '240',
      '300',
      '360',
      '420',
      '480',
      '540',
      '600',
      '660',
      '720',
      'custom',
    ]);
    await user.selectOptions(expirySelect, 'custom');
    const customExpiryInput = screen.getByLabelText(/Durasi Kustom \(5–720 menit\)/i);
    await user.clear(customExpiryInput);
    await user.type(customExpiryInput, '50');

    const lowStockInput = screen.getByLabelText(/Ambang Batas Stok Menipis/i);
    await user.clear(lowStockInput);
    await user.type(lowStockInput, '8');

    const pickupLocInput = screen.getByLabelText(/Lokasi Loket & Info Pengambilan/i);
    await user.clear(pickupLocInput);
    await user.type(pickupLocInput, 'Loket Koperasi Lt. 2');

    const preorderCheckbox = screen.getByRole('checkbox', { name: /Status Layanan Pre-Order/i });
    expect(preorderCheckbox).toBeChecked();
    await user.click(preorderCheckbox);
    expect(preorderCheckbox).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(await screen.findByText(/Pengaturan toko disimpan\./i)).toBeInTheDocument();

    // Switch to Pengaturan Database and back to verify persisted values
    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    await user.click(screen.getByRole('tab', { name: /Pengaturan Toko/i }));
    expect(screen.getByLabelText(/Nama Koperasi \/ Toko/i)).toHaveValue(
      'Koperasi Spirit Sejahtera',
    );
    expect(screen.getByLabelText(/Nomor WhatsApp Admin Kasir/i)).toHaveValue('6281122334455');
    expect(screen.getByLabelText(/Lokasi Loket & Info Pengambilan/i)).toHaveValue(
      'Loket Koperasi Lt. 2',
    );
    expect(screen.getByLabelText(/Batas Waktu Pengambilan/i)).toHaveValue('custom');
    expect(screen.getByLabelText(/Durasi Kustom \(5–720 menit\)/i)).toHaveValue(50);
    expect(loadSimState().settings.pickup_expiry_minutes).toBe(50);
    expect(screen.getByLabelText(/Ambang Batas Stok Menipis/i)).toHaveValue(8);
    expect(screen.getByLabelText(/Jam Mulai Checkout \(WITA, 24 Jam\) \(Jam 24h\)/i)).toHaveValue(
      '06',
    );
    expect(screen.getByLabelText(/Jam Akhir Checkout \(WITA, 24 Jam\) \(Jam 24h\)/i)).toHaveValue(
      '18',
    );
    expect(screen.getByLabelText(/Jam Akhir Checkout \(WITA, 24 Jam\) \(Menit\)/i)).toHaveValue(
      '30',
    );
    expect(screen.getByRole('checkbox', { name: /Status Layanan Pre-Order/i })).not.toBeChecked();
  }, 15_000);

  it('shows active storage mode, live record counts, and updates counts on maintenance actions in Pengaturan Database', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Pengaturan Toko/i }));

    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));

    expect(await screen.findByText(/Mode Penyimpanan Aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulasi Lokal/i)).toBeInTheDocument();

    const summaryRegion = screen.getByRole('region', { name: /Ringkasan Data Tersimpan/i });
    expect(within(summaryRegion).getByText('Kategori').parentElement).toHaveTextContent('17');
    expect(within(summaryRegion).getByText('Produk').parentElement).toHaveTextContent('14');
    expect(within(summaryRegion).getByText('Anggota').parentElement).toHaveTextContent('4');
    expect(within(summaryRegion).getByText('Pesanan').parentElement).toHaveTextContent('3');
    expect(within(summaryRegion).getByText('Riwayat Import POS').parentElement).toHaveTextContent(
      '1',
    );
    expect(within(summaryRegion).getByText('Log Antrean WA').parentElement).toHaveTextContent('1');
    expect(within(summaryRegion).getByText('Log Aktivitas').parentElement).toHaveTextContent('0');

    // 1. Light selective tick (Riwayat Import POS) requires Admin password only (no phrase)
    await user.click(screen.getByLabelText(/Riwayat Import Stok POS/i));
    await user.click(screen.getByRole('button', { name: /Hapus Data Terpilih \(1 item\)/i }));
    expect(screen.queryByLabelText(/Verifikasi Ganda/i)).not.toBeInTheDocument();
    await user.type(
      await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i),
      'admin123',
    );
    await user.click(screen.getByRole('button', { name: /Ya, Bersihkan 1 Data Terpilih/i }));
    expect(await screen.findByText(/Data terpilih berhasil dibersihkan/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(within(summaryRegion).getByText('Riwayat Import POS').parentElement).toHaveTextContent(
        '0',
      );
    });
    expect(within(summaryRegion).getByText('Pesanan').parentElement).toHaveTextContent('3');

    // 2. Tick Transaksi Pesanan -> auto-ticks & locks Log Antrean WA + requires HAPUS TRANSAKSI + resets counter to 1
    await user.click(screen.getByLabelText(/Transaksi Pesanan & Reset Nomor Antrian/i));
    const waOutboxCheckbox = screen.getByLabelText(/Log Antrean WhatsApp/i) as HTMLInputElement;
    expect(waOutboxCheckbox).toBeChecked();
    expect(waOutboxCheckbox).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /Hapus Data Terpilih \(2 item\)/i }));
    await user.type(
      await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i),
      'admin123',
    );
    await user.type(
      screen.getByLabelText(/Verifikasi Ganda: Ketik HAPUS TRANSAKSI/i),
      'HAPUS TRANSAKSI',
    );
    await user.click(screen.getByRole('button', { name: /Ya, Bersihkan 2 Data Terpilih/i }));
    await waitFor(() => {
      expect(within(summaryRegion).getByText('Pesanan').parentElement).toHaveTextContent('0');
    });
    expect(within(summaryRegion).getByText('Kategori').parentElement).toHaveTextContent('17');
    expect(within(summaryRegion).getByText('Produk').parentElement).toHaveTextContent('14');
    expect(within(summaryRegion).getByText('Anggota').parentElement).toHaveTextContent('4');
    expect(loadSimState().orderSeq).toBe(1);

    // 3. Ticking & unticking Katalog Produk Total must cleanly release auto-ticked dependents
    const productsCheckbox = screen.getByLabelText(/Katalog Produk Total/i) as HTMLInputElement;
    const txCheckbox = screen.getByLabelText(
      /Transaksi Pesanan & Reset Nomor Antrian/i,
    ) as HTMLInputElement;
    await user.click(productsCheckbox);
    expect(txCheckbox).toBeChecked();
    expect(txCheckbox).toBeDisabled();
    await user.click(productsCheckbox);
    expect(txCheckbox).not.toBeChecked();
    expect(txCheckbox).toBeEnabled();
    expect(waOutboxCheckbox).not.toBeChecked();

    // Re-tick Katalog Produk Total -> auto-locks critical dependencies + enforces HAPUS SEMUA PRODUK
    await user.click(productsCheckbox);
    expect(txCheckbox).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Hapus Data Terpilih/i }));
    await user.type(
      await screen.findByLabelText(/Masukkan Password Admin untuk Konfirmasi/i),
      'admin123',
    );
    const phraseInput = screen.getByLabelText(/Verifikasi Ganda: Ketik HAPUS SEMUA PRODUK/i);
    await user.type(phraseInput, 'HAPUS TRANSAKSI');
    const confirmCriticalBtn = screen.getByRole('button', { name: /Ya, Bersihkan/i });
    expect(confirmCriticalBtn).toBeDisabled();
    await user.clear(phraseInput);
    await user.type(phraseInput, 'HAPUS SEMUA PRODUK');
    expect(confirmCriticalBtn).toBeEnabled();
    await user.click(confirmCriticalBtn);
    await waitFor(() => {
      expect(within(summaryRegion).getByText('Produk').parentElement).toHaveTextContent('0');
    });

    // Load demo simulation data -> logs out to login screen with toast, and logging back in shows restored 3 orders
    await user.click(screen.getByRole('button', { name: /Muat Contoh Data Simulasi \(Demo\)/i }));
    expect(
      await screen.findByText(/Contoh data barang & transaksi simulasi berhasil dimuat\./i),
    ).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const nextAdminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(nextAdminNav).getByRole('button', { name: /Pengaturan Toko/i }));
    await user.click(screen.getByRole('tab', { name: /Pengaturan Database/i }));
    const restoredSummary = screen.getByRole('region', { name: /Ringkasan Data Tersimpan/i });
    expect(within(restoredSummary).getByText('Pesanan').parentElement).toHaveTextContent('3');
  });

  it('grants Kasir operational access without Pengaturan Database, protects Admin accounts, and logs settings/member edits without member actions', async () => {
    const seeded = loadSimState();
    seeded.users.push({
      id: 'user-kasir-2',
      nik: '90003',
      nama_lengkap: 'Kasir Kedua',
      no_wa: '6281211112222',
      role: 'kasir',
      is_active: true,
      password: 'password1',
      created_at: '2026-11-28T00:00:00Z',
    });
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);

    // First make an order checkout as Member -> must NEVER appear in staff activity log
    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));
    await user.click(
      await screen.findByRole('button', { name: /Masukkan Minyak Goreng Bimoli 2L ke keranjang/i }),
    );
    const memberNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(memberNav).getByRole('button', { name: /Profil/i }));
    await user.click(await screen.findByRole('button', { name: /Keluar/i }));

    // Log in as Kasir (NIK 90002)
    await user.click(await screen.findByRole('button', { name: /Kasir · No\. Anggota 90002/i }));
    const staffNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });

    // 1. Kasir cannot access Pengaturan Database, Admin-only identity inputs are locked, but operational settings CAN be saved
    await user.click(within(staffNav).getByRole('button', { name: /Pengaturan Toko/i }));
    expect(screen.queryByRole('tab', { name: /Pengaturan Database/i })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /WhatsApp Otomatis/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nama Koperasi \/ Toko/i)).toBeDisabled();
    expect(screen.getByLabelText(/Nomor WhatsApp Admin Kasir/i)).toBeDisabled();
    expect(screen.getByLabelText(/URL Domain Web Kasir/i)).toBeDisabled();

    const pickupLocInput = screen.getByLabelText(/Lokasi Loket & Info Pengambilan/i);
    await user.clear(pickupLocInput);
    await user.type(pickupLocInput, 'Loket Samping Gudang');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(await screen.findByText(/Pengaturan toko disimpan\./i)).toBeInTheDocument();

    // 2. Kasir sees ONLY own Kasir account + Anggota; Admin & other Kasir are completely hidden; can only add/upload Anggota
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Data Anggota/i,
      }),
    );
    expect(await screen.findByText('Budi Santoso')).toBeInTheDocument();
    const memberTable = screen.getByRole('table');
    expect(within(memberTable).getByText('Andi Pratama (Kasir)')).toBeInTheDocument();
    expect(within(memberTable).queryByText('Siti Rahma (Admin)')).not.toBeInTheDocument();
    expect(within(memberTable).queryByText('Kasir Kedua')).not.toBeInTheDocument();

    const searchMemberInput = screen.getByPlaceholderText(/Cari nama, no\. anggota, atau no\. WA/i);
    await user.type(searchMemberInput, '90001');
    expect(within(memberTable).queryByText('Siti Rahma (Admin)')).not.toBeInTheDocument();
    await user.clear(searchMemberInput);

    await user.click(screen.getByRole('button', { name: /Tambah Anggota/i }));
    const roleSelect = screen.getByLabelText(/Peran/i) as HTMLSelectElement;
    const roleOptions = Array.from(roleSelect.options).map((o) => o.value);
    expect(roleOptions).toEqual(['anggota']);
    await user.click(screen.getByRole('button', { name: /Tutup form anggota/i }));

    // Edit Budi (Anggota) -> recorded in Log Aktivitas
    const budiRow = screen.getByText('Budi Santoso').closest('tr')!;
    await user.click(within(budiRow).getByRole('button', { name: /Aksi untuk Budi Santoso/i }));
    await user.click(screen.getByRole('menuitem', { name: /Edit Data/i }));
    const budiNameInput = screen.getByLabelText(/Nama Lengkap/i);
    await user.clear(budiNameInput);
    await user.type(budiNameInput, 'Budi Santoso Edit');
    await user.click(screen.getByRole('button', { name: /Simpan Perubahan/i }));

    // 3. Log Aktivitas shows Kasir logs, filters cleanly, and excludes Anggota
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Log Aktivitas/i,
      }),
    );
    expect(await screen.findByText(/Memperbarui Pengaturan Toko/i)).toBeInTheDocument();
    expect(screen.getByText(/Mengedit akun Budi Santoso Edit/i)).toBeInTheDocument();
    expect(screen.queryByText(/SPG-/i)).not.toBeInTheDocument();
  });

  it('manages WhatsApp Otomatis tab (QR display, preset/toggles, retry failed log, logout command) for staff', async () => {
    const seeded = loadSimState();
    seeded.waBridgeStatus = {
      id: 1,
      connection_state: 'WAITING_QR',
      connected_phone: '',
      qr_string: '2@MOCK-BAILEYS-QR-TOKEN-XYZ',
      qr_updated_at: new Date().toISOString(),
      last_heartbeat_at: new Date().toISOString(),
      command: 'NONE',
      updated_at: new Date().toISOString(),
    };
    const budiOrder = seeded.orders.find((o) => o.status === 'PENDING')!;
    seeded.waOutbox.unshift({
      id: 'outbox-fail-test',
      order_id: budiOrder.id,
      event_type: 'CHECKOUT_NOTIFY_ADMIN',
      target_user_id: null,
      target_phone: '6287771998277',
      payload: { order_code: budiOrder.order_code },
      message_body: null,
      status: 'FAILED',
      attempts: 3,
      max_attempts: 3,
      last_error: 'Koneksi WA terputus sementara',
      scheduled_at: new Date().toISOString(),
      sent_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Kasir · No\. Anggota 90002/i }));

    const staffNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(staffNav).getByRole('button', { name: /Pengaturan Toko/i }));
    await user.click(screen.getByRole('tab', { name: /WhatsApp Otomatis/i }));

    expect(await screen.findByText(/Menunggu Scan QR/i)).toBeInTheDocument();
    expect(
      await screen.findByAltText(/QR Code Tautan WhatsApp Baileys Bridge/i),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Preset Kecepatan Pengiriman/i), 'SANTAI');
    const cancelledToggle = screen.getByLabelText(/Notif Dibatalkan Kasir ke Anggota/i);
    expect(cancelledToggle).not.toBeChecked();
    await user.click(cancelledToggle);
    await user.selectOptions(screen.getByLabelText(/Cooldown Auto-Reply per Pengirim/i), '12');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan WhatsApp/i }));
    expect(loadSimState().settings.wa_speed_preset).toBe('SANTAI');
    expect(loadSimState().settings.wa_auto_cancelled_member).toBe(true);
    expect(loadSimState().settings.wa_inbound_cooldown_hours).toBe(12);

    // Retry failed outbox item resets attempts to 0 and status to PENDING
    const logRegion = screen.getByRole('region', { name: /Log Antrean WhatsApp Terakhir/i });
    expect(within(logRegion).getByText('Koneksi WA terputus sementara')).toBeInTheDocument();
    await user.click(within(logRegion).getByRole('button', { name: /Kirim Ulang/i }));
    await waitFor(() => {
      expect(
        within(logRegion).queryByText('Koneksi WA terputus sementara'),
      ).not.toBeInTheDocument();
    });
    expect(loadSimState().waOutbox.find((q) => q.id === 'outbox-fail-test')?.status).toBe(
      'PENDING',
    );

    // Request QR / Putus Sesi updates command='LOGOUT'
    await user.click(screen.getByRole('button', { name: /Minta QR \/ Putus Sesi/i }));
    await waitFor(() => {
      expect(loadSimState().waBridgeStatus.command).toBe('LOGOUT');
    });
  });

  it('filters WhatsApp outbox logs by WITA Month/Year (defaulting to latest month), 5 status tabs, and 30/page pagination', async () => {
    const seeded = loadSimState();
    const nowIso = new Date().toISOString();
    seeded.waOutbox = [
      {
        id: 'ob-dec-queued',
        order_id: 'ord-dec-10',
        event_type: 'READY_NOTIFY_MEMBER',
        target_user_id: 'user-rina',
        target_phone: '6281377788899',
        payload: { order_code: 'SPG-1200010' },
        status: 'PENDING',
        attempts: 0,
        max_attempts: 3,
        last_error: null,
        scheduled_at: nowIso,
        sent_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'ob-dec-skipped',
        order_id: 'ord-dec-11',
        event_type: 'READY_NOTIFY_MEMBER',
        target_user_id: 'user-rina',
        target_phone: '6281377788899',
        payload: { order_code: 'SPG-1200011' },
        status: 'SKIPPED',
        attempts: 0,
        max_attempts: 3,
        last_error: 'Order sudah selesai',
        scheduled_at: nowIso,
        sent_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      },
      ...Array.from({ length: 33 }, (_, idx) => ({
        id: `ob-nov-${idx + 1}`,
        order_id: `ord-nov-${idx + 1}`,
        event_type: 'CHECKOUT_NOTIFY_ADMIN' as const,
        target_user_id: null,
        target_phone: '6287771998277',
        payload: { order_code: `SPG-11${String(idx + 1).padStart(5, '0')}` },
        status: (idx === 0 ? 'FAILED' : 'SENT') as 'FAILED' | 'SENT',
        attempts: idx === 0 ? 3 : 1,
        max_attempts: 3,
        last_error: idx === 0 ? 'Gagal kirim November' : null,
        scheduled_at: `2026-11-${String((idx % 25) + 1).padStart(2, '0')}T03:00:00Z`,
        sent_at: idx === 0 ? null : `2026-11-${String((idx % 25) + 1).padStart(2, '0')}T03:01:00Z`,
        created_at: `2026-11-${String((idx % 25) + 1).padStart(2, '0')}T03:00:00Z`,
        updated_at: `2026-11-${String((idx % 25) + 1).padStart(2, '0')}T03:01:00Z`,
      })),
    ];
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Kasir · No\. Anggota 90002/i }));
    const staffNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(staffNav).getByRole('button', { name: /Pengaturan Toko/i }));
    await user.click(screen.getByRole('tab', { name: /WhatsApp Otomatis/i }));

    const logRegion = await screen.findByRole('region', { name: /Log Antrean WhatsApp Terakhir/i });

    // Opsi 1: defaults to latest WITA period (2026 / 12) and "Semua" status tab
    const yearSelect = within(logRegion).getByLabelText(
      /Filter tahun log WhatsApp/i,
    ) as HTMLSelectElement;
    const monthSelect = within(logRegion).getByLabelText(
      /Filter bulan log WhatsApp/i,
    ) as HTMLSelectElement;
    expect(yearSelect.value).toBe('2026');
    expect(monthSelect.value).toBe('12');
    expect(within(logRegion).getByText('SPG-1200010')).toBeInTheDocument();
    expect(within(logRegion).getByText('SPG-1200011')).toBeInTheDocument();
    expect(within(logRegion).queryByText('SPG-1100001')).not.toBeInTheDocument();

    // Multi-tab status: 5 tabs (Semua, Antre, Terkirim, Gagal, Dilewati)
    const statusTablist = within(logRegion).getByRole('tablist', {
      name: /Filter status log antrean WhatsApp/i,
    });
    expect(within(statusTablist).getByRole('tab', { name: /Semua \(2\)/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(within(statusTablist).getByRole('tab', { name: /Dilewati \(1\)/i }));
    expect(within(logRegion).getByText('SPG-1200011')).toBeInTheDocument();
    expect(within(logRegion).queryByText('SPG-1200010')).not.toBeInTheDocument();

    // Switch to November 2026 -> 33 logs -> paginated per 30/halaman
    await user.selectOptions(monthSelect, '11');
    await user.click(within(statusTablist).getByRole('tab', { name: /Semua \(33\)/i }));
    expect(within(logRegion).getByText(/Menampilkan 1–30 dari 33 log/i)).toBeInTheDocument();
    expect(within(logRegion).getByText(/Halaman 1 \/ 2/i)).toBeInTheDocument();

    await user.click(within(logRegion).getByRole('button', { name: /Halaman log berikutnya/i }));
    expect(within(logRegion).getByText(/Menampilkan 31–33 dari 33 log/i)).toBeInTheDocument();
    expect(within(logRegion).getByText('Gagal kirim November')).toBeInTheDocument();

    // Switch status tab to Gagal (1) in November
    await user.click(within(statusTablist).getByRole('tab', { name: /Gagal \(1\)/i }));
    expect(within(logRegion).getByText('SPG-1100001')).toBeInTheDocument();
  });

  it('reflects store_name, store_announcement banner, and safe_status stock display on Member Catalog', async () => {
    const seeded = loadSimState();
    seeded.settings.store_name = 'Koperasi Maju Jaya';
    seeded.settings.store_announcement = 'Promo gajian: diskon minyak goreng minggu ini!';
    seeded.settings.stock_display_mode = 'safe_status';
    seeded.settings.low_stock_threshold = 5;
    seeded.settings.pickup_expiry_minutes = 45;
    saveSimState(seeded);

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

    expect(
      await screen.findByRole('heading', { name: /Belanja Koperasi Maju Jaya/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Batas Ambil 45 menit/i)).toBeInTheDocument();
    expect(screen.getByText(/Promo gajian: diskon minyak goreng minggu ini!/i)).toBeInTheDocument();
    expect(screen.getAllByText('Tersedia').length).toBeGreaterThanOrEqual(1);
  });
});
