import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  Download,
  FileSpreadsheet,
  History,
  Square,
  Upload,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { PosImportPreviewRow, PosPriceRoundingStep } from '../../types/spiritgo';
import {
  formatDateTimeShort,
  formatRupiah,
  normalizePosRoundingStep,
} from '../../utils/formatters';
import {
  applyPosCategoryOverrides,
  applyPosPricingPolicy,
  countMissingCatalogProductsInPos,
  downloadSamplePosTemplate,
  extractValidPosRows,
  parsePosSpreadsheetFile,
  reconcilePosPreviewStatuses,
} from '../../utils/posParser';
import { TwoToneHeading } from '../common/BrandMark';

type PreviewFilter = 'all' | 'update' | 'insert' | 'unchanged' | 'uncategorized' | 'invalid';
type ImportSubView = 'import' | 'history';

function clampPosMarginPercent(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(500, Math.round(num)));
}

function formatRoundingPolicyLabel(step: PosPriceRoundingStep): string {
  if (step === 100) return 'Ke atas kelipatan Rp 100';
  if (step === 500) return 'Ke atas kelipatan Rp 500';
  if (step === 1000) return 'Ke atas kelipatan Rp 1.000';
  return 'Tanpa pembulatan (Rp 1)';
}

export function PosImportView({ embedded = false }: { embedded?: boolean }) {
  const { products, categories, stockImports, settings, importPosRows, notify } = useSpiritGo();
  const [viewMode, setViewMode] = useState<ImportSubView>('import');
  const [fileName, setFileName] = useState('');
  const [rawPreviewRows, setRawPreviewRows] = useState<PosImportPreviewRow[]>([]);
  const [categoryOverrides, setCategoryOverrides] = useState<Record<number, string>>({});
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);
  const [bulkCategory, setBulkCategory] = useState('');

  const defaultPreservePrice = settings.pos_preserve_existing_price ?? true;
  const defaultCostMarginPercent = clampPosMarginPercent(settings.pos_default_cost_margin_percent);
  const defaultRoundingStep = normalizePosRoundingStep(settings.pos_price_rounding_step);

  const [overridePolicyEnabled, setOverridePolicyEnabled] = useState(false);
  const [overridePreservePrice, setOverridePreservePrice] = useState(defaultPreservePrice);
  const [overrideMarginInput, setOverrideMarginInput] = useState(String(defaultCostMarginPercent));
  const [overrideRoundingStep, setOverrideRoundingStep] =
    useState<PosPriceRoundingStep>(defaultRoundingStep);

  useEffect(() => {
    if (!overridePolicyEnabled) {
      setOverridePreservePrice(defaultPreservePrice);
      setOverrideMarginInput(String(defaultCostMarginPercent));
      setOverrideRoundingStep(defaultRoundingStep);
    }
  }, [defaultCostMarginPercent, defaultPreservePrice, defaultRoundingStep, overridePolicyEnabled]);

  const effectivePreservePrice = overridePolicyEnabled
    ? overridePreservePrice
    : defaultPreservePrice;
  const effectiveCostMarginPercent = overridePolicyEnabled
    ? clampPosMarginPercent(overrideMarginInput)
    : defaultCostMarginPercent;
  const effectiveRoundingStep = overridePolicyEnabled ? overrideRoundingStep : defaultRoundingStep;

  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [previewQuery, setPreviewQuery] = useState('');
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);

  const categoryNames = useMemo(() => {
    const names = categories.map((c) => c.nama_kategori);
    if (!names.includes('Lainnya')) names.push('Lainnya');
    return names;
  }, [categories]);

  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.nama_kategori])),
    [categories],
  );
  const existingProductCatByCode = useMemo(
    () =>
      new Map(
        products.map((p) => [
          p.kode_barang.toUpperCase(),
          catNameById.get(p.category_id) ?? 'Lainnya',
        ]),
      ),
    [catNameById, products],
  );

  const hasCostOnlySource = useMemo(
    () => rawPreviewRows.some((r) => r.priceSource === 'cost' && r.action !== 'invalid'),
    [rawPreviewRows],
  );

  const previewRows = useMemo(() => {
    const priced = applyPosPricingPolicy(rawPreviewRows, {
      preserveExistingSellingPrice: effectivePreservePrice,
      costMarginPercent: effectiveCostMarginPercent,
      priceRoundingStep: effectiveRoundingStep,
    });
    const overridden = applyPosCategoryOverrides(priced, categoryOverrides);
    return reconcilePosPreviewStatuses(overridden, products, catNameById);
  }, [
    catNameById,
    categoryOverrides,
    effectiveCostMarginPercent,
    effectivePreservePrice,
    effectiveRoundingStep,
    products,
    rawPreviewRows,
  ]);

  const missingCatalogCount = useMemo(
    () => (previewRows.length > 0 ? countMissingCatalogProductsInPos(previewRows, products) : 0),
    [previewRows, products],
  );

  const visiblePreviewRows = useMemo(() => {
    const q = previewQuery.trim().toLowerCase();
    return previewRows.filter((row) => {
      if (previewFilter === 'uncategorized') {
        if (row.action !== 'insert' || (row.kategori && row.kategori !== 'Lainnya')) return false;
      } else if (previewFilter !== 'all' && row.action !== previewFilter) {
        return false;
      }
      if (!q) return true;
      return row.kode_barang.toLowerCase().includes(q) || row.nama_barang.toLowerCase().includes(q);
    });
  }, [previewFilter, previewQuery, previewRows]);

  const summary = useMemo(() => {
    const updates = previewRows.filter((r) => r.action === 'update').length;
    const inserts = previewRows.filter((r) => r.action === 'insert').length;
    const unchanged = previewRows.filter((r) => r.action === 'unchanged').length;
    const uncategorized = previewRows.filter(
      (r) => r.action === 'insert' && (!r.kategori || r.kategori === 'Lainnya'),
    ).length;
    const invalids = previewRows.filter((r) => r.action === 'invalid').length;
    return { updates, inserts, unchanged, uncategorized, invalids };
  }, [previewRows]);

  const selectableVisible = useMemo(
    () =>
      visiblePreviewRows
        .filter((r) => r.action === 'update' || r.action === 'insert')
        .map((r) => r.rowIndex),
    [visiblePreviewRows],
  );
  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((idx) => selectedRowIndices.includes(idx));

  function toggleRowSelection(rowIndex: number) {
    setSelectedRowIndices((prev) =>
      prev.includes(rowIndex) ? prev.filter((i) => i !== rowIndex) : [...prev, rowIndex],
    );
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      const visibleSet = new Set(selectableVisible);
      setSelectedRowIndices((prev) => prev.filter((i) => !visibleSet.has(i)));
    } else {
      setSelectedRowIndices((prev) => Array.from(new Set([...prev, ...selectableVisible])));
    }
  }

  function applyBulkCategory() {
    if (!bulkCategory || selectedRowIndices.length === 0) return;
    setCategoryOverrides((prev) => {
      const next = { ...prev };
      for (const idx of selectedRowIndices) {
        next[idx] = bulkCategory;
      }
      return next;
    });
    notify('success', `${selectedRowIndices.length} baris diatur ke kategori "${bulkCategory}".`);
    setSelectedRowIndices([]);
    setBulkCategory('');
  }

  async function handleFile(file: File) {
    setParsing(true);
    try {
      const parsed = await parsePosSpreadsheetFile(file, products);
      setFileName(file.name);
      setRawPreviewRows(parsed);
      setCategoryOverrides({});
      setSelectedRowIndices([]);
      setBulkCategory('');
      setPreviewFilter('all');
      setPreviewQuery('');
      notify(
        'info',
        `File "${file.name}" terbaca (${parsed.length} baris). Periksa pratinjau sebelum simpan.`,
      );
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal membaca file Excel/CSV.');
    } finally {
      setParsing(false);
    }
  }

  async function handleCommit() {
    const valid = extractValidPosRows(previewRows);
    if (valid.length === 0) {
      notify('error', 'Tidak ada baris valid untuk diimpor.');
      return;
    }
    setCommitting(true);
    try {
      await importPosRows(valid, fileName || 'import-pos.xlsx');
      setRawPreviewRows([]);
      setCategoryOverrides({});
      setSelectedRowIndices([]);
      setFileName('');
      setOverridePolicyEnabled(false);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal menyimpan sinkronisasi stok.');
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="max-w-xl">
          {!embedded && (
            <TwoToneHeading
              accent="Import"
              rest="Stok"
              accentTone="orange"
              as="h1"
              className="text-[28px]"
            />
          )}
          <p className={`${embedded ? 'text-xs sm:text-sm' : 'mt-1 text-sm'} text-[#595959]`}>
            Unggah langsung file export POS (<code className="font-mono">.xls</code>,{' '}
            <code className="font-mono">.xlsx</code>, atau <code className="font-mono">.csv</code>)
            setiap sore untuk memperbarui stok &amp; produk baru tanpa edit kolom manual.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
          {viewMode === 'import' ? (
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-hairline bg-fog px-4 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
            >
              <History className="h-4 w-4 text-ember-orange" />
              <span>Riwayat Import</span>
              {stockImports.length > 0 && (
                <span className="rounded-full bg-paper-white px-2 py-0.5 text-[11px] font-semibold text-graphite tabular-nums">
                  {stockImports.length}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setViewMode('import')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-graphite px-4 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-charcoal"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Upload</span>
            </button>
          )}
        </div>
      </div>

      {viewMode === 'import' ? (
        <div className="space-y-6">
          {/* Compact 2-Column Top Workspace */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Column: Upload Dropzone + Template Download */}
            <section className="flex flex-col justify-between gap-4 rounded-2xl border border-hairline bg-paper-white p-5 lg:col-span-6">
              <label className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-strong bg-fog px-5 py-6 text-center transition-colors hover:border-ember-orange">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-paper-white text-ember-orange">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-graphite">
                  {parsing
                    ? 'Membaca file POS...'
                    : 'Pilih atau letakkan file .xls / .xlsx / .csv hasil export POS'}
                </p>
                <p className="mt-1 text-xs text-[#595959]">
                  Mendukung template resmi POS (<code className="font-mono">upload</code> +{' '}
                  <code className="font-mono">kategori</code>) maupun file export harian kasir.
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  aria-label="Unggah file export POS"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                    e.target.value = '';
                  }}
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#737373]">
                  Butuh acuan kolom? Gunakan template resmi SpiritGo.
                </span>
                <button
                  type="button"
                  onClick={() => void downloadSamplePosTemplate()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-fog px-4 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                >
                  <Download className="h-4 w-4 text-ember-orange" />
                  <span>Unduh Template POS (.xlsx)</span>
                </button>
              </div>
            </section>

            {/* Right Column: Live Policy Summary from Pengaturan Toko + Optional Per-File Override */}
            <section className="flex flex-col justify-between gap-4 rounded-2xl border border-hairline bg-paper-white p-5 lg:col-span-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-graphite">
                    Kebijakan Harga HPP &amp; Aturan Sinkronisasi
                  </h2>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    Otomatis mengikuti default baku dari menu{' '}
                    <strong className="font-semibold text-graphite">Pengaturan Toko</strong> bila
                    file hanya memuat harga beli (
                    <code className="font-mono">harga_beli_update</code>
                    ).
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                    hasCostOnlySource
                      ? 'border border-[#f6d9a6] bg-[#fff6e5] text-amber'
                      : overridePolicyEnabled
                        ? 'border border-ember-orange/40 bg-[#fff1eb] text-ember-orange'
                        : 'bg-fog text-[#595959]'
                  }`}
                >
                  {hasCostOnlySource
                    ? 'Format HPP Terdeteksi'
                    : overridePolicyEnabled
                      ? 'Override File Ini Aktif'
                      : 'Sesuai Pengaturan Toko'}
                </span>
              </div>

              <div
                className={`space-y-3 rounded-xl border bg-fog p-4 text-xs text-graphite ${
                  hasCostOnlySource ? 'border-[#f5dca8]' : 'border-hairline'
                }`}
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-paper-white px-3 py-2">
                    <div className="text-[11px] text-[#737373]">Harga Produk Lama</div>
                    <div className="mt-0.5 font-semibold text-graphite">
                      {effectivePreservePrice ? 'Dipertahankan' : 'Ikut Harga POS'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-paper-white px-3 py-2">
                    <div className="text-[11px] text-[#737373]">Margin HPP Baru</div>
                    <div className="mt-0.5 font-semibold text-graphite tabular-nums">
                      {effectiveCostMarginPercent}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-paper-white px-3 py-2">
                    <div className="text-[11px] text-[#737373]">Pembulatan Jual</div>
                    <div className="mt-0.5 font-semibold text-graphite">
                      {formatRoundingPolicyLabel(effectiveRoundingStep)}
                    </div>
                  </div>
                </div>

                <label
                  htmlFor="pos-policy-override"
                  className="flex cursor-pointer items-center justify-between gap-3 border-t border-hairline pt-2.5 font-semibold text-graphite"
                >
                  <span>Sesuaikan khusus untuk file ini saja</span>
                  <input
                    id="pos-policy-override"
                    type="checkbox"
                    checked={overridePolicyEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setOverridePolicyEnabled(next);
                      if (!next) {
                        setOverridePreservePrice(defaultPreservePrice);
                        setOverrideMarginInput(String(defaultCostMarginPercent));
                        setOverrideRoundingStep(defaultRoundingStep);
                      }
                    }}
                    className="h-4 w-4 shrink-0 accent-ember-orange"
                  />
                </label>

                {overridePolicyEnabled && (
                  <div className="space-y-3 border-t border-hairline pt-3">
                    <label className="flex cursor-pointer items-start gap-2.5 font-semibold text-graphite">
                      <input
                        type="checkbox"
                        checked={overridePreservePrice}
                        onChange={(e) => setOverridePreservePrice(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-ember-orange"
                      />
                      <span>
                        Pertahankan harga jual SpiritGo untuk produk lama (hanya perbarui stok &amp;
                        nama)
                      </span>
                    </label>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="pos-cost-margin"
                          className="block font-semibold text-graphite"
                        >
                          Margin produk baru (%):
                        </label>
                        <input
                          id="pos-cost-margin"
                          type="number"
                          min={0}
                          max={500}
                          value={overrideMarginInput}
                          onChange={(e) => setOverrideMarginInput(e.target.value)}
                          onBlur={() =>
                            setOverrideMarginInput(
                              String(clampPosMarginPercent(overrideMarginInput)),
                            )
                          }
                          className="min-h-[40px] w-full rounded-lg border border-hairline bg-paper-white px-4 font-semibold text-graphite tabular-nums focus:border-ember-orange focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="pos-price-round"
                          className="block font-semibold text-graphite"
                        >
                          Pembulatan Harga Jual:
                        </label>
                        <select
                          id="pos-price-round"
                          value={overrideRoundingStep}
                          onChange={(e) =>
                            setOverrideRoundingStep(normalizePosRoundingStep(e.target.value))
                          }
                          className="min-h-[40px] w-full rounded-lg border border-hairline bg-paper-white px-3 font-semibold text-graphite tabular-nums focus:border-ember-orange focus:outline-none"
                        >
                          <option value={0}>Tanpa pembulatan (Rp 1)</option>
                          <option value={100}>Ke atas kelipatan Rp 100</option>
                          <option value={500}>Ke atas kelipatan Rp 500</option>
                          <option value={1000}>Ke atas kelipatan Rp 1.000</option>
                        </select>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#737373]">
                      Hanya berlaku untuk unggahan file ini. Untuk mengubah permanen, atur di{' '}
                      <strong className="font-semibold text-[#595959]">Pengaturan Toko</strong>.
                    </p>
                  </div>
                )}
              </div>

              <ul className="space-y-1.5 text-xs text-[#595959]">
                <li>
                  • Stok desimal dibulatkan ke bawah (<code className="font-mono">floor</code>) agar
                  ketersediaan tetap aman.
                </li>
                <li>
                  • Kategori diambil langsung dari kolom/sheet{' '}
                  <code className="font-mono">kategori</code>; baris kosong masuk ke{' '}
                  <code className="font-mono">Lainnya</code> dan bisa diubah di pratinjau.
                </li>
              </ul>
            </section>
          </div>

          {/* Full-width Preview Table */}
          {previewRows.length > 0 && (
            <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="h-5 w-5 text-ember-orange" />
                  <div>
                    <h2 className="text-base font-semibold text-graphite">Pratinjau: {fileName}</h2>
                    <div className="mt-0.5 flex flex-wrap gap-3 text-xs font-semibold">
                      <span className="text-sky-blue tabular-nums">{summary.updates} Berubah</span>
                      <span className="text-verdant-green tabular-nums">
                        {summary.inserts} Produk Baru
                      </span>
                      {summary.unchanged > 0 && (
                        <span className="text-[#737373] tabular-nums">
                          {summary.unchanged} Tidak Berubah (dilewati)
                        </span>
                      )}
                      {summary.invalids > 0 && (
                        <span className="text-alert-red tabular-nums">
                          {summary.invalids} Baris Error
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRawPreviewRows([]);
                      setFileName('');
                      setOverridePolicyEnabled(false);
                    }}
                    className="min-h-[40px] rounded-lg bg-fog px-4 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={committing || summary.updates + summary.inserts === 0}
                    onClick={() => void handleCommit()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-verdant-green px-5 py-2 text-xs font-semibold text-paper-white transition-opacity hover:opacity-95 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {committing
                        ? 'Menyimpan...'
                        : summary.updates + summary.inserts === 0
                          ? 'Tidak Ada Perubahan'
                          : `Simpan ${summary.updates + summary.inserts} Perubahan ke Katalog`}
                    </span>
                  </button>
                </div>
              </div>

              {missingCatalogCount > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-[#f5dca8] bg-paper-white px-4 py-2.5 text-xs text-[#595959]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                  <span>
                    <strong className="font-semibold text-graphite tabular-nums">
                      {missingCatalogCount} produk aktif
                    </strong>{' '}
                    di katalog SpiritGo tidak tercantum di file POS ini (stok &amp; data produk
                    tersebut tidak berubah).
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', `Semua (${previewRows.length})`],
                      ['update', `Berubah (${summary.updates})`],
                      ['insert', `Baru (${summary.inserts})`],
                      ['unchanged', `Tidak Berubah (${summary.unchanged})`],
                      ['uncategorized', `Perlu Kategori (${summary.uncategorized})`],
                      ['invalid', `Error (${summary.invalids})`],
                    ] as Array<[PreviewFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewFilter(id)}
                      className={`min-h-[40px] rounded-lg px-3.5 py-1 text-xs font-semibold transition-colors ${
                        previewFilter === id
                          ? 'bg-graphite text-paper-white'
                          : 'bg-fog text-graphite hover:bg-[#ececec]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={previewQuery}
                  onChange={(e) => setPreviewQuery(e.target.value)}
                  placeholder="Cari kode / nama di pratinjau..."
                  className="min-h-[40px] rounded-lg bg-fog px-4 text-xs font-medium text-graphite placeholder:text-[#737373] sm:w-64"
                />
              </div>

              {selectedRowIndices.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-fog px-4 py-3 text-xs">
                  <span className="font-semibold text-ember-orange tabular-nums">
                    {selectedRowIndices.length} baris pratinjau dipilih
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Pilih kategori massal pratinjau"
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-3 font-semibold text-graphite"
                    >
                      <option value="">Pilih kategori tujuan...</option>
                      {categoryNames.map((catName) => (
                        <option key={catName} value={catName}>
                          {catName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!bulkCategory}
                      onClick={applyBulkCategory}
                      className="min-h-[40px] rounded-lg bg-graphite px-4 font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-40"
                    >
                      Terapkan Kategori
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedRowIndices([])}
                      className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-3 font-semibold text-graphite transition-colors hover:bg-fog"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-xs font-bold text-[#737373]">
                      <th className="w-10 py-3 pr-2">
                        <button
                          type="button"
                          onClick={toggleSelectAllVisible}
                          aria-label={
                            allVisibleSelected ? 'Batal pilih semua tampil' : 'Pilih semua tampil'
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-full text-graphite hover:bg-fog"
                        >
                          {allVisibleSelected ? (
                            <CheckSquare className="h-4 w-4 text-ember-orange" />
                          ) : (
                            <Square className="h-4 w-4 text-[#737373]" />
                          )}
                        </button>
                      </th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 pr-3">Kode POS</th>
                      <th className="py-3 pr-3">Nama Barang</th>
                      <th className="py-3 pr-3">Kategori (Bisa Diubah)</th>
                      <th className="py-3 pr-3">Harga Jual SpiritGo</th>
                      <th className="py-3">Stok Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {visiblePreviewRows.map((row) => {
                      const checked = selectedRowIndices.includes(row.rowIndex);
                      const existingCatName = existingProductCatByCode.get(
                        row.kode_barang.toUpperCase(),
                      );
                      return (
                        <tr key={`${row.rowIndex}-${row.kode_barang}`} className="hover:bg-fog/60">
                          <td className="py-3 pr-2">
                            {row.action !== 'invalid' && (
                              <button
                                type="button"
                                onClick={() => toggleRowSelection(row.rowIndex)}
                                aria-label={`Pilih baris ${row.nama_barang}`}
                                className="flex h-8 w-8 items-center justify-center rounded-full text-graphite hover:bg-fog"
                              >
                                {checked ? (
                                  <CheckSquare className="h-4 w-4 text-ember-orange" />
                                ) : (
                                  <Square className="h-4 w-4 text-[#737373]" />
                                )}
                              </button>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            {row.action === 'update' && (
                              <span className="rounded-lg bg-[#e6f7fc] px-2.5 py-1 text-[11px] font-semibold text-sky-blue">
                                Berubah
                              </span>
                            )}
                            {row.action === 'insert' && (
                              <span className="rounded-lg bg-[#eaf9ef] px-2.5 py-1 text-[11px] font-semibold text-verdant-green">
                                Baru
                              </span>
                            )}
                            {row.action === 'unchanged' && (
                              <span className="rounded-lg bg-fog px-2.5 py-1 text-[11px] font-semibold text-[#595959]">
                                Tidak Berubah
                              </span>
                            )}
                            {row.action === 'invalid' && (
                              <span
                                title={row.error}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#ffecef] px-2.5 py-1 text-[11px] font-semibold text-alert-red"
                              >
                                <AlertTriangle className="h-3 w-3" /> Error
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 font-mono text-xs font-semibold text-graphite">
                            {row.kode_barang}
                          </td>
                          <td className="py-3 pr-3 font-semibold text-graphite">
                            {row.prevNama && row.prevNama.trim() !== row.nama_barang.trim() && (
                              <span className="block text-[11px] font-normal text-[#737373] line-through">
                                {row.prevNama}
                              </span>
                            )}
                            <span>{row.nama_barang}</span>
                            {row.error && (
                              <p className="text-[11px] font-medium text-alert-red">{row.error}</p>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-xs">
                            {row.action === 'invalid' ? (
                              <span className="text-[#737373]">-</span>
                            ) : (
                              <select
                                aria-label={`Kategori untuk ${row.nama_barang}`}
                                value={row.kategori ?? ''}
                                onChange={(e) =>
                                  setCategoryOverrides((prev) => ({
                                    ...prev,
                                    [row.rowIndex]: e.target.value,
                                  }))
                                }
                                className="min-h-[36px] rounded-lg border border-hairline bg-paper-white px-2.5 py-1 text-xs font-semibold text-graphite"
                              >
                                {(row.action === 'update' || row.action === 'unchanged') && (
                                  <option value="">
                                    {existingCatName ? `Tetap (${existingCatName})` : 'Tetap'}
                                  </option>
                                )}
                                {categoryNames.map((catName) => (
                                  <option key={catName} value={catName}>
                                    {catName}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="py-3 pr-3 font-semibold text-graphite tabular-nums">
                            {row.prevHarga !== undefined && row.prevHarga !== row.harga_satuan ? (
                              <span>
                                <span className="mr-1.5 text-xs font-normal text-[#737373] line-through">
                                  {formatRupiah(row.prevHarga)}
                                </span>
                                <span className="text-ember-orange">
                                  {formatRupiah(row.harga_satuan)}
                                </span>
                              </span>
                            ) : (
                              <span>
                                {formatRupiah(row.harga_satuan)}
                                {row.priceSource === 'cost' && row.rawHargaFile !== undefined && (
                                  <span className="block text-[11px] font-medium text-[#737373]">
                                    Beli POS: {formatRupiah(row.rawHargaFile)}
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-3 font-semibold text-graphite tabular-nums">
                            {row.prevStok !== undefined ? (
                              row.prevStok !== row.stok_akhir ? (
                                <span className="inline-flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-semibold text-[#737373]">
                                    {row.prevStok} →{' '}
                                  </span>
                                  <span className="text-verdant-green">{row.stok_akhir}</span>
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                      row.stok_akhir > row.prevStok
                                        ? 'bg-[#eaf9ef] text-verdant-green'
                                        : 'bg-[#ffecef] text-alert-red'
                                    }`}
                                  >
                                    {row.stok_akhir > row.prevStok
                                      ? `+${row.stok_akhir - row.prevStok}`
                                      : row.stok_akhir - row.prevStok}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-[#737373]">
                                  {row.stok_akhir} (tetap)
                                </span>
                              )
                            ) : (
                              <span>
                                {row.stok_akhir}
                                {row.fractionalStockFrom !== undefined && (
                                  <span className="ml-1 text-[11px] font-medium text-[#737373]">
                                    (POS: {row.fractionalStockFrom})
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Riwayat Import */
        <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-ember-orange" />
              <h2 className="text-sm font-semibold text-graphite">Riwayat Sinkronisasi Stok POS</h2>
            </div>
            <span className="rounded-lg bg-fog px-3 py-1 text-xs font-semibold text-[#595959] tabular-nums">
              {stockImports.length} catatan
            </span>
          </div>

          {stockImports.length === 0 ? (
            <p className="rounded-xl bg-fog px-4 py-4 text-xs text-[#595959]">
              Belum ada riwayat unggah POS.
            </p>
          ) : (
            <div className="space-y-2">
              {stockImports.map((imp) => (
                <div
                  key={imp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fog px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-graphite">{imp.file_name}</span>
                    <span className="ml-2 text-[#737373] tabular-nums">
                      {formatDateTimeShort(imp.created_at)}
                    </span>
                  </div>
                  <div className="flex gap-3 font-semibold tabular-nums">
                    <span className="text-sky-blue">{imp.updated_count} diperbarui</span>
                    <span className="text-verdant-green">{imp.inserted_count} baru</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
