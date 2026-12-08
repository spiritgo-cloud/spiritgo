import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Megaphone,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Product } from '../../types/spiritgo';
import {
  CatalogSortMode,
  filterAndSortCatalogProducts,
  formatPickupDurationLabel,
  formatRupiah,
  getProductPriceDropMeta,
  getStockStatusMeta,
  getStoreOpenStatusMeta,
  getStorePauseNotice,
  summarizeCatalogCategories,
} from '../../utils/formatters';
import { ALL_PRODUCTS_ICON_COLOR, resolveCategoryIconColor } from '../../utils/officialCategories';
import { evaluateMiniCartCheckoutState, triggerFlyToCart } from '../../utils/cartMotion';
import { getProductImageUrl } from '../../utils/productArt';
import { CategoryIcon, TwoToneHeading } from '../common/BrandMark';
import { MiniCartBar } from './MiniCartBar';
import { ProductDetailModal } from './ProductDetailModal';

type SortMode = CatalogSortMode;

export function CatalogView({
  onGoToCart,
  forceMobileGrid = false,
}: {
  onGoToCart?: () => void;
  forceMobileGrid?: boolean;
}) {
  const {
    user,
    categories,
    products,
    orders,
    cart,
    cartCount,
    cartTotal,
    settings,
    loadingData,
    addToCart,
    updateCartQty,
    showOutOfStockProducts,
    setShowOutOfStockProducts,
  } = useSpiritGo();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [showMobileCategories, setShowMobileCategories] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [marqueeDone, setMarqueeDone] = useState(false);
  const [miniCartBumpTick, setMiniCartBumpTick] = useState(0);

  useEffect(() => {
    setMarqueeDone(false);
  }, [settings.store_announcement]);

  function selectCategory(categoryId: string) {
    setSelectedCategoryId(categoryId);
    setShowMobileCategories(false);
    if (
      !forceMobileGrid &&
      typeof window !== 'undefined' &&
      typeof window.scrollTo === 'function'
    ) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const orderedCategories = useMemo(
    () => [...categories].sort((a, b) => a.urutan - b.urutan),
    [categories],
  );

  const categoryMap = useMemo(
    () => new Map(orderedCategories.map((c) => [c.id, c])),
    [orderedCategories],
  );

  const categorySummary = useMemo(
    () => summarizeCatalogCategories(products, { includeOutOfStock: showOutOfStockProducts }),
    [products, showOutOfStockProducts],
  );

  const filteredMobileCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return orderedCategories;
    return orderedCategories.filter((c) => c.nama_kategori.toLowerCase().includes(q));
  }, [categorySearch, orderedCategories]);

  useEffect(() => {
    if (!showMobileCategories) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMobileCategories(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showMobileCategories]);

  useEffect(() => {
    if (!showOutOfStockProducts && selectedCategoryId === 'OUT_OF_STOCK') {
      setSelectedCategoryId('ALL');
    }
  }, [selectedCategoryId, showOutOfStockProducts]);

  const cartQtyMap = useMemo(() => new Map(cart.map((c) => [c.kode_barang, c.qty])), [cart]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.kode_barang, p])), [products]);
  const activeMemberOrdersCount = useMemo(
    () =>
      user
        ? orders.filter(
            (o) => o.user_id === user.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL'),
          ).length
        : 0,
    [orders, user],
  );
  const miniCartSummary = evaluateMiniCartCheckoutState({
    cart,
    productsByCode: productMap,
    settings,
    activeMemberOrdersCount,
    cartCount,
    cartTotal,
  });

  function handleAddWithMotion(kodeBarang: string, qty: number, triggerEl?: HTMLElement | null) {
    addToCart(kodeBarang, qty);
    triggerFlyToCart(triggerEl, {
      onArrive: () => setMiniCartBumpTick((prev) => prev + 1),
    });
  }

  function handleIncrementWithMotion(
    kodeBarang: string,
    nextQty: number,
    triggerEl?: HTMLElement | null,
  ) {
    updateCartQty(kodeBarang, nextQty);
    triggerFlyToCart(triggerEl, {
      onArrive: () => setMiniCartBumpTick((prev) => prev + 1),
    });
  }

  const lowStockThreshold = Math.max(1, settings.low_stock_threshold ?? 5);
  const minPromoDiscountPercent = Math.max(1, settings.min_promo_discount_percent ?? 1);
  const stockDisplayMode = settings.stock_display_mode ?? 'exact';

  const filteredProducts = useMemo(
    () =>
      filterAndSortCatalogProducts(products, {
        selectedCategoryId,
        searchQuery,
        sortMode,
        categoryMap,
        includeOutOfStock: showOutOfStockProducts,
        prioritizePriceDrops: selectedCategoryId === 'ALL',
        lowStockThreshold,
        minPromoDiscountPercent,
      }),
    [
      categoryMap,
      lowStockThreshold,
      minPromoDiscountPercent,
      products,
      searchQuery,
      selectedCategoryId,
      showOutOfStockProducts,
      sortMode,
    ],
  );

  const hiddenOutOfStockSearchCount = useMemo(() => {
    if (showOutOfStockProducts || !searchQuery.trim() || filteredProducts.length > 0) return 0;
    return filterAndSortCatalogProducts(products, {
      selectedCategoryId: 'OUT_OF_STOCK',
      searchQuery,
      categoryMap,
      includeOutOfStock: true,
    }).length;
  }, [categoryMap, filteredProducts.length, products, searchQuery, showOutOfStockProducts]);

  const storeStatus = getStoreOpenStatusMeta(settings);
  const storePauseNotice = getStorePauseNotice(settings);

  const activeCategoryLabel =
    selectedCategoryId === 'ALL'
      ? 'Semua'
      : selectedCategoryId === 'OUT_OF_STOCK'
        ? 'Stok Habis'
        : (categoryMap.get(selectedCategoryId)?.nama_kategori ?? 'Kategori');

  return (
    <div className="space-y-4">
      {/* Compact Store Status Strip (hemat ruang, langsung fokus katalog) */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-fog px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="shrink-0 overflow-hidden rounded-xl border border-hairline bg-paper-white p-1">
            <img
              src="/images/mascot/mascot-phone.jpg"
              alt="Maskot SpiritGo memegang ponsel pesanan siap ambil"
              width={486}
              height={536}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className={
                forceMobileGrid
                  ? 'h-10 w-auto rounded-lg object-contain'
                  : 'h-11 w-auto rounded-lg object-contain'
              }
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <TwoToneHeading
                accent="Belanja"
                rest={settings.store_name || 'Koperasi Karyawan Spirit'}
                accentTone="green"
                as="h1"
                className={forceMobileGrid ? 'text-base' : 'text-lg sm:text-xl'}
              />
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-paper-white px-2.5 py-0.5 text-xs font-semibold text-graphite">
                <span className={`h-2 w-2 rounded-full ${storeStatus.dotClass}`} />
                <span>{storeStatus.label}</span>
              </span>
            </div>
            <p className="text-xs font-medium text-[#595959]">
              Batas ambil{' '}
              <span className="font-semibold text-graphite tabular-nums">
                {formatPickupDurationLabel(settings.pickup_expiry_minutes)}
              </span>{' '}
              setelah pesan.
            </p>
          </div>
        </div>

        {onGoToCart && cart.length > 0 && (
          <button
            type="button"
            onClick={onGoToCart}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-ember-orange px-4 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange"
          >
            <Store className="h-4 w-4" />
            <span>Lihat Keranjang</span>
          </button>
        )}
      </section>

      {storePauseNotice && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c7] bg-[#ffecef] px-4 py-3 text-xs leading-relaxed text-graphite"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-alert-red" />
          <span className="font-medium text-alert-red">{storePauseNotice}</span>
        </div>
      )}

      {settings.store_announcement?.trim() && (
        <div
          role="status"
          className="spiritgo-marquee-container flex items-center gap-2.5 overflow-hidden rounded-xl border border-[#f5dca8] bg-[#fff6e5] px-4 py-2.5 text-xs font-medium text-[#945300]"
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#ffebcc] px-2 py-0.5 font-semibold text-[#945300]">
            <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Info</span>
          </span>
          <div className="min-w-0 flex-1 overflow-hidden">
            <span
              className={
                marqueeDone ? 'block break-words leading-relaxed' : 'spiritgo-marquee-track'
              }
              onAnimationEnd={() => setMarqueeDone(true)}
            >
              {settings.store_announcement.trim()}
            </span>
          </div>
        </div>
      )}

      {/* Freeze Panes Toolbar: Search + Sort + Mobile Category Sheet Trigger */}
      <div className="sticky top-[60px] z-20 -mx-4 space-y-2 border-b border-hairline bg-paper-white px-4 py-2.5 sm:-mx-5 sm:px-5">
        <section className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari produk koperasi"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari produk atau kode barang"
              className="min-h-[40px] w-full rounded-lg border border-transparent bg-fog pl-10 pr-4 text-sm font-medium text-graphite transition-colors placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
            />
          </div>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal
                className="h-3.5 w-3.5 shrink-0 text-[#595959]"
                aria-hidden="true"
              />
              <div className="flex gap-1.5">
                {(
                  [
                    ['default', 'Standar'],
                    ['price-asc', 'Termurah'],
                  ] as Array<[SortMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSortMode(mode)}
                    className={`min-h-[36px] whitespace-nowrap rounded-lg px-3.5 py-1 text-xs font-semibold transition-colors ${
                      sortMode === mode
                        ? 'bg-graphite text-paper-white'
                        : 'bg-fog text-graphite hover:bg-[#ececec]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <span className="hidden text-xs font-semibold text-[#737373] tabular-nums lg:inline">
              {filteredProducts.length} barang
            </span>
          </div>
        </section>

        {/* Compact Mobile Filter Bar (< lg): 1 baris bersih, klik untuk buka Bottom Sheet */}
        <div className={`flex items-center gap-2 ${forceMobileGrid ? '' : 'lg:hidden'}`}>
          <button
            type="button"
            onClick={() => {
              setCategorySearch('');
              setShowMobileCategories(true);
            }}
            aria-expanded={showMobileCategories}
            aria-haspopup="dialog"
            className={`inline-flex min-h-[36px] flex-1 items-center justify-between gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCategoryId !== 'ALL' && selectedCategoryId !== 'OUT_OF_STOCK'
                ? 'border-ember-orange bg-[#fff1eb] text-ember-orange'
                : 'border-hairline bg-fog text-graphite'
            }`}
          >
            <span className="truncate">
              Kategori: <span className="font-semibold">{activeCategoryLabel}</span>
            </span>
            <span className="shrink-0 text-xs text-[#595959]">▾</span>
          </button>

          {showOutOfStockProducts && (
            <button
              type="button"
              aria-label="Filter stok habis mobile"
              onClick={() =>
                selectCategory(selectedCategoryId === 'OUT_OF_STOCK' ? 'ALL' : 'OUT_OF_STOCK')
              }
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategoryId === 'OUT_OF_STOCK'
                  ? 'border-alert-red bg-[#ffecef] text-alert-red'
                  : 'border-hairline bg-fog text-alert-red'
              }`}
            >
              <CategoryIcon name="PackageX" className="h-3.5 w-3.5 shrink-0" />
              <span>Stok Habis</span>
              <span aria-hidden="true" className="tabular-nums">
                ({categorySummary.outOfStockCount})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop Opsi 1: Split Sticky Left Sidebar + Grid Produk */}
      <div
        className={
          forceMobileGrid
            ? 'space-y-4'
            : 'space-y-4 lg:grid lg:grid-cols-[248px_1fr] lg:items-start lg:gap-6 lg:space-y-0'
        }
      >
        <section
          aria-label="Filter kategori produk"
          className={forceMobileGrid ? 'hidden' : 'hidden lg:sticky lg:top-[132px] lg:block'}
        >
          <div className="rounded-xl border border-hairline bg-paper-white p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#737373]">Kategori</span>
              <span className="text-xs font-semibold text-[#737373] tabular-nums">
                {orderedCategories.length} grup
              </span>
            </div>

            <div className="max-h-[calc(100vh-210px)] space-y-1 overflow-y-auto pr-1 no-scrollbar">
              <button
                type="button"
                aria-label="Semua"
                onClick={() => selectCategory('ALL')}
                className={`group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                  selectedCategoryId === 'ALL'
                    ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                    : 'font-semibold text-graphite hover:bg-fog'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <CategoryIcon
                    name="Layers"
                    className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    style={{ color: ALL_PRODUCTS_ICON_COLOR }}
                  />
                  <span>Semua Barang</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    selectedCategoryId === 'ALL'
                      ? 'bg-ember-orange text-paper-white'
                      : 'bg-fog text-[#595959]'
                  }`}
                >
                  {categorySummary.totalActive}
                </span>
              </button>

              {showOutOfStockProducts && (
                <button
                  type="button"
                  aria-label="Habis"
                  onClick={() => selectCategory('OUT_OF_STOCK')}
                  className={`group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    selectedCategoryId === 'OUT_OF_STOCK'
                      ? 'bg-[#ffecef] font-semibold text-alert-red'
                      : 'font-semibold text-alert-red hover:bg-[#ffecef]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <CategoryIcon
                      name="PackageX"
                      className="h-4 w-4 shrink-0 text-alert-red transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    />
                    <span>Stok Habis</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                      selectedCategoryId === 'OUT_OF_STOCK'
                        ? 'bg-alert-red text-paper-white'
                        : 'bg-[#ffecef] text-alert-red'
                    }`}
                  >
                    {categorySummary.outOfStockCount}
                  </span>
                </button>
              )}

              <div className="my-1.5 border-t border-hairline" />

              {orderedCategories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                const count = categorySummary.countByCategoryId[cat.id] ?? 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-label={cat.nama_kategori}
                    onClick={() => selectCategory(cat.id)}
                    className={`group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                        : count === 0
                          ? 'font-medium text-[#737373] hover:bg-fog'
                          : 'font-semibold text-graphite hover:bg-fog'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <CategoryIcon
                        name={cat.icon_name}
                        className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                        style={{ color: resolveCategoryIconColor(cat.accent_color) }}
                      />
                      <span className="leading-snug">{cat.nama_kategori}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        active ? 'bg-ember-orange text-paper-white' : 'bg-fog text-[#595959]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Product Grid */}
        <section aria-label="Daftar produk koperasi">
          <div className="mb-4 flex items-center justify-between">
            <TwoToneHeading
              accent={
                selectedCategoryId === 'ALL'
                  ? 'Katalog'
                  : selectedCategoryId === 'OUT_OF_STOCK'
                    ? 'Stok Habis'
                    : (categoryMap.get(selectedCategoryId)?.nama_kategori ?? 'Produk')
              }
              rest="Pilihan Koperasi"
              accentTone="orange"
              as="h2"
              className={forceMobileGrid ? 'text-[18px]' : 'text-[22px]'}
            />
            <span className="text-xs font-semibold text-[#737373] tabular-nums">
              {filteredProducts.length} barang
            </span>
          </div>

          {loadingData && products.length === 0 ? (
            <div
              className={`grid gap-3.5 ${
                forceMobileGrid ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              }`}
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 rounded-xl bg-fog" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl bg-fog px-6 py-12 text-center">
              <p className="text-base font-semibold text-graphite">Barang tidak ditemukan</p>
              <p className="mt-1 text-sm text-[#595959]">
                {hiddenOutOfStockSearchCount > 0
                  ? `Ada ${hiddenOutOfStockSearchCount} barang cocok dengan stok 0 yang sedang disembunyikan (atur di Profil).`
                  : 'Coba kata kunci lain atau pilih kategori \u201cSemua\u201d.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {hiddenOutOfStockSearchCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOutOfStockProducts(true)}
                    className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-5 py-2 text-sm font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                  >
                    Tampilkan Barang Stok 0
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategoryId('ALL');
                    setSortMode('default');
                  }}
                  className="min-h-[44px] rounded-lg bg-graphite px-5 py-2 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal"
                >
                  Reset Filter
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`grid gap-3.5 ${
                forceMobileGrid ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              }`}
            >
              {filteredProducts.map((prod) => {
                const cat = categoryMap.get(prod.category_id);
                const stockMeta = getStockStatusMeta(prod.stok_tersedia, {
                  lowStockThreshold,
                  displayMode: stockDisplayMode,
                });
                const priceDropMeta = getProductPriceDropMeta(prod, minPromoDiscountPercent);
                const qtyInCart = cartQtyMap.get(prod.kode_barang) ?? 0;

                return (
                  <article
                    key={prod.kode_barang}
                    className="flex flex-col justify-between rounded-xl border border-hairline bg-paper-white p-3 transition-colors hover:border-border-strong"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => setDetailProduct(prod)}
                        className="group block w-full text-left"
                      >
                        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-fog">
                          <img
                            src={getProductImageUrl(prod, cat?.accent_color)}
                            alt={prod.nama_barang}
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-cover transition-[transform,opacity] duration-200 ${
                              prod.stok_tersedia <= 0
                                ? 'grayscale opacity-75'
                                : 'group-hover:scale-[1.03]'
                            }`}
                          />
                          {prod.stok_tersedia <= 0 ? (
                            <span className="absolute left-2 top-2 z-10 rounded-lg bg-alert-red px-2.5 py-0.5 text-xs font-semibold text-paper-white">
                              Habis
                            </span>
                          ) : (
                            priceDropMeta.hasPriceDrop && (
                              <span className="absolute left-2 top-2 z-10 rounded-lg bg-ember-orange px-2.5 py-0.5 text-xs font-semibold text-paper-white tabular-nums">
                                {priceDropMeta.badgeLabel}
                              </span>
                            )
                          )}
                        </div>

                        <div className="mt-3 space-y-1">
                          <span
                            className="inline-block rounded-lg bg-fog px-2.5 py-0.5 text-xs font-semibold"
                            style={{ color: cat?.accent_color ?? '#2f2f2f' }}
                          >
                            {cat?.nama_kategori ?? 'Umum'}
                          </span>
                          <h3 className="line-clamp-2 min-h-[36px] text-sm font-semibold leading-snug text-graphite transition-colors group-hover:text-ember-orange">
                            {prod.nama_barang}
                          </h3>
                        </div>
                      </button>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        {priceDropMeta.hasPriceDrop && priceDropMeta.previousPrice !== null && (
                          <div className="text-xs font-medium text-[#737373] line-through tabular-nums">
                            {formatRupiah(priceDropMeta.previousPrice)}
                          </div>
                        )}
                        <div className="text-[15px] font-semibold text-graphite tabular-nums">
                          {formatRupiah(prod.harga_satuan)}
                        </div>
                        <div
                          className={`text-xs font-semibold tabular-nums ${stockMeta.colorClass}`}
                        >
                          {stockMeta.label}
                        </div>
                      </div>

                      {qtyInCart > 0 ? (
                        <div className="flex items-center gap-1 rounded-full bg-fog p-1 spirit-pop">
                          <button
                            type="button"
                            aria-label={`Kurangi ${prod.nama_barang}`}
                            onClick={() => updateCartQty(prod.kode_barang, qtyInCart - 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-paper-white text-graphite transition-[transform,colors] duration-100 hover:bg-[#ececec] active:scale-[0.94]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[20px] text-center text-xs font-semibold text-graphite tabular-nums">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tambah ${prod.nama_barang}`}
                            disabled={qtyInCart >= prod.stok_tersedia}
                            onClick={(e) =>
                              handleIncrementWithMotion(
                                prod.kode_barang,
                                qtyInCart + 1,
                                e.currentTarget,
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-paper-white transition-[transform,colors] duration-100 enabled:active:scale-[0.94] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Masukkan ${prod.nama_barang} ke keranjang`}
                          disabled={!stockMeta.available || !settings.is_preorder_open}
                          onClick={(e) => handleAddWithMotion(prod.kode_barang, 1, e.currentTarget)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-graphite text-paper-white transition-[transform,colors] duration-100 hover:bg-ember-orange enabled:active:scale-[0.94] disabled:opacity-35"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <MiniCartBar
            summary={miniCartSummary}
            bumpTick={miniCartBumpTick}
            variant="web"
            onOpenCart={() => onGoToCart?.()}
          />
        </section>
      </div>

      {/* Mobile Category Bottom Sheet (< lg) */}
      {showMobileCategories && (
        <div
          className={`fixed inset-0 z-50 flex flex-col justify-end bg-charcoal/40 spirit-fade-in ${
            forceMobileGrid ? '' : 'lg:hidden'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Pilih kategori produk"
          onClick={() => setShowMobileCategories(false)}
        >
          <div
            className="flex max-h-[82vh] flex-col rounded-t-2xl border-t border-hairline bg-paper-white p-4 spirit-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-hairline" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between gap-2">
              <TwoToneHeading
                accent="Pilih"
                rest="Kategori"
                accentTone="orange"
                as="h3"
                className="text-base"
              />
              <button
                type="button"
                aria-label="Tutup pilihan kategori"
                onClick={() => setShowMobileCategories(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-fog text-graphite transition-colors hover:bg-[#ececec]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative mb-3">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari kategori produk"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Cari kategori"
                className="min-h-[44px] w-full rounded-lg bg-fog pl-10 pr-4 text-sm font-medium text-graphite placeholder:text-[#737373]"
              />
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto no-scrollbar">
              <button
                type="button"
                onClick={() => selectCategory('ALL')}
                className={`group flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  selectedCategoryId === 'ALL'
                    ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                    : 'font-semibold text-graphite hover:bg-fog'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <CategoryIcon
                    name="Layers"
                    className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    style={{ color: ALL_PRODUCTS_ICON_COLOR }}
                  />
                  <span>Semua Barang</span>
                </span>
                <span className="text-xs font-semibold text-[#737373] tabular-nums">
                  {categorySummary.totalActive}
                </span>
              </button>

              {showOutOfStockProducts && (
                <button
                  type="button"
                  onClick={() => selectCategory('OUT_OF_STOCK')}
                  className={`group flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    selectedCategoryId === 'OUT_OF_STOCK'
                      ? 'bg-[#ffecef] font-semibold text-alert-red'
                      : 'font-semibold text-alert-red hover:bg-[#ffecef]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <CategoryIcon
                      name="PackageX"
                      className="h-4 w-4 shrink-0 text-alert-red transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    />
                    <span>Stok Habis</span>
                  </span>
                  <span className="text-xs font-semibold text-alert-red tabular-nums">
                    {categorySummary.outOfStockCount}
                  </span>
                </button>
              )}

              {filteredMobileCategories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                const count = categorySummary.countByCategoryId[cat.id] ?? 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => selectCategory(cat.id)}
                    className={`group flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                      active
                        ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                        : 'font-semibold text-graphite hover:bg-fog'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <CategoryIcon
                        name={cat.icon_name}
                        className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                        style={{ color: resolveCategoryIconColor(cat.accent_color) }}
                      />
                      <span className="leading-snug">{cat.nama_kategori}</span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[#737373] tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          category={categoryMap.get(detailProduct.category_id)}
          storeName={settings.store_name}
          lowStockThreshold={lowStockThreshold}
          stockDisplayMode={stockDisplayMode}
          minPromoDiscountPercent={minPromoDiscountPercent}
          onClose={() => setDetailProduct(null)}
          onAddToCart={(code, qty, triggerEl) => handleAddWithMotion(code, qty, triggerEl)}
        />
      )}
    </div>
  );
}
