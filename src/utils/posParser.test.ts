import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  applyPosCategoryOverrides,
  applyPosPricingPolicy,
  buildPosPreviewRows,
  countMissingCatalogProductsInPos,
  extractValidPosRows,
  parsePosSpreadsheetFile,
  reconcilePosPreviewStatuses,
} from './posParser';
import { Product } from '../types/spiritgo';

describe('posParser', () => {
  const existingProducts: Product[] = [
    {
      kode_barang: 'SMB-001',
      category_id: 'cat-1',
      nama_barang: 'Minyak Goreng Bimoli 2L',
      deskripsi: '',
      harga_satuan: 34000,
      stok_tersedia: 5,
      image_url: '',
      is_active: true,
      updated_at: '2026-11-28T00:00:00Z',
    },
  ];

  it('classifies existing items as update, new items as insert, and incomplete rows as invalid', () => {
    const preview = buildPosPreviewRows(
      [
        {
          kode_barang: 'smb-001',
          nama_barang: 'Minyak Goreng Bimoli 2L',
          kategori: 'Sembako',
          harga_satuan: 'Rp 35.000',
          stok_akhir: 20,
        },
        {
          Kode: 'NEW-009',
          Nama: 'Kopi Sachet',
          Harga: 12000,
          Stok: 30,
        },
        {
          kode_barang: '',
          nama_barang: 'Rusak',
          harga_satuan: 1000,
          stok_akhir: 2,
        },
      ],
      existingProducts,
    );

    expect(preview).toHaveLength(3);
    expect(preview[0].action).toBe('update');
    expect(preview[0].prevStok).toBe(5);
    expect(preview[0].stok_akhir).toBe(20);
    expect(preview[0].harga_satuan).toBe(35000);

    expect(preview[1].action).toBe('insert');
    expect(preview[1].kategori).toBe('Lainnya');

    expect(preview[2].action).toBe('invalid');

    const valid = extractValidPosRows(preview);
    expect(valid).toHaveLength(2);
  });

  // Seam C: Currency decimals, negative values, and real binary .xlsx/.csv file parsing
  it('parses Indonesian & dot decimal currency strings accurately and flags negative values as invalid', () => {
    const preview = buildPosPreviewRows(
      [
        {
          kode_barang: 'SMB-001',
          nama_barang: 'Minyak Goreng Bimoli 2L',
          harga_satuan: 'Rp 35.000,00',
          stok_akhir: 12,
        },
        {
          kode_barang: 'NEW-002',
          nama_barang: 'Teh Botol',
          harga_satuan: '4500.00',
          stok_akhir: 10,
        },
        {
          kode_barang: 'NEG-001',
          nama_barang: 'Barang Minus Harga',
          harga_satuan: -5000,
          stok_akhir: 3,
        },
        {
          kode_barang: 'NEG-002',
          nama_barang: 'Barang Minus Stok',
          harga_satuan: 5000,
          stok_akhir: -2,
        },
      ],
      existingProducts,
    );

    expect(preview[0].harga_satuan).toBe(35000);
    expect(preview[1].harga_satuan).toBe(4500);
    expect(preview[2].action).toBe('invalid');
    expect(preview[3].action).toBe('invalid');
  });

  it('parses real .xlsx and .csv files end-to-end and rejects empty sheets', async () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        kode_barang: 'SMB-001',
        nama_barang: 'Minyak Goreng Bimoli 2L',
        kategori: 'Sembako',
        harga_satuan: 36000,
        stok_akhir: 22,
      },
      {
        kode_barang: 'MNM-999',
        nama_barang: 'Air Mineral 600ml',
        kategori: 'Minuman & Snack',
        harga_satuan: 3500,
        stok_akhir: 40,
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'POS');
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxFile = new File([xlsxBytes], 'pos_sore.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const parsedXlsx = await parsePosSpreadsheetFile(xlsxFile, existingProducts);
    expect(parsedXlsx).toHaveLength(2);
    expect(parsedXlsx[0]).toMatchObject({
      kode_barang: 'SMB-001',
      action: 'update',
      stok_akhir: 22,
    });
    expect(parsedXlsx[1]).toMatchObject({
      kode_barang: 'MNM-999',
      action: 'insert',
      harga_satuan: 3500,
    });

    const csvFile = new File(
      ['kode_barang,nama_barang,harga_satuan,stok_akhir\nSMB-001,Minyak 2L,35500,19\n'],
      'pos_sore.csv',
      { type: 'text/csv' },
    );
    const parsedCsv = await parsePosSpreadsheetFile(csvFile, existingProducts);
    expect(parsedCsv).toHaveLength(1);
    expect(parsedCsv[0].harga_satuan).toBe(35500);

    const emptyCsv = new File(['kode_barang,nama_barang,harga_satuan,stok_akhir\n'], 'empty.csv', {
      type: 'text/csv',
    });
    await expect(parsePosSpreadsheetFile(emptyCsv, existingProducts)).rejects.toThrow(/kosong/i);
  });

  it('parses cashier POS stok_barang .xls format, skips instruction rows, floors fractional stock, and protects existing selling price', async () => {
    const aoa = [
      [
        'alasan_gagal',
        'nama_barang_update',
        'kode_barang_update',
        'stok_sekarang',
        'minimum_stok',
        'stok_tambahan_update',
        'harga_beli_update',
      ],
      [
        'Abaikan kolom ini. Kolom ini akan berisi pesan kesalahan',
        'Perubahan data akan diabaikan.',
        'Perubahan data akan diabaikan. (Tidak boleh kosong)',
        'Stok saat ini. Perubahan data akan diabaikan.',
        'Informasi minimum stok.',
        'isi penambahan atau pengurangan stok di sini',
        'Harga beli dapat diubah',
      ],
      ['', 'MINYAK GORENG BIMOLI 2L', 'SMB-001', 28, 0, 0, 31500, 'Sembako & Bumbu'],
      ['', 'KUSUKA SINGKONG', '053314502210', 102, 0, 0, 5400, 'Makanan & Minuman Ringan'],
      ['', 'BAWANG MERAH', 'BM12092026', 19.75, 0, 0, 37234, ''],
      ['', 'SUNLIGHT 370 ML', 'SL-370', 14, 0, 0, 8000, ''],
      ['', '', '', '', '', '', '', 0],
    ];

    const uploadAoa = aoa.map((row, idx) =>
      idx === 0 ? [...row, 'kategori'] : idx === 1 ? [...row, 'kategori'] : row,
    );

    const wsUpload = XLSX.utils.aoa_to_sheet(uploadAoa);
    const wsKategori = XLSX.utils.aoa_to_sheet([
      ['NO', 'NAMA BARANG', 'KODE BARANG', 'KATEGORI'],
      [1, 'SUNLIGHT 370 ML', 'SL-370', 'Kebersihan & Cuci Rumah Tangga'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsUpload, 'upload');
    XLSX.utils.book_append_sheet(wb, wsKategori, 'kategori');
    const xlsBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsFile = new File([xlsBytes], 'TEMPLATE_STOK_BARANG_POS_KASIR.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const parsed = await parsePosSpreadsheetFile(xlsFile, existingProducts);
    expect(parsed).toHaveLength(4);
    expect(parsed.some((r) => r.action === 'invalid')).toBe(false);

    // Existing SKU: keeps selling price when policy preserves it
    const pricedSafe = applyPosPricingPolicy(parsed, {
      preserveExistingSellingPrice: true,
      costMarginPercent: 10,
    });

    expect(pricedSafe[0]).toMatchObject({
      kode_barang: 'SMB-001',
      kategori: 'Sembako & Bumbu',
      action: 'update',
      stok_akhir: 28,
      prevHarga: 34000,
      harga_satuan: 34000, // protected retail price, not overwritten by 31500 cost price
    });
    expect(pricedSafe[1]).toMatchObject({
      kode_barang: '053314502210', // leading zero preserved
      kategori: 'Makanan & Minuman Ringan',
      action: 'insert',
      harga_satuan: 5940, // 5400 + 10%
      stok_akhir: 102,
    });

    const pricedRounded500 = applyPosPricingPolicy(parsed, {
      preserveExistingSellingPrice: true,
      costMarginPercent: 10,
      priceRoundingStep: 500,
    });
    expect(pricedRounded500[1].harga_satuan).toBe(6000); // ceil(5940 / 500) * 500
    expect(pricedSafe[2]).toMatchObject({
      kode_barang: 'BM12092026',
      kategori: 'Lainnya', // NEVER guesses category when blank in Excel
      stok_akhir: 19, // floored from 19.75 to prevent overselling
      fractionalStockFrom: 19.75,
    });
    expect(pricedSafe[3]).toMatchObject({
      kode_barang: 'SL-370',
      kategori: 'Kebersihan & Cuci Rumah Tangga', // explicit lookup from secondary 'kategori' sheet
    });

    // When admin disables preserving existing price, cost + margin applies to updates too
    const pricedAllMargin = applyPosPricingPolicy(parsed, {
      preserveExistingSellingPrice: false,
      costMarginPercent: 10,
    });
    expect(pricedAllMargin[0].harga_satuan).toBe(34650);

    // Strictly no keyword guessing when category column is missing + manual overrides work
    const noGuessPreview = buildPosPreviewRows(
      [
        {
          kode_barang_update: 'KP-60',
          nama_barang_update: 'KAPAL API 60 GR',
          stok_sekarang: 20,
          harga_beli_update: 5000,
        },
        {
          kode_barang_update: 'LCR-01',
          nama_barang_update: 'LIPCREAM IMPLORA',
          stok_sekarang: 6,
          harga_beli_update: 19000,
          kategori: 'Perawatan Wajah & Kosmetik',
        },
      ],
      existingProducts,
    );
    expect(noGuessPreview.map((r) => r.kategori)).toEqual([
      'Lainnya',
      'Perawatan Wajah & Kosmetik',
    ]);

    const overridden = applyPosCategoryOverrides(noGuessPreview, {
      [noGuessPreview[0].rowIndex]: 'Susu, Kopi & Sirup',
    });
    expect(overridden[0].kategori).toBe('Susu, Kopi & Sirup');
  });

  it('marks duplicate codes invalid, classifies identical rows as unchanged, and counts missing catalog products', () => {
    const catMap = new Map([['cat-1', 'Sembako & Bumbu']]);
    const catalog: Product[] = [
      ...existingProducts,
      {
        kode_barang: 'ABSENT-1',
        category_id: 'cat-1',
        nama_barang: 'Garam Dapur',
        deskripsi: '',
        harga_satuan: 4000,
        stok_tersedia: 10,
        image_url: '',
        is_active: true,
        updated_at: '2026-11-28T00:00:00Z',
      },
    ];

    const preview = buildPosPreviewRows(
      [
        {
          kode_barang: 'SMB-001',
          nama_barang: 'Minyak Goreng Bimoli 2L',
          kategori: 'Sembako & Bumbu',
          harga_satuan: 34000,
          stok_akhir: 5,
        },
        {
          kode_barang: 'smb-001',
          nama_barang: 'Minyak Goreng Duplikat',
          kategori: 'Sembako & Bumbu',
          harga_satuan: 34000,
          stok_akhir: 9,
        },
        {
          kode_barang: 'NEW-777',
          nama_barang: 'Kecap Manis',
          kategori: 'Sembako & Bumbu',
          harga_satuan: 12000,
          stok_akhir: 8,
        },
      ],
      catalog,
    );

    expect(preview[1].action).toBe('invalid');
    expect(preview[1].error).toMatch(/duplikat/i);

    const reconciled = reconcilePosPreviewStatuses(preview, catalog, catMap);
    expect(reconciled[0].action).toBe('unchanged');
    expect(reconciled[2].action).toBe('insert');

    // Only NEW-777 should be extracted; unchanged SMB-001 & duplicate invalid are skipped
    expect(extractValidPosRows(reconciled).map((r) => r.kode_barang)).toEqual(['NEW-777']);

    // Overriding category on SMB-001 flips it back to 'update'
    const withOverride = reconcilePosPreviewStatuses(
      applyPosCategoryOverrides(reconciled, { [reconciled[0].rowIndex]: 'Lainnya' }),
      catalog,
      catMap,
    );
    expect(withOverride[0].action).toBe('update');

    // ABSENT-1 is active in catalog but missing from the POS file
    expect(countMissingCatalogProductsInPos(reconciled, catalog)).toBe(1);
  });

  it('rejects invalid extensions, empty files, and oversized POS spreadsheets above 5 MB', async () => {
    const badExt = new File(['kode,nama\nA,B'], 'stok.pdf', { type: 'application/pdf' });
    await expect(parsePosSpreadsheetFile(badExt, [])).rejects.toThrow(/xlsx|xls|csv/i);

    const emptyFile = new File([], 'stok.csv', { type: 'text/csv' });
    await expect(parsePosSpreadsheetFile(emptyFile, [])).rejects.toThrow(/kosong/i);

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await expect(parsePosSpreadsheetFile(oversized, [])).rejects.toThrow(/5 MB/i);
  });
});
