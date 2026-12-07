import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Edit3,
  FolderPlus,
  ImagePlus,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Category, Product } from '../../types/spiritgo';
import { requiresCatalogPassword } from '../../utils/permissions';
import {
  CatalogStockFilter,
  filterAndSortCatalogProducts,
  formatRupiah,
  getProductPriceDropMeta,
  getStockStatusMeta,
} from '../../utils/formatters';
import {
  compressProductImage,
  CompressedImageResult,
  matchBulkPhotoFiles,
} from '../../utils/imageOptimizer';
import { CURATED_ACCENT_COLORS, resolveCategoryIconColor } from '../../utils/officialCategories';
import { getProductImageUrl } from '../../utils/productArt';
import { CategoryIcon, TwoToneHeading } from '../common/BrandMark';
import { PosImportView } from './PosImportView';

const ICON_OPTIONS = [
  'Wheat',
  'Sparkles',
  'Flame',
  'Coffee',
  'PenTool',
  'Package',
  'Layers',
  'Utensils',
  'Cookie',
  'CupSoda',
  'HeartPulse',
  'Droplets',
  'Smile',
  'Baby',
  'Gamepad2',
  'Home',
];

function RemoveBgSwitch({
  checked,
  onToggle,
  subtitle,
}: {
  checked: boolean;
  onToggle: () => void;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
        checked ? 'border-ember-orange bg-paper-white' : 'border-hairline bg-fog'
      }`}
    >
      <div className="min-w-0">
        <div className="font-semibold text-graphite">Hapus Background Otomatis (AI)</div>
        <div className="text-xs text-[#595959]">{subtitle}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`text-xs font-semibold tabular-nums ${
            checked ? 'text-ember-orange' : 'text-[#737373]'
          }`}
        >
          {checked ? 'ON' : 'OFF'}
        </span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            checked ? 'bg-ember-orange' : 'bg-[#cccccc]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-paper-white transition-transform ${
              checked ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </div>
    </button>
  );
}

export function MasterCatalogView() {
  const {
    user,
    categories,
    products,
    settings,
    saveProductItem,
    bulkUploadPhotos,
    bulkAssignProducts,
    saveCategoryItem,
    removeCategoryItem,
    moveCategoryOrder,
    moveCategoryPosition,
    verifyOwnPassword,
    notify,
  } = useSpiritGo();

  const [subTab, setSubTab] = useState<'products' | 'categories' | 'import'>('products');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<CatalogStockFilter>('all');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [bulkCatId, setBulkCatId] = useState('');

  // Product modal state
  const [editingProd, setEditingProd] = useState<Partial<Product> | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeBgSingle, setRemoveBgSingle] = useState(false);
  const [clearPriceDrop, setClearPriceDrop] = useState(false);
  const [catalogPassPrompt, setCatalogPassPrompt] = useState<
    null | { mode: 'delete-photo' } | { mode: 'delete-category'; category: Category }
  >(null);
  const [catalogPassInput, setCatalogPassInput] = useState('');
  const [catalogPassError, setCatalogPassError] = useState('');
  const [verifyingCatalogPass, setVerifyingCatalogPass] = useState(false);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string | null>(null);
  const [processedPreview, setProcessedPreview] = useState<{
    url: string;
    result: CompressedImageResult;
  } | null>(null);
  const [previewProcessing, setPreviewProcessing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [savingProd, setSavingProd] = useState(false);

  useEffect(() => {
    if (!imageFile) {
      setOriginalPreviewUrl(null);
      setProcessedPreview(null);
      setPreviewError(null);
      setPreviewProcessing(false);
      return;
    }

    let cancelled = false;
    const origUrl = URL.createObjectURL(imageFile);
    setOriginalPreviewUrl(origUrl);
    setProcessedPreview(null);
    setPreviewError(null);
    setPreviewProcessing(true);

    let nextProcessedUrl: string | null = null;
    void compressProductImage(imageFile, { removeBackground: removeBgSingle })
      .then((res) => {
        if (cancelled) return;
        nextProcessedUrl = URL.createObjectURL(res.blob);
        setProcessedPreview({ url: nextProcessedUrl, result: res });
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewError((err as Error).message || 'Gagal memproses pratinjau gambar.');
      })
      .finally(() => {
        if (!cancelled) setPreviewProcessing(false);
      });

    return () => {
      cancelled = true;
      URL.revokeObjectURL(origUrl);
      if (nextProcessedUrl) URL.revokeObjectURL(nextProcessedUrl);
    };
  }, [imageFile, removeBgSingle]);

  // Category modal state
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  // Bulk Photo Upload modal state
  const singlePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [showBulkPhotoModal, setShowBulkPhotoModal] = useState(false);
  const [bulkPhotoFiles, setBulkPhotoFiles] = useState<File[]>([]);
  const [removeBgBulk, setRemoveBgBulk] = useState(false);
  const [uploadingBulkPhotos, setUploadingBulkPhotos] = useState(false);

  const bulkPhotoPreview = useMemo(
    () => matchBulkPhotoFiles(bulkPhotoFiles, products),
    [bulkPhotoFiles, products],
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const savedEditingProduct = useMemo(
    () =>
      editingProd?.kode_barang
        ? (products.find((p) => p.kode_barang === editingProd.kode_barang) ?? null)
        : null,
    [editingProd?.kode_barang, products],
  );
  const isEditingExistingProduct = Boolean(savedEditingProduct);
  const savedPriceDropMeta = useMemo(
    () =>
      savedEditingProduct
        ? getProductPriceDropMeta({
            ...savedEditingProduct,
            stok_tersedia: Math.max(1, savedEditingProduct.stok_tersedia),
          })
        : null,
    [savedEditingProduct],
  );

  function applyDeleteProductPhoto() {
    setImageFile(null);
    if (singlePhotoInputRef.current) singlePhotoInputRef.current.value = '';
    if (editingProd) {
      setEditingProd({ ...editingProd, image_url: '' });
    }
  }

  function requestDeleteProductPhoto() {
    if (requiresCatalogPassword(user?.role) && isEditingExistingProduct) {
      setCatalogPassInput('');
      setCatalogPassError('');
      setCatalogPassPrompt({ mode: 'delete-photo' });
      return;
    }
    applyDeleteProductPhoto();
  }

  function requestDeleteCategory(cat: Category) {
    if (products.some((p) => p.category_id === cat.id)) {
      notify('error', 'Kategori masih dipakai produk. Pindahkan produk terlebih dahulu.');
      return;
    }
    if (requiresCatalogPassword(user?.role)) {
      setCatalogPassInput('');
      setCatalogPassError('');
      setCatalogPassPrompt({ mode: 'delete-category', category: cat });
      return;
    }
    void removeCategoryItem(cat.id).catch((e: Error) => notify('error', e.message));
  }

  async function handleConfirmCatalogPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!catalogPassPrompt) return;
    if (!catalogPassInput) {
      setCatalogPassError('Masukkan password akun Anda terlebih dahulu.');
      return;
    }
    setCatalogPassError('');
    setVerifyingCatalogPass(true);
    try {
      if (catalogPassPrompt.mode === 'delete-photo') {
        await verifyOwnPassword(catalogPassInput);
        applyDeleteProductPhoto();
      } else {
        await removeCategoryItem(catalogPassPrompt.category.id, catalogPassInput);
      }
      setCatalogPassPrompt(null);
      setCatalogPassInput('');
    } catch (err) {
      setCatalogPassError((err as Error).message || 'Password konfirmasi tidak valid.');
    } finally {
      setVerifyingCatalogPass(false);
    }
  }

  const lowStockThreshold = Math.max(1, settings.low_stock_threshold ?? 5);
  const minPromoDiscountPercent = Math.max(1, settings.min_promo_discount_percent ?? 1);

  const filteredProducts = useMemo(
    () =>
      filterAndSortCatalogProducts(products, {
        selectedCategoryId: catFilter,
        searchQuery: search,
        stockFilter,
        categoryMap: catMap,
        includeInactive: true,
        lowStockThreshold,
        minPromoDiscountPercent,
      }),
    [catFilter, catMap, lowStockThreshold, minPromoDiscountPercent, products, search, stockFilter],
  );

  const stockCounts = useMemo(() => {
    let available = 0;
    let low = 0;
    let outOfStock = 0;
    for (const p of products) {
      if (p.stok_tersedia <= 0) {
        outOfStock += 1;
      } else {
        available += 1;
        if (p.stok_tersedia <= lowStockThreshold) {
          low += 1;
        }
      }
    }
    return {
      all: products.length,
      available,
      low,
      outOfStock,
    };
  }, [lowStockThreshold, products]);

  const productCountByCat = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedCodes.includes(p.kode_barang));

  function toggleSelectAllFiltered() {
    const filteredCodes = filteredProducts.map((p) => p.kode_barang);
    if (allFilteredSelected) {
      const set = new Set(filteredCodes);
      setSelectedCodes((prev) => prev.filter((c) => !set.has(c)));
    } else {
      setSelectedCodes((prev) => Array.from(new Set([...prev, ...filteredCodes])));
    }
  }

  function toggleSelect(code: string) {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleBulkAssign() {
    if (!bulkCatId || selectedCodes.length === 0) return;
    try {
      await bulkAssignProducts(selectedCodes, bulkCatId);
      setSelectedCodes([]);
      setBulkCatId('');
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleQuickStock(prod: Product, nextStock: number) {
    if (nextStock < 0) return;
    try {
      await saveProductItem({
        kode_barang: prod.kode_barang,
        category_id: prod.category_id,
        nama_barang: prod.nama_barang,
        deskripsi: prod.deskripsi,
        harga_satuan: prod.harga_satuan,
        stok_tersedia: nextStock,
        image_url: prod.image_url,
        is_active: prod.is_active,
      });
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProd?.kode_barang || !editingProd.nama_barang || !editingProd.category_id) {
      notify('error', 'Kode barang, nama barang, dan kategori wajib diisi.');
      return;
    }
    setSavingProd(true);
    try {
      await saveProductItem(
        {
          kode_barang: editingProd.kode_barang,
          category_id: editingProd.category_id,
          nama_barang: editingProd.nama_barang,
          deskripsi: editingProd.deskripsi ?? '',
          harga_satuan: Number(editingProd.harga_satuan ?? 0),
          stok_tersedia: Number(editingProd.stok_tersedia ?? 0),
          image_url: editingProd.image_url,
          is_active: editingProd.is_active ?? true,
        },
        imageFile,
        {
          removeBackground: removeBgSingle,
          precompressed: processedPreview?.result,
          clearPriceDrop,
        },
      );
      setEditingProd(null);
      setImageFile(null);
      setRemoveBgSingle(false);
      setClearPriceDrop(false);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSavingProd(false);
    }
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCat?.nama_kategori) return;
    setSavingCat(true);
    try {
      await saveCategoryItem({
        id: editingCat.id,
        nama_kategori: editingCat.nama_kategori,
        icon_name: editingCat.icon_name || 'Package',
        accent_color: editingCat.accent_color || '#ff5406',
        urutan: Number(editingCat.urutan ?? categories.length + 1),
      });
      setEditingCat(null);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSavingCat(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <TwoToneHeading
          accent="Master"
          rest="Katalog & Kategori"
          accentTone="orange"
          as="h1"
          className="text-[28px]"
        />

        <div
          role="tablist"
          aria-label="Sub-menu Master Katalog"
          className="inline-flex flex-wrap rounded-xl bg-fog p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'products'}
            onClick={() => setSubTab('products')}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'products'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Produk ({products.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'categories'}
            onClick={() => setSubTab('categories')}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'categories'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Kategori ({categories.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'import'}
            onClick={() => setSubTab('import')}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'import'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Import Stok
          </button>
        </div>
      </div>

      {subTab === 'products' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau kode POS"
                className="min-h-[40px] w-full rounded-lg border border-hairline bg-fog pl-10 pr-3 text-xs text-graphite focus:border-ember-orange focus:bg-paper-white sm:text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:shrink-0 lg:items-center">
              <select
                aria-label="Filter kategori"
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-hairline bg-fog px-3 text-xs font-semibold text-graphite tabular-nums sm:text-sm lg:w-[190px] xl:w-[220px]"
              >
                <option value="ALL">Semua Kategori ({products.length})</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama_kategori} ({productCountByCat.get(c.id) ?? 0})
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter status stok"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as CatalogStockFilter)}
                className={`min-h-[40px] w-full rounded-lg bg-fog px-3 text-xs font-semibold tabular-nums sm:text-sm lg:w-[160px] xl:w-[180px] ${
                  stockFilter === 'out_of_stock'
                    ? 'border border-alert-red text-alert-red'
                    : 'border border-hairline text-graphite'
                }`}
              >
                <option value="all">Semua Stok ({stockCounts.all})</option>
                <option value="available">Tersedia (&gt; 0) ({stockCounts.available})</option>
                <option value="low">
                  Menipis (1–{lowStockThreshold}) ({stockCounts.low})
                </option>
                <option value="out_of_stock">Stok 0 (Habis) ({stockCounts.outOfStock})</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 lg:shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBulkPhotoFiles([]);
                  setShowBulkPhotoModal(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
              >
                <ImagePlus className="h-4 w-4 text-[#595959]" />
                <span>Upload Banyak Foto</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingProd({
                    kode_barang: '',
                    nama_barang: '',
                    category_id: categories[0]?.id ?? '',
                    harga_satuan: 0,
                    stok_tersedia: 0,
                    deskripsi: '',
                    is_active: true,
                  });
                  setClearPriceDrop(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-ember-orange px-3.5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Produk</span>
              </button>
            </div>
          </div>

          {/* Bulk Assign Bar */}
          {selectedCodes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-fog px-5 py-3">
              <span className="text-xs font-semibold text-ember-orange tabular-nums">
                {selectedCodes.length} produk dipilih
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkCatId}
                  onChange={(e) => setBulkCatId(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-4 text-xs font-semibold text-graphite"
                >
                  <option value="">Pilih kategori tujuan...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nama_kategori}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkCatId}
                  onClick={() => void handleBulkAssign()}
                  className="min-h-[40px] rounded-lg bg-graphite px-4 text-xs font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-40"
                >
                  Terapkan Kategori Massal
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCodes([])}
                  className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-3 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-hairline bg-paper-white p-4">
            <table className="w-full min-w-[740px] text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs font-semibold text-[#737373]">
                  <th className="w-10 py-3 pr-2">
                    <button
                      type="button"
                      onClick={toggleSelectAllFiltered}
                      aria-label={
                        allFilteredSelected ? 'Batal pilih semua' : 'Pilih semua produk tampil'
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-full text-graphite hover:bg-fog"
                    >
                      {allFilteredSelected ? (
                        <CheckSquare className="h-4 w-4 text-ember-orange" />
                      ) : (
                        <Square className="h-4 w-4 text-[#737373]" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 pr-3">Produk</th>
                  <th className="py-3 pr-3">Kategori</th>
                  <th className="py-3 pr-3">Harga</th>
                  <th className="py-3 pr-3">Penyesuaian Stok</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filteredProducts.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-sm font-medium text-[#737373]"
                    >
                      Tidak ada produk yang sesuai filter saat ini.
                    </td>
                  </tr>
                )}
                {filteredProducts.map((prod) => {
                  const cat = catMap.get(prod.category_id);
                  const stockMeta = getStockStatusMeta(prod.stok_tersedia, {
                    lowStockThreshold,
                  });
                  const priceDropMeta = getProductPriceDropMeta(prod, minPromoDiscountPercent);
                  const checked = selectedCodes.includes(prod.kode_barang);

                  return (
                    <tr key={prod.kode_barang} className="hover:bg-fog/50">
                      <td className="py-3 pr-2">
                        <button
                          type="button"
                          onClick={() => toggleSelect(prod.kode_barang)}
                          aria-label={`Pilih ${prod.nama_barang}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full text-graphite hover:bg-fog"
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-ember-orange" />
                          ) : (
                            <Square className="h-4 w-4 text-[#737373]" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={getProductImageUrl(
                              prod,
                              cat ? resolveCategoryIconColor(cat.accent_color) : undefined,
                            )}
                            alt={prod.nama_barang}
                            className="h-11 w-11 rounded-lg bg-fog object-cover"
                          />
                          <div>
                            <div className="font-semibold text-graphite">{prod.nama_barang}</div>
                            <div className="font-mono text-xs text-[#737373]">
                              {prod.kode_barang}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className="rounded-lg bg-fog px-2.5 py-1 text-xs font-semibold"
                          style={{
                            color: cat ? resolveCategoryIconColor(cat.accent_color) : '#bd4be5',
                          }}
                        >
                          {cat?.nama_kategori ?? 'Lainnya'}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-semibold text-graphite tabular-nums">
                        <div>{formatRupiah(prod.harga_satuan)}</div>
                        {priceDropMeta.hasPriceDrop && priceDropMeta.previousPrice !== null && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-[#737373] line-through">
                              {formatRupiah(priceDropMeta.previousPrice)}
                            </span>
                            <span className="rounded bg-[#fff1eb] px-1.5 py-0.5 font-semibold text-ember-orange">
                              {priceDropMeta.badgeLabel}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleQuickStock(prod, prod.stok_tersedia - 1)}
                            className="h-8 w-8 rounded-full bg-fog text-sm font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                          >
                            -
                          </button>
                          <span
                            className={`min-w-[56px] text-center text-xs font-semibold tabular-nums ${stockMeta.colorClass}`}
                          >
                            {prod.stok_tersedia} pcs
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleQuickStock(prod, prod.stok_tersedia + 1)}
                            className="h-8 w-8 rounded-full bg-fog text-sm font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProd(prod);
                            setImageFile(null);
                            setClearPriceDrop(false);
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-fog px-3.5 py-1.5 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'categories' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditingCat({
                  nama_kategori: '',
                  icon_name: 'Package',
                  accent_color: '#ff5406',
                  urutan: categories.length + 1,
                })
              }
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-ember-orange px-5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange"
            >
              <FolderPlus className="h-4 w-4" />
              <span>Tambah Kategori</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-hairline bg-paper-white p-4">
            <table aria-label="Daftar kategori" className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs font-semibold text-[#737373]">
                  <th className="py-3 pr-3">Urutan</th>
                  <th className="py-3 pr-3">Kategori</th>
                  <th className="py-3 pr-3">Jumlah Produk</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {categories.map((cat, idx) => {
                  const position = idx + 1;
                  const count = productCountByCat.get(cat.id) ?? 0;
                  return (
                    <tr key={cat.id} className="hover:bg-fog/50">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Posisi urutan ${cat.nama_kategori}`}
                            value={position}
                            onChange={(e) =>
                              void moveCategoryPosition(cat.id, Number(e.target.value)).catch(
                                (err: Error) => notify('error', err.message),
                              )
                            }
                            className="min-h-[40px] rounded-lg bg-fog px-3 text-xs font-semibold text-graphite tabular-nums"
                          >
                            {categories.map((_, posIdx) => {
                              const pos = posIdx + 1;
                              return (
                                <option key={pos} value={pos}>
                                  #{pos}
                                </option>
                              );
                            })}
                          </select>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              void moveCategoryOrder(cat.id, 'up').catch((err: Error) =>
                                notify('error', err.message),
                              )
                            }
                            aria-label={`Naikkan urutan ${cat.nama_kategori}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-fog text-graphite hover:bg-[#ececec] disabled:opacity-30"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === categories.length - 1}
                            onClick={() =>
                              void moveCategoryOrder(cat.id, 'down').catch((err: Error) =>
                                notify('error', err.message),
                              )
                            }
                            aria-label={`Turunkan urutan ${cat.nama_kategori}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-fog text-graphite hover:bg-[#ececec] disabled:opacity-30"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fog"
                            style={{ color: resolveCategoryIconColor(cat.accent_color) }}
                          >
                            <CategoryIcon name={cat.icon_name} className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-graphite">{cat.nama_kategori}</div>
                            <div className="flex items-center gap-1.5 text-xs text-[#737373]">
                              <span
                                aria-hidden="true"
                                className="inline-block h-2.5 w-2.5 rounded-full"
                                style={{
                                  backgroundColor: resolveCategoryIconColor(cat.accent_color),
                                }}
                              />
                              <span className="tabular-nums">Urutan #{position}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-semibold text-graphite tabular-nums">
                        {count} produk
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingCat(cat)}
                            aria-label={`Edit kategori ${cat.nama_kategori}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-fog text-graphite hover:bg-[#ececec]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteCategory(cat)}
                            aria-label={`Hapus kategori ${cat.nama_kategori}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-fog text-alert-red hover:bg-[#ececec]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <PosImportView embedded />
      )}

      {/* Modal Edit/Tambah Produk */}
      {editingProd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-graphite">
                {isEditingExistingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingProd(null);
                  setClearPriceDrop(false);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-graphite">
                    Kode Barang POS
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProd.kode_barang ?? ''}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, kode_barang: e.target.value })
                    }
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-graphite">Kategori</label>
                  <select
                    value={editingProd.category_id ?? ''}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, category_id: e.target.value })
                    }
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama_kategori}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-graphite">
                  Nama Barang
                </label>
                <input
                  type="text"
                  required
                  value={editingProd.nama_barang ?? ''}
                  onChange={(e) => setEditingProd({ ...editingProd, nama_barang: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-graphite">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingProd.harga_satuan ?? 0}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, harga_satuan: Number(e.target.value) })
                    }
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-graphite">
                    Stok Tersedia
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingProd.stok_tersedia ?? 0}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, stok_tersedia: Number(e.target.value) })
                    }
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite tabular-nums"
                  />
                </div>
              </div>

              {savedEditingProduct &&
                savedPriceDropMeta?.hasPriceDrop &&
                savedPriceDropMeta.previousPrice !== null &&
                Number(editingProd.harga_satuan ?? 0) === savedEditingProduct.harga_satuan && (
                  <div className="rounded-xl border border-hairline bg-[#fff1eb] p-3">
                    <div className="text-xs font-semibold text-graphite">
                      Label promo aktif:{' '}
                      <span className="text-ember-orange">{savedPriceDropMeta.badgeLabel}</span>{' '}
                      <span className="font-normal text-[#595959]">
                        (dari {formatRupiah(savedPriceDropMeta.previousPrice)})
                      </span>
                    </div>
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-graphite">
                      <input
                        type="checkbox"
                        checked={clearPriceDrop}
                        onChange={(e) => setClearPriceDrop(e.target.checked)}
                        className="h-4 w-4 rounded border-hairline accent-ember-orange"
                      />
                      <span>Hapus label Hemat % (kembalikan ke tampilan harga normal)</span>
                    </label>
                  </div>
                )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-graphite">
                  Foto Produk (Opsional · otomatis dikompres ≤ 80 KB)
                </label>
                {!imageFile && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-fog p-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={getProductImageUrl({
                          kode_barang: editingProd.kode_barang ?? 'NEW',
                          nama_barang: editingProd.nama_barang ?? '',
                          image_url: editingProd.image_url,
                        })}
                        alt={editingProd.nama_barang || 'Pratinjau foto produk'}
                        className="h-12 w-12 shrink-0 rounded-lg border border-hairline bg-paper-white object-cover"
                      />
                      <div className="min-w-0 text-xs">
                        <div className="font-semibold text-graphite">
                          {editingProd.image_url?.trim()
                            ? 'Foto Produk Aktif'
                            : 'Gambar Default Aktif'}
                        </div>
                        <div className="truncate text-xs text-[#595959]">
                          {editingProd.image_url?.trim()
                            ? 'Upload file baru untuk mengganti atau hapus ke default.'
                            : 'Menampilkan gambar default “Gambar Tak Tersedia”.'}
                        </div>
                      </div>
                    </div>
                    {Boolean(editingProd.image_url?.trim()) && (
                      <button
                        type="button"
                        onClick={requestDeleteProductPhoto}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#f5c2c7] bg-paper-white px-3 py-1.5 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus Foto</span>
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={singlePhotoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                    className="block min-w-0 flex-1 text-xs text-[#595959] file:mr-3 file:rounded-lg file:border-0 file:bg-fog file:px-4 file:py-2 file:text-xs file:font-semibold file:text-graphite"
                  />
                  {imageFile && (
                    <button
                      type="button"
                      onClick={requestDeleteProductPhoto}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#f5c2c7] bg-paper-white px-3 py-1.5 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>
                {imageFile && (
                  <>
                    <RemoveBgSwitch
                      checked={removeBgSingle}
                      onToggle={() => setRemoveBgSingle((v) => !v)}
                      subtitle="Matikan (OFF) jika foto sudah berlatar bersih. Nyalakan (ON) untuk foto kamera HP."
                    />

                    {/* Preview Sebelum vs Sesudah */}
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-fog p-3">
                      <div className="space-y-1.5 text-center">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#595959]">
                          <span>Sebelum</span>
                          <span className="tabular-nums">
                            {Math.max(1, Math.round(imageFile.size / 1024))} KB
                          </span>
                        </div>
                        <div className="aspect-square overflow-hidden rounded-lg border border-hairline bg-paper-white">
                          {originalPreviewUrl && (
                            <img
                              src={originalPreviewUrl}
                              alt="Preview foto sebelum diproses"
                              className="h-full w-full object-contain"
                            />
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 text-center">
                        <div className="flex items-center justify-between text-xs font-semibold text-graphite">
                          <span>Sesudah {removeBgSingle ? '(AI)' : ''}</span>
                          <span className="text-verdant-green tabular-nums">
                            {processedPreview
                              ? `${Math.max(1, Math.round(processedPreview.result.blob.size / 1024))} KB`
                              : previewProcessing
                                ? '...'
                                : '-'}
                          </span>
                        </div>
                        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-hairline bg-paper-white">
                          {previewProcessing ? (
                            <span className="px-2 text-xs font-semibold text-[#595959]">
                              {removeBgSingle ? 'Memproses AI...' : 'Mengompres...'}
                            </span>
                          ) : previewError ? (
                            <span className="px-2 text-xs font-semibold text-alert-red">
                              {previewError}
                            </span>
                          ) : processedPreview ? (
                            <img
                              src={processedPreview.url}
                              alt="Preview foto sesudah diproses"
                              className="h-full w-full object-contain"
                            />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <button
                type="submit"
                disabled={savingProd || previewProcessing}
                className="min-h-[44px] w-full rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
              >
                {savingProd
                  ? removeBgSingle && imageFile
                    ? 'Membersihkan Background & Menyimpan...'
                    : 'Menyimpan...'
                  : 'Simpan Produk'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit/Tambah Kategori */}
      {editingCat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-graphite">
                {editingCat.id ? 'Edit Kategori' : 'Tambah Kategori'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-graphite">
                  Nama Kategori
                </label>
                <input
                  type="text"
                  required
                  value={editingCat.nama_kategori ?? ''}
                  onChange={(e) => setEditingCat({ ...editingCat, nama_kategori: e.target.value })}
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-graphite">Ikon</label>
                <div className="flex flex-wrap gap-2">
                  {ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setEditingCat({ ...editingCat, icon_name: ic })}
                      className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                        editingCat.icon_name === ic
                          ? 'bg-graphite text-paper-white'
                          : 'bg-fog text-graphite'
                      }`}
                    >
                      <CategoryIcon
                        name={ic}
                        className="h-4 w-4"
                        style={
                          editingCat.icon_name === ic
                            ? undefined
                            : { color: resolveCategoryIconColor(editingCat.accent_color) }
                        }
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-graphite">
                  Warna Aksen
                </label>
                <div className="flex flex-wrap gap-2">
                  {CURATED_ACCENT_COLORS.map((clr) => (
                    <button
                      key={clr}
                      type="button"
                      onClick={() => setEditingCat({ ...editingCat, accent_color: clr })}
                      aria-label={`Warna ${clr}`}
                      className={`h-9 w-9 rounded-full border-2 transition-colors ${
                        editingCat.accent_color === clr
                          ? 'border-graphite ring-2 ring-graphite ring-offset-2'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: clr }}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingCat}
                className="min-h-[44px] w-full rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal"
              >
                {savingCat ? 'Menyimpan...' : 'Simpan Kategori'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Upload Banyak Foto Sekaligus (hemat kuota Supabase Free Plan) */}
      {showBulkPhotoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Upload banyak foto produk"
        >
          <div className="w-full max-w-lg rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-graphite">Upload Banyak Foto Sekaligus</h2>
              <button
                type="button"
                aria-label="Tutup upload banyak foto"
                onClick={() => setShowBulkPhotoModal(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl bg-fog p-3.5 text-xs leading-relaxed text-[#595959]">
                <p className="font-semibold text-graphite">Cara pakai (ramah Supabase Gratis):</p>
                <p className="mt-1">
                  1. Beri nama file foto persis sesuai <strong>Kode Barang</strong> (contoh:{' '}
                  <code className="font-mono">8992761136017.jpg</code> atau{' '}
                  <code className="font-mono">SMB-001.png</code>).
                </p>
                <p>
                  2. Pilih puluhan foto sekaligus. Aplikasi otomatis mengecilkan ke maks.{' '}
                  <strong>600×600 px (≤ 80 KB)</strong> &amp; menimpa file lama tanpa menumpuk
                  sampah.
                </p>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-strong bg-fog px-5 py-6 text-center transition-colors hover:border-ember-orange">
                <Upload className="h-6 w-6 text-ember-orange" />
                <span className="mt-2 text-xs font-semibold text-graphite">
                  Pilih Banyak File Foto (JPG / PNG / WebP)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => setBulkPhotoFiles(Array.from(e.target.files ?? []))}
                />
              </label>

              {bulkPhotoFiles.length > 0 && (
                <div className="space-y-2 rounded-xl border border-hairline p-3.5 text-xs">
                  <div className="flex items-center justify-between font-semibold tabular-nums">
                    <span className="text-verdant-green">
                      Cocok: {bulkPhotoPreview.matched.length} produk
                    </span>
                    <span className="text-alert-red">
                      Tidak cocok: {bulkPhotoPreview.unmatched.length} file
                    </span>
                  </div>
                  {bulkPhotoPreview.unmatched.length > 0 && (
                    <p className="max-h-20 overflow-y-auto text-xs text-[#595959]">
                      Kode tidak ditemukan:{' '}
                      {bulkPhotoPreview.unmatched
                        .slice(0, 10)
                        .map((u) => u.extractedCode || u.file.name)
                        .join(', ')}
                      {bulkPhotoPreview.unmatched.length > 10 ? '...' : ''}
                    </p>
                  )}
                </div>
              )}

              <RemoveBgSwitch
                checked={removeBgBulk}
                onToggle={() => setRemoveBgBulk((v) => !v)}
                subtitle="OFF = cepat tanpa AI (foto sudah bersih). ON = hapus latar 1-per-1 (disarankan 10–20 foto)."
              />

              <button
                type="button"
                disabled={bulkPhotoPreview.matched.length === 0 || uploadingBulkPhotos}
                onClick={async () => {
                  setUploadingBulkPhotos(true);
                  try {
                    const res = await bulkUploadPhotos(
                      bulkPhotoPreview.matched.map((m) => ({
                        kodeBarang: m.product.kode_barang,
                        file: m.file,
                      })),
                      { removeBackground: removeBgBulk },
                    );
                    if (res.failed.length === 0) {
                      setShowBulkPhotoModal(false);
                    }
                  } finally {
                    setUploadingBulkPhotos(false);
                  }
                }}
                className="min-h-[44px] w-full rounded-lg bg-ember-orange px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-45"
              >
                {uploadingBulkPhotos
                  ? removeBgBulk
                    ? 'Membersihkan Background & Mengunggah...'
                    : 'Mengompres & Mengunggah...'
                  : `Upload ${bulkPhotoPreview.matched.length} Foto Sekarang`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Password Kasir (Hapus Foto / Hapus Kategori) */}
      {catalogPassPrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Password Kasir"
        >
          <div className="w-full max-w-md rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-graphite">
                {catalogPassPrompt.mode === 'delete-photo'
                  ? 'Konfirmasi Hapus Foto Produk'
                  : 'Konfirmasi Hapus Kategori'}
              </h2>
              <button
                type="button"
                aria-label="Tutup konfirmasi password"
                onClick={() => setCatalogPassPrompt(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog text-graphite"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-[#595959]">
              {catalogPassPrompt.mode === 'delete-photo'
                ? 'Sebagai Kasir, masukkan password akun Anda sendiri sebelum menghapus foto produk.'
                : `Sebagai Kasir, masukkan password akun Anda sendiri untuk menghapus kategori "${catalogPassPrompt.category.nama_kategori}".`}
            </p>
            {catalogPassError && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-[#f5c2c7] bg-paper-white px-3.5 py-2.5 text-xs font-medium text-alert-red"
              >
                {catalogPassError}
              </div>
            )}
            <form onSubmit={handleConfirmCatalogPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="catalog-confirm-password"
                  className="mb-1.5 block text-xs font-semibold text-graphite"
                >
                  Password Kasir
                </label>
                <input
                  id="catalog-confirm-password"
                  type="password"
                  required
                  value={catalogPassInput}
                  onChange={(e) => setCatalogPassInput(e.target.value)}
                  placeholder="Masukkan password akun Anda"
                  className="min-h-[44px] w-full rounded-lg border border-hairline bg-fog px-4 text-sm text-graphite focus:border-ember-orange focus:bg-paper-white focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCatalogPassPrompt(null)}
                  className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-4 py-2 text-xs font-semibold text-graphite hover:bg-fog"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={verifyingCatalogPass}
                  className="min-h-[40px] rounded-lg bg-alert-red px-4 py-2 text-xs font-semibold text-paper-white transition-colors hover:opacity-90 disabled:opacity-50"
                >
                  {verifyingCatalogPass ? 'Memverifikasi...' : 'Konfirmasi & Lanjutkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
