import {
  PosImportPreviewRow,
  PosPriceRoundingStep,
  PosPriceSource,
  PosRawRow,
  Product,
} from '../types/spiritgo';

const CODE_KEYS = [
  'kode_barang',
  'kode_barang_update',
  'kode',
  'sku',
  'code',
  'id_barang',
  'barcode',
];
const NAME_KEYS = ['nama_barang', 'nama_barang_update', 'nama', 'item', 'produk', 'nama_produk'];
const CATEGORY_KEYS = ['kategori', 'category', 'grup', 'group'];
const SELLING_PRICE_KEYS = ['harga_satuan', 'harga_jual', 'harga', 'price', 'harga_jual_update'];
const COST_PRICE_KEYS = ['harga_beli_update', 'harga_beli', 'hpp', 'harga_modal'];
const STOCK_KEYS = ['stok_akhir', 'stok_sekarang', 'stok', 'stock', 'qty', 'jumlah'];

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const [rawKey, val] of entries) {
    if (candidates.includes(normalizeKey(rawKey))) {
      return val;
    }
  }
  return undefined;
}

function parseNumericValue(val: unknown): { intValue: number; rawFloat?: number } {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { intValue: NaN };
    return {
      intValue: Math.floor(val),
      rawFloat: !Number.isInteger(val) && val >= 0 ? val : undefined,
    };
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return { intValue: NaN };
    const decimalMatch = trimmed.match(/^-?\d+(?:\.(\d{1,2}))$/);
    const withoutDecimal = trimmed.replace(/[.,]\d{1,2}$/, '');
    const cleaned = withoutDecimal.replace(/[^0-9-]/g, '');
    if (!cleaned || cleaned === '-') return { intValue: NaN };
    const intValue = parseInt(cleaned, 10);
    const parsedFloat = decimalMatch ? Number(trimmed) : undefined;
    return {
      intValue,
      rawFloat:
        parsedFloat !== undefined && !Number.isInteger(parsedFloat) && parsedFloat >= 0
          ? parsedFloat
          : undefined,
    };
  }
  return { intValue: NaN };
}

function cleanCategoryCell(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val || val === '0' || val === '-') return '';
  return val;
}

function isPosInstructionOrEmptyRow(
  row: Record<string, unknown>,
  fields: { kodeRaw: unknown; namaRaw: unknown; hargaRaw: unknown; stokRaw: unknown },
): boolean {
  // Treat row as empty if all core POS columns are blank (ignores trailing formula-0 helper cells)
  const coreEmpty =
    String(fields.kodeRaw ?? '').trim() === '' &&
    String(fields.namaRaw ?? '').trim() === '' &&
    String(fields.hargaRaw ?? '').trim() === '' &&
    String(fields.stokRaw ?? '').trim() === '';
  if (coreEmpty) return true;

  const combined = Object.values(row)
    .map((v) =>
      String(v ?? '')
        .trim()
        .toLowerCase(),
    )
    .join(' ');
  return (
    combined.includes('perubahan data akan diabaikan') || combined.includes('abaikan kolom ini')
  );
}

async function readFileBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Gagal membaca file spreadsheet.'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Parses raw spreadsheet row objects into preview rows strictly from file values (no category guessing).
 * Optionally resolves missing categories using an explicit code -> category lookup map from a secondary sheet.
 */
export function buildPosPreviewRows(
  rawObjects: Array<Record<string, unknown>>,
  existingProducts: Product[],
  sheetCategoryLookup?: Map<string, string>,
): PosImportPreviewRow[] {
  const existingMap = new Map(existingProducts.map((p) => [p.kode_barang.trim().toUpperCase(), p]));
  const seenCodesInFile = new Set<string>();
  const result: PosImportPreviewRow[] = [];

  rawObjects.forEach((obj, idx) => {
    const kodeRaw = pickField(obj, CODE_KEYS);
    const namaRaw = pickField(obj, NAME_KEYS);
    const kategoriRaw = pickField(obj, CATEGORY_KEYS);
    const sellingPriceRaw = pickField(obj, SELLING_PRICE_KEYS);
    const costPriceRaw = pickField(obj, COST_PRICE_KEYS);
    const priceSource: PosPriceSource =
      sellingPriceRaw !== undefined && String(sellingPriceRaw).trim() !== '' ? 'selling' : 'cost';
    const hargaRaw = priceSource === 'selling' ? sellingPriceRaw : costPriceRaw;
    const stokRaw = pickField(obj, STOCK_KEYS);

    if (isPosInstructionOrEmptyRow(obj, { kodeRaw, namaRaw, hargaRaw, stokRaw })) {
      return;
    }

    const kode_barang = String(kodeRaw ?? '').trim();
    const nama_barang = String(namaRaw ?? '').trim();
    const sheetFallbackCat =
      kode_barang && sheetCategoryLookup
        ? (sheetCategoryLookup.get(kode_barang.toUpperCase()) ?? '')
        : '';
    const kategori = cleanCategoryCell(kategoriRaw) || cleanCategoryCell(sheetFallbackCat);
    const parsedHarga = parseNumericValue(hargaRaw);
    const parsedStok = parseNumericValue(stokRaw);
    const harga_satuan = parsedHarga.intValue;
    const stok_akhir = parsedStok.intValue;

    if (!kode_barang || !nama_barang || Number.isNaN(harga_satuan) || Number.isNaN(stok_akhir)) {
      result.push({
        rowIndex: idx + 1,
        kode_barang: kode_barang || `(Baris ${idx + 1})`,
        nama_barang: nama_barang || '-',
        kategori,
        harga_satuan: Number.isNaN(harga_satuan) ? 0 : harga_satuan,
        stok_akhir: Number.isNaN(stok_akhir) ? 0 : stok_akhir,
        priceSource,
        action: 'invalid',
        error: 'Kolom wajib (kode/nama/harga/stok) belum lengkap atau tidak valid.',
      });
      return;
    }

    if (harga_satuan < 0 || stok_akhir < 0) {
      result.push({
        rowIndex: idx + 1,
        kode_barang,
        nama_barang,
        kategori,
        harga_satuan: Math.max(0, harga_satuan),
        stok_akhir: Math.max(0, stok_akhir),
        priceSource,
        action: 'invalid',
        error: 'Harga atau stok tidak boleh negatif.',
      });
      return;
    }

    const upperCode = kode_barang.toUpperCase();
    if (seenCodesInFile.has(upperCode)) {
      result.push({
        rowIndex: idx + 1,
        kode_barang,
        nama_barang,
        kategori,
        harga_satuan: Math.max(0, harga_satuan),
        stok_akhir: Math.max(0, stok_akhir),
        priceSource,
        action: 'invalid',
        error: `Kode barang ${kode_barang} duplikat di dalam file POS.`,
      });
      return;
    }
    seenCodesInFile.add(upperCode);

    const existing = existingMap.get(upperCode);
    if (existing) {
      result.push({
        rowIndex: idx + 1,
        kode_barang: existing.kode_barang,
        nama_barang,
        kategori,
        harga_satuan,
        rawHargaFile: harga_satuan,
        stok_akhir,
        priceSource,
        fractionalStockFrom: parsedStok.rawFloat,
        action: 'update',
        prevNama: existing.nama_barang,
        prevStok: existing.stok_tersedia,
        prevHarga: existing.harga_satuan,
      });
      return;
    }

    result.push({
      rowIndex: idx + 1,
      kode_barang,
      nama_barang,
      kategori: kategori || 'Lainnya',
      harga_satuan,
      rawHargaFile: harga_satuan,
      stok_akhir,
      priceSource,
      fractionalStockFrom: parsedStok.rawFloat,
      action: 'insert',
    });
  });

  return result;
}

/**
 * Applies SpiritGo pricing rules when the POS file only exports purchase/cost prices (`harga_beli_update`).
 * Preserves existing member retail prices on updates by default so HPP never overwrites selling prices.
 */
export function applyPosPricingPolicy(
  rows: PosImportPreviewRow[],
  options: {
    preserveExistingSellingPrice: boolean;
    costMarginPercent: number;
    priceRoundingStep?: PosPriceRoundingStep;
  },
): PosImportPreviewRow[] {
  const safeMargin = Number.isFinite(options.costMarginPercent)
    ? Math.max(0, options.costMarginPercent)
    : 0;
  const roundingStep =
    options.priceRoundingStep === 100 ||
    options.priceRoundingStep === 500 ||
    options.priceRoundingStep === 1000
      ? options.priceRoundingStep
      : 0;

  return rows.map((row) => {
    if (row.action === 'invalid' || row.priceSource !== 'cost') {
      return row;
    }

    const baseCost = row.rawHargaFile ?? row.harga_satuan;
    if (
      row.action === 'update' &&
      options.preserveExistingSellingPrice &&
      row.prevHarga !== undefined
    ) {
      return { ...row, harga_satuan: row.prevHarga };
    }

    const markedUp = baseCost * (1 + safeMargin / 100);
    const harga_satuan =
      roundingStep > 0 ? Math.ceil(markedUp / roundingStep) * roundingStep : Math.round(markedUp);
    return {
      ...row,
      harga_satuan,
    };
  });
}

/** Applies interactive admin category overrides (keyed by preview rowIndex) before commit. */
export function applyPosCategoryOverrides(
  rows: PosImportPreviewRow[],
  overrides: Record<number, string>,
): PosImportPreviewRow[] {
  return rows.map((row) => {
    const override = overrides[row.rowIndex];
    if (override === undefined) return row;
    return { ...row, kategori: override };
  });
}

/**
 * Reconciles matched POS rows into 'update' (actual change in stock, price, name, or category)
 * vs 'unchanged' (identical to active catalog so it can be skipped cleanly on commit).
 */
export function reconcilePosPreviewStatuses(
  rows: PosImportPreviewRow[],
  existingProducts: Product[],
  categoryNameById: Map<string, string>,
): PosImportPreviewRow[] {
  const existingMap = new Map(existingProducts.map((p) => [p.kode_barang.trim().toUpperCase(), p]));
  return rows.map((row) => {
    if (row.action !== 'update' && row.action !== 'unchanged') return row;
    const existing = existingMap.get(row.kode_barang.trim().toUpperCase());
    if (!existing) return row;

    const existingCatName = categoryNameById.get(existing.category_id) ?? '';
    const stockChanged = row.stok_akhir !== existing.stok_tersedia;
    const priceChanged = row.harga_satuan !== existing.harga_satuan;
    const nameChanged = row.nama_barang.trim() !== existing.nama_barang.trim();
    const catChanged = Boolean(
      row.kategori && existingCatName && row.kategori.trim() !== existingCatName.trim(),
    );

    return {
      ...row,
      prevNama: existing.nama_barang,
      prevKategori: existingCatName || undefined,
      action: stockChanged || priceChanged || nameChanged || catChanged ? 'update' : 'unchanged',
    };
  });
}

/** Counts active catalog products absent from non-invalid POS rows (helps spot partial exports). */
export function countMissingCatalogProductsInPos(
  previewRows: PosImportPreviewRow[],
  existingProducts: Product[],
): number {
  const fileCodes = new Set(
    previewRows
      .filter((r) => r.action !== 'invalid')
      .map((r) => r.kode_barang.trim().toUpperCase()),
  );
  let missing = 0;
  for (const prod of existingProducts) {
    if (!prod.is_active) continue;
    if (!fileCodes.has(prod.kode_barang.trim().toUpperCase())) {
      missing += 1;
    }
  }
  return missing;
}

export async function parsePosSpreadsheetFile(
  file: File,
  existingProducts: Product[],
): Promise<PosImportPreviewRow[]> {
  const XLSX = await import('xlsx');
  const buffer = await readFileBuffer(file);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const preferredSheet =
    workbook.SheetNames.find((name) => name.trim().toLowerCase() === 'upload') ??
    workbook.SheetNames[0];
  if (!preferredSheet) {
    throw new Error('File tidak memiliki sheet data.');
  }

  const sheet = workbook.Sheets[preferredSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rows.length === 0) {
    throw new Error('File kosong atau header kolom tidak terbaca.');
  }

  // Exact lookup from secondary 'kategori' sheet if provided in multi-sheet POS workbooks
  const kategoriSheetName = workbook.SheetNames.find(
    (name) => name.trim().toLowerCase() === 'kategori',
  );
  const sheetCategoryLookup = new Map<string, string>();
  if (kategoriSheetName) {
    const catRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[kategoriSheetName],
      { defval: '' },
    );
    for (const r of catRows) {
      const code = String(pickField(r, CODE_KEYS) ?? '').trim();
      const cat = cleanCategoryCell(pickField(r, CATEGORY_KEYS));
      if (code && cat) {
        sheetCategoryLookup.set(code.toUpperCase(), cat);
      }
    }
  }

  return buildPosPreviewRows(rows, existingProducts, sheetCategoryLookup);
}

export function extractValidPosRows(previewRows: PosImportPreviewRow[]): PosRawRow[] {
  return previewRows
    .filter((r) => r.action === 'update' || r.action === 'insert')
    .map(({ kode_barang, nama_barang, kategori, harga_satuan, stok_akhir }) => ({
      kode_barang,
      nama_barang,
      kategori,
      harga_satuan,
      stok_akhir,
    }));
}

export async function downloadSamplePosTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const sampleData = [
    {
      kode_barang: '089686010824',
      nama_barang: 'INDOMIE GORENG',
      kategori: 'Mie Instan & Bihun',
      harga_satuan: 3500,
      stok_akhir: 260,
    },
    {
      kode_barang: '053314502210',
      nama_barang: 'KUSUKA SINGKONG',
      kategori: 'Makanan & Minuman Ringan',
      harga_satuan: 7000,
      stok_akhir: 102,
    },
    {
      kode_barang: 'TRR123',
      nama_barang: 'TELOR AYAM RAS',
      kategori: 'Sembako & Bumbu',
      harga_satuan: 2000,
      stok_akhir: 10,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Stok_POS');
  XLSX.writeFile(wb, 'template_stok_pos_spiritgo.xlsx');
}
