import * as XLSX from 'xlsx';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../../App';
import { formatRupiah } from '../../utils/formatters';
import { setupSpiritGoFlowClock } from './testHelpers';

describe('SpiritGo admin catalog & POS import UI flows (Seam D)', () => {
  setupSpiritGoFlowClock();

  it('renders Master Katalog categories as a single-row table with direct position move, 1-step up/down, and edit/delete protection', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Master Katalog/i }));

    await user.click(await screen.findByRole('tab', { name: /^Kategori \(17\)$/i }));

    const table = await screen.findByRole('table', { name: /Daftar kategori/i });
    const getBodyRows = () => within(table).getAllByRole('row').slice(1);

    expect(getBodyRows()).toHaveLength(17);
    expect(within(getBodyRows()[0]).getByText('Sembako & Bumbu')).toBeInTheDocument();
    expect(within(getBodyRows()[16]).getByText('Lainnya')).toBeInTheDocument();
    const lainnyaBadge = getBodyRows()[16].querySelector('span[style*="color"]');
    expect((lainnyaBadge as HTMLElement | null)?.style.color).toBe('rgb(189, 75, 229)');

    // Direct position jump: move Lainnya (#17) directly to position 1
    const lainnyaSelect = within(getBodyRows()[16]).getByRole('combobox', {
      name: /Posisi urutan Lainnya/i,
    });
    expect(lainnyaSelect).toHaveValue('17');
    await user.selectOptions(lainnyaSelect, '1');

    await waitFor(() => {
      const rowsAfterJump = getBodyRows();
      expect(within(rowsAfterJump[0]).getByText('Lainnya')).toBeInTheDocument();
      expect(within(rowsAfterJump[1]).getByText('Sembako & Bumbu')).toBeInTheDocument();
    });
    expect(
      within(getBodyRows()[0]).getByRole('combobox', { name: /Posisi urutan Lainnya/i }),
    ).toHaveValue('1');

    // 1-step move down: move Lainnya from #1 to #2
    await user.click(
      within(getBodyRows()[0]).getByRole('button', { name: /Turunkan urutan Lainnya/i }),
    );
    await waitFor(() => {
      const rowsAfterDown = getBodyRows();
      expect(within(rowsAfterDown[0]).getByText('Sembako & Bumbu')).toBeInTheDocument();
      expect(within(rowsAfterDown[1]).getByText('Lainnya')).toBeInTheDocument();
    });

    // In-use category delete protection
    await user.click(
      within(getBodyRows()[0]).getByRole('button', { name: /Hapus kategori Sembako & Bumbu/i }),
    );
    expect(await screen.findByText(/Kategori masih dipakai produk/i)).toBeInTheDocument();

    // Create and delete an empty category from the table view
    await user.click(screen.getByRole('button', { name: /Tambah Kategori/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('spirit-fade-in');
    expect((dialog.firstElementChild as HTMLElement | null)?.className).toContain(
      'spirit-modal-in',
    );
    expect(within(dialog).getAllByRole('button', { name: /^Warna #/i })).toHaveLength(12);
    await user.type(within(dialog).getByRole('textbox'), 'Kategori Baru Uji');
    await user.click(within(dialog).getByRole('button', { name: /Simpan Kategori/i }));

    await waitFor(() => {
      expect(getBodyRows()).toHaveLength(18);
    });
    const newRow = getBodyRows().find((r) => within(r).queryByText('Kategori Baru Uji'));
    expect(newRow).toBeDefined();

    await user.click(
      within(newRow!).getByRole('button', { name: /Hapus kategori Kategori Baru Uji/i }),
    );
    await waitFor(() => {
      expect(getBodyRows()).toHaveLength(17);
    });
  }, 15000);

  it('provides a dedicated stock-status filter on Master Katalog Produk tab combined with category and search without Habis in category dropdown', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Master Katalog/i }));

    expect(await screen.findByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    const categorySelect = screen.getByRole('combobox', { name: /Filter kategori/i });
    const stockSelect = screen.getByRole('combobox', { name: /Filter status stok/i });

    // Category dropdown only has "Semua Kategori" + categories (no legacy "Habis" / OUT_OF_STOCK option)
    expect(
      within(categorySelect).getByRole('option', { name: /Semua Kategori \(14\)/i }),
    ).toBeInTheDocument();
    expect(
      within(categorySelect).queryByRole('option', { name: /Habis/i }),
    ).not.toBeInTheDocument();

    // Stock dropdown lists all 4 stock statuses with counts
    expect(
      within(stockSelect).getByRole('option', { name: /Semua Stok \(14\)/i }),
    ).toBeInTheDocument();
    expect(
      within(stockSelect).getByRole('option', { name: /Tersedia \(> 0\) \(13\)/i }),
    ).toBeInTheDocument();
    expect(
      within(stockSelect).getByRole('option', { name: /Menipis \(1–5\) \(1\)/i }),
    ).toBeInTheDocument();
    expect(
      within(stockSelect).getByRole('option', { name: /Stok 0 \(Habis\) \(1\)/i }),
    ).toBeInTheDocument();

    // Filter Stok 0 (Habis) -> shows Biskuit Roma Kelapa 300g only
    await user.selectOptions(stockSelect, 'out_of_stock');
    expect(screen.getByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();
    expect(screen.queryByText('Indomie Goreng (Paket 5 pcs)')).not.toBeInTheDocument();

    // Combine Stok 0 (Habis) + Sembako & Bumbu -> 0 matches
    await user.selectOptions(categorySelect, 'cat-sembako');
    expect(screen.queryByText('Biskuit Roma Kelapa 300g')).not.toBeInTheDocument();
    expect(screen.getByText(/Tidak ada produk yang sesuai filter/i)).toBeInTheDocument();

    // Combine Stok 0 (Habis) + Minuman Kemasan & Seduh -> Biskuit Roma Kelapa 300g
    await user.selectOptions(categorySelect, 'cat-minuman');
    expect(screen.getByText('Biskuit Roma Kelapa 300g')).toBeInTheDocument();

    // Switch to Menipis (1–5) + Semua Kategori -> Indomie Goreng (stok 4)
    await user.selectOptions(categorySelect, 'ALL');
    await user.selectOptions(stockSelect, 'low');
    expect(screen.getByText('Indomie Goreng (Paket 5 pcs)')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();
    expect(screen.queryByText('Biskuit Roma Kelapa 300g')).not.toBeInTheDocument();

    // Combine Tersedia (> 0) + Sembako & Bumbu + search "Indomie" -> AND logic
    await user.selectOptions(stockSelect, 'available');
    await user.selectOptions(categorySelect, 'cat-sembako');
    await user.type(screen.getByPlaceholderText(/Cari nama atau kode POS/i), 'Indomie');
    expect(screen.getByText('Indomie Goreng (Paket 5 pcs)')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();
  });

  it('integrates Import Stok as the third Master Katalog tab with live Pengaturan Toko HPP defaults and optional per-file override', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    expect(
      within(adminNav).queryByRole('button', { name: /Import Stok/i }),
    ).not.toBeInTheDocument();

    await user.click(within(adminNav).getByRole('button', { name: /Master Katalog/i }));

    // 3 sub-tabs in Master Katalog: Produk, Kategori, Import Stok
    const produkTab = await screen.findByRole('tab', { name: /^Produk \(/i });
    const kategoriTab = screen.getByRole('tab', { name: /^Kategori \(/i });
    const importTab = screen.getByRole('tab', { name: /^Import Stok$/i });
    expect(produkTab).toHaveAttribute('aria-selected', 'true');
    expect(kategoriTab).toHaveAttribute('aria-selected', 'false');
    expect(importTab).toHaveAttribute('aria-selected', 'false');

    await user.click(importTab);
    expect(importTab).toHaveAttribute('aria-selected', 'true');

    // Import Stok shows upload dropzone, template button, live read-only HPP summary, and collapsed override toggle
    expect(await screen.findByRole('button', { name: /Unduh Template POS/i })).toBeInTheDocument();
    expect(screen.getByText(/Kebijakan Harga HPP/i)).toBeInTheDocument();
    expect(screen.getByText('Sesuai Pengaturan Toko')).toBeInTheDocument();
    expect(screen.getByLabelText(/Sesuaikan khusus untuk file ini saja/i)).not.toBeChecked();
    expect(screen.queryByLabelText(/Margin produk baru \(%\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText('export_pos_harian_kemarin.xlsx')).not.toBeInTheDocument();

    // Toggling History button shows seeded log and hides upload dropzone (without nested tablist)
    const historyBtn = screen.getByRole('button', { name: /Riwayat Import/i });
    expect(within(historyBtn).getByText('1')).toBeInTheDocument();
    await user.click(historyBtn);
    expect(await screen.findByText('export_pos_harian_kemarin.xlsx')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unduh Template POS/i })).not.toBeInTheDocument();

    // Toggling back restores upload workspace
    await user.click(screen.getByRole('button', { name: /Kembali ke Upload/i }));
    expect(await screen.findByRole('button', { name: /Unduh Template POS/i })).toBeInTheDocument();
    expect(screen.queryByText('export_pos_harian_kemarin.xlsx')).not.toBeInTheDocument();

    // Updating default POS margin & rounding in Pengaturan Toko immediately reflects in Import Stok summary
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Pengaturan Toko/i,
      }),
    );
    const marginSettingInput = await screen.findByLabelText(/Default Margin HPP POS \(%\)/i);
    await user.clear(marginSettingInput);
    await user.type(marginSettingInput, '25');
    await user.selectOptions(screen.getByLabelText(/Default Pembulatan Harga POS/i), '500');
    await user.click(screen.getByRole('button', { name: /Simpan Pengaturan/i }));
    expect(await screen.findByText(/Pengaturan toko disimpan\./i)).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Master Katalog/i,
      }),
    );
    await user.click(await screen.findByRole('tab', { name: /^Import Stok$/i }));
    expect(await screen.findByText('25%')).toBeInTheDocument();
    expect(screen.getByText('Ke atas kelipatan Rp 500')).toBeInTheDocument();
  });

  it('uploads POS spreadsheet, applies HPP policy override & category override in preview, commits to catalog, and records log in Riwayat Import', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Master Katalog/i }));
    await user.click(await screen.findByRole('tab', { name: /^Import Stok$/i }));

    // Build real .xlsx file with changed SKU, unchanged SKU, new uncategorized SKU, duplicate SKU, and incomplete row
    const ws = XLSX.utils.json_to_sheet([
      {
        kode_barang_update: 'SMB-001',
        nama_barang_update: 'Minyak Goreng Bimoli 2L',
        stok_sekarang: 30,
        harga_beli_update: 30000,
      },
      {
        kode_barang_update: 'SMB-002',
        nama_barang_update: 'Beras Ramos Premium 5kg',
        stok_sekarang: 12,
        harga_beli_update: 65000,
      },
      {
        kode_barang_update: 'NEW-888',
        nama_barang_update: 'Susu Oat 1L',
        stok_sekarang: 12,
        harga_beli_update: 20000,
        kategori: '',
      },
      {
        kode_barang_update: 'smb-001',
        nama_barang_update: 'Minyak Duplikat',
        stok_sekarang: 10,
        harga_beli_update: 30000,
      },
      {
        kode_barang_update: '',
        nama_barang_update: 'Baris Tanpa Kode',
        stok_sekarang: 5,
        harga_beli_update: 1000,
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'upload');
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const file = new File([xlsxBytes], 'pos_sore_test.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const fileInput = screen.getByLabelText(/Unggah file export POS/i);
    await user.upload(fileInput, file);

    // Preview table appears below top panels & HPP badge activates
    expect(await screen.findByText(/Pratinjau: pos_sore_test\.xlsx/i)).toBeInTheDocument();
    expect(screen.getByText(/Format HPP Terdeteksi/i)).toBeInTheDocument();
    expect(screen.getByText('1 Berubah')).toBeInTheDocument();
    expect(screen.getByText('1 Produk Baru')).toBeInTheDocument();
    expect(screen.getByText('1 Tidak Berubah (dilewati)')).toBeInTheDocument();
    expect(screen.getByText('2 Baris Error')).toBeInTheDocument();
    expect(screen.getByText(/12 produk aktif/i)).toBeInTheDocument();

    // Existing SKU keeps SpiritGo selling price (Rp 35.000) while showing Beli POS Rp 30.000 + stock delta +12
    const existingRow = screen.getByText('Minyak Goreng Bimoli 2L').closest('tr')!;
    expect(within(existingRow).getByText('Rp 35.000')).toBeInTheDocument();
    expect(within(existingRow).getByText(/Beli POS: Rp 30\.000/i)).toBeInTheDocument();
    expect(within(existingRow).getByText('+12')).toBeInTheDocument();

    const unchangedRow = screen.getByText('Beras Ramos Premium 5kg').closest('tr')!;
    expect(within(unchangedRow).getByText('12 (tetap)')).toBeInTheDocument();

    // Enable per-file override and adjust HPP margin (10%) to update Susu Oat 1L from Rp 20.000 to Rp 22.000
    await user.click(screen.getByLabelText(/Sesuaikan khusus untuk file ini saja/i));
    const marginInput = screen.getByLabelText(/Margin produk baru \(%\)/i);
    await user.clear(marginInput);
    await user.type(marginInput, '10');
    const newRow = screen.getByText('Susu Oat 1L').closest('tr')!;
    await waitFor(() => {
      expect(within(newRow).getByText('Rp 22.000')).toBeInTheDocument();
    });

    // Preview filter pills work cleanly
    await user.click(screen.getByRole('button', { name: /Error \(2\)/i }));
    expect(screen.getByText('Baris Tanpa Kode')).toBeInTheDocument();
    expect(screen.getByText('Minyak Duplikat')).toBeInTheDocument();
    expect(screen.queryByText('Susu Oat 1L')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tidak Berubah \(1\)/i }));
    expect(screen.getByText('Beras Ramos Premium 5kg')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Perlu Kategori \(1\)/i }));
    expect(screen.getByText('Susu Oat 1L')).toBeInTheDocument();
    expect(screen.queryByText('Minyak Goreng Bimoli 2L')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Semua \(5\)/i }));
    expect(screen.getByText('Minyak Goreng Bimoli 2L')).toBeInTheDocument();

    // Override category for NEW-888 and commit only the 2 changed/new rows (unchanged & error rows skipped)
    await user.selectOptions(
      screen.getByLabelText(/Kategori untuk Susu Oat 1L/i),
      'Susu, Kopi & Sirup',
    );
    await user.click(screen.getByRole('button', { name: /Simpan 2 Perubahan ke Katalog/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Pratinjau: pos_sore_test\.xlsx/i)).not.toBeInTheDocument();
    });

    // Riwayat Import badge increments to 2 and shows the new import log
    const historyBtn = screen.getByRole('button', { name: /Riwayat Import/i });
    expect(within(historyBtn).getByText('2')).toBeInTheDocument();
    await user.click(historyBtn);

    const newLogRow = (await screen.findByText('pos_sore_test.xlsx')).closest(
      'div',
    )!.parentElement!;
    expect(within(newLogRow).getByText('1 diperbarui')).toBeInTheDocument();
    expect(within(newLogRow).getByText('1 baru')).toBeInTheDocument();

    // Switch back to Produk tab inside Master Katalog to verify new product appears
    await user.click(screen.getByRole('tab', { name: /^Produk \(/i }));
    expect(await screen.findByText('Susu Oat 1L')).toBeInTheDocument();
  });

  it('requires Kasir own password to delete product photo on edit or delete empty category, and logs both actions', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Kasir · No\. Anggota 90002/i }));
    const staffNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(staffNav).getByRole('button', { name: /Master Katalog/i }));

    // 1. Edit product -> click Hapus Foto -> requires Kasir password
    const editButtons = await screen.findAllByRole('button', { name: /^Edit$/i });
    await user.click(editButtons[0]);
    await user.click(await screen.findByRole('button', { name: /Hapus Foto/i }));

    const photoPassDialog = await screen.findByRole('dialog', {
      name: /Konfirmasi Password Kasir/i,
    });
    await user.type(within(photoPassDialog).getByLabelText(/Password Kasir/i), 'salah99');
    await user.click(
      within(photoPassDialog).getByRole('button', { name: /Konfirmasi & Lanjutkan/i }),
    );
    expect(await within(photoPassDialog).findByText(/Password kasir salah/i)).toBeInTheDocument();

    const passInput = within(photoPassDialog).getByLabelText(/Password Kasir/i);
    await user.clear(passInput);
    await user.type(passInput, 'kasir123');
    await user.click(
      within(photoPassDialog).getByRole('button', { name: /Konfirmasi & Lanjutkan/i }),
    );

    expect(await screen.findByText(/Gambar Default Aktif/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Simpan Produk/i }));

    // 2. Delete empty category ("Mainan & Hobby") -> requires Kasir password
    await user.click(screen.getByRole('tab', { name: /^Kategori \(/i }));
    await user.click(await screen.findByRole('button', { name: /Hapus kategori Mainan & Hobby/i }));
    const catPassDialog = await screen.findByRole('dialog', { name: /Konfirmasi Password Kasir/i });
    await user.type(within(catPassDialog).getByLabelText(/Password Kasir/i), 'kasir123');
    await user.click(
      within(catPassDialog).getByRole('button', { name: /Konfirmasi & Lanjutkan/i }),
    );

    await waitFor(() => {
      expect(screen.queryByText('Mainan & Hobby')).not.toBeInTheDocument();
    });

    // 3. Verify both edits appear in Log Aktivitas under Kasir
    await user.click(
      within(screen.getByRole('navigation', { name: /Menu Admin Kasir/i })).getByRole('button', {
        name: /Log Aktivitas/i,
      }),
    );
    expect(await screen.findByText(/Menghapus foto produk/i)).toBeInTheDocument();
    expect(screen.getByText(/Menghapus kategori "Mainan & Hobby"/i)).toBeInTheDocument();
  });

  it('highlights price drops when admin lowers price, promotes to Semua + Standar top for member, and clears on Hapus label Hemat %', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav).getByRole('button', { name: /Master Katalog/i }));

    // Pick a product near the end of the table with stock > 0
    const allRows = await screen.findAllByRole('row');
    const inStockRows = allRows.slice(1).filter((r) => !/\b0 pcs\b/i.test(r.textContent ?? ''));
    const chosenRow = inStockRows[inStockRows.length - 1];
    const chosenName = within(chosenRow)
      .getAllByRole('button')[0]
      .getAttribute('aria-label')!
      .replace(/^Pilih\s+/, '');

    await user.click(within(chosenRow).getByRole('button', { name: /^Edit$/i }));
    const editDialog = await screen.findByRole('dialog');
    const priceInput = within(editDialog).getAllByRole('spinbutton')[0] as HTMLInputElement;
    const originalPrice = Number(priceInput.value);
    const discountedPrice = Math.round(originalPrice * 0.8);

    await user.clear(priceInput);
    await user.type(priceInput, String(discountedPrice));
    await user.click(within(editDialog).getByRole('button', { name: /Simpan Produk/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const updatedRow = screen.getByText(chosenName).closest('tr')!;
    expect(within(updatedRow).getByText('Hemat 20%')).toBeInTheDocument();
    expect(within(updatedRow).getByText(formatRupiah(originalPrice))).toBeInTheDocument();

    // Switch to Member account: product appears first in Semua + Standar with Hemat 20%
    await user.click(screen.getByRole('button', { name: /Keluar/i }));
    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

    const memberGrid = await screen.findByRole('region', { name: /Daftar produk koperasi/i });
    await waitFor(() => {
      const firstCard = memberGrid.querySelector('article');
      expect(firstCard).not.toBeNull();
      expect(firstCard).toHaveTextContent(chosenName);
    });
    const promotedCard = memberGrid.querySelector('article')!;
    expect(within(promotedCard).getByText('Hemat 20%')).toBeInTheDocument();

    // Switch back to Admin and manually clear Hemat 20%
    const memberNav = screen.getByRole('navigation', { name: /Navigasi anggota/i });
    await user.click(within(memberNav).getByRole('button', { name: /Profil/i }));
    await user.click(await screen.findByRole('button', { name: /Keluar/i }));

    await user.click(await screen.findByRole('button', { name: /Admin · No\. Anggota 90001/i }));
    const adminNav2 = await screen.findByRole('navigation', { name: /Menu Admin Kasir/i });
    await user.click(within(adminNav2).getByRole('button', { name: /Master Katalog/i }));

    const rowAgain = (await screen.findByText(chosenName)).closest('tr')!;
    await user.click(within(rowAgain).getByRole('button', { name: /^Edit$/i }));

    const clearDialog = await screen.findByRole('dialog');
    const clearCheckbox = within(clearDialog).getByRole('checkbox', {
      name: /Hapus label Hemat %/i,
    });
    await user.click(clearCheckbox);
    await user.click(within(clearDialog).getByRole('button', { name: /Simpan Produk/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const clearedRow = screen.getByText(chosenName).closest('tr')!;
    expect(within(clearedRow).queryByText(/Hemat/i)).not.toBeInTheDocument();

    // Verify member catalog returns product to normal position without Hemat %
    await user.click(screen.getByRole('button', { name: /Keluar/i }));
    await user.click(await screen.findByRole('button', { name: /Anggota · No\. Anggota 10293/i }));

    const memberGridAfter = await screen.findByRole('region', { name: /Daftar produk koperasi/i });
    await waitFor(() => {
      const cards = Array.from(memberGridAfter.querySelectorAll('article'));
      expect(cards.length).toBeGreaterThan(1);
      expect(cards[0]).not.toHaveTextContent(chosenName);
    });
    expect(within(memberGridAfter).queryByText(/Hemat 20%/i)).not.toBeInTheDocument();
  });
});
