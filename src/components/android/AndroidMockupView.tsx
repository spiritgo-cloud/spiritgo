import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bell,
  CheckCircle2,
  ClipboardList,
  Home,
  LayoutGrid,
  Lock,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Product } from '../../types/spiritgo';
import {
  ALL_PRODUCTS_ICON_COLOR,
  MEMBER_NAV_ICON_COLORS,
  resolveCategoryIconColor,
} from '../../utils/officialCategories';
import {
  filterAndSortCatalogProducts,
  findCartStockIssues,
  formatCartStockIssueSummary,
  formatCountdown,
  formatPickupDurationLabel,
  formatRupiah,
  getOrderStatusMeta,
  getProductDetailDescription,
  getProductPriceDropMeta,
  getStockStatusMeta,
  getStoreOpenStatusMeta,
  getStorePauseNotice,
  summarizeCatalogCategories,
  validateCheckoutEligibility,
  validateCheckoutWindow,
} from '../../utils/formatters';
import { createProductIllustration, getProductImageUrl } from '../../utils/productArt';
import { createOfficialCategories } from '../../utils/officialCategories';
import { evaluateMiniCartCheckoutState, triggerFlyToCart } from '../../utils/cartMotion';
import { BrandMark, CategoryIcon, TwoToneHeading } from '../common/BrandMark';
import { OrderItemsSummary } from '../common/OrderItemsSummary';
import { MiniCartBar } from '../member/MiniCartBar';
import { AndroidDeviceFrame } from './AndroidDeviceFrame';
import { AndroidShowcaseGallery } from './AndroidShowcaseGallery';

type AndroidScreen = 'login' | 'home' | 'detail' | 'cart' | 'orders' | 'profile';
type MockupPresentationMode = 'interactive' | 'showcase';

export function AndroidMockupView({ onBackToWebapp }: { onBackToWebapp: () => void }) {
  const {
    user,
    backendMode,
    categories,
    products,
    orders,
    cart,
    cartCount,
    cartTotal,
    settings,
    login,
    logout,
    addToCart,
    updateCartQty,
    checkout,
    changeOrderStatus,
    notify,
    showOutOfStockProducts,
    setShowOutOfStockProducts,
  } = useSpiritGo();

  const [mode, setMode] = useState<MockupPresentationMode>('interactive');
  const [screen, setScreen] = useState<AndroidScreen>(user ? 'home' : 'login');
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [showAllCatsHp, setShowAllCatsHp] = useState(false);
  const [catSearchHp, setCatSearchHp] = useState('');
  const [hpSortMode, setHpSortMode] = useState<'default' | 'price-asc'>('default');
  const [search, setSearch] = useState('');
  const [detailProd, setDetailProd] = useState<Product | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [nikInput, setNikInput] = useState('10293');
  const [pinInput, setPinInput] = useState('123456');
  const [hpWindowNotice, setHpWindowNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [androidBumpTick, setAndroidBumpTick] = useState(0);
  const phoneScopeRef = useRef<HTMLDivElement>(null);

  // Fallback showcase items when user hasn't logged in yet (live mode)
  const previewProducts: Product[] = useMemo(() => {
    if (user || products.length > 0) return products;
    return [
      {
        kode_barang: 'SMB-001',
        category_id: 'c1',
        nama_barang: 'Minyak Goreng Bimoli 2L',
        deskripsi: 'Minyak goreng sawit kemasan 2L',
        harga_satuan: 35000,
        stok_tersedia: 18,
        image_url: createProductIllustration('SMB-001', 'Minyak Goreng', '#ff5406'),
        is_active: true,
        updated_at: '',
      },
      {
        kode_barang: 'SMB-002',
        category_id: 'c1',
        nama_barang: 'Beras Ramos Premium 5kg',
        deskripsi: 'Beras pulen pilihan koperasi',
        harga_satuan: 74000,
        stok_tersedia: 12,
        image_url: createProductIllustration('SMB-002', 'Beras Ramos', '#ff5406'),
        is_active: true,
        updated_at: '',
      },
      {
        kode_barang: 'SBK-001',
        category_id: 'c2',
        nama_barang: 'Sabun Lifebuoy Cair 450ml',
        deskripsi: 'Refill sabun mandi cair',
        harga_satuan: 22000,
        stok_tersedia: 15,
        image_url: createProductIllustration('SBK-001', 'Sabun Lifebuoy', '#00a9dd'),
        is_active: true,
        updated_at: '',
      },
      {
        kode_barang: 'MNM-001',
        category_id: 'c4',
        nama_barang: 'Kopi Kapal Api Special 165g',
        deskripsi: 'Kopi bubuk hitam murni',
        harga_satuan: 16000,
        stok_tersedia: 25,
        image_url: createProductIllustration('MNM-001', 'Kopi Kapal Api', '#00b33f'),
        is_active: true,
        updated_at: '',
      },
    ];
  }, [products]);

  const previewCategories = useMemo(() => {
    const base = categories.length > 0 ? categories : createOfficialCategories();
    return [...base].sort((a, b) => a.urutan - b.urutan);
  }, [categories]);

  const hpCategorySummary = useMemo(
    () =>
      summarizeCatalogCategories(previewProducts, {
        includeOutOfStock: showOutOfStockProducts,
      }),
    [previewProducts, showOutOfStockProducts],
  );

  useEffect(() => {
    if (!showOutOfStockProducts && selectedCat === 'OUT_OF_STOCK') {
      setSelectedCat('ALL');
    }
  }, [selectedCat, showOutOfStockProducts]);

  const filteredHpCategories = useMemo(() => {
    const q = catSearchHp.trim().toLowerCase();
    if (!q) return previewCategories;
    return previewCategories.filter((c) => c.nama_kategori.toLowerCase().includes(q));
  }, [catSearchHp, previewCategories]);

  useEffect(() => {
    if (!showAllCatsHp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAllCatsHp(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAllCatsHp]);

  const catMap = useMemo(
    () => new Map(previewCategories.map((c) => [c.id, c])),
    [previewCategories],
  );
  const prodMap = useMemo(
    () => new Map(previewProducts.map((p) => [p.kode_barang, p])),
    [previewProducts],
  );

  const visibleProducts = useMemo(
    () =>
      filterAndSortCatalogProducts(previewProducts, {
        selectedCategoryId: selectedCat,
        searchQuery: search,
        sortMode: hpSortMode,
        categoryMap: catMap,
        includeOutOfStock: showOutOfStockProducts,
        prioritizePriceDrops: selectedCat === 'ALL',
        lowStockThreshold: settings.low_stock_threshold,
        minPromoDiscountPercent: settings.min_promo_discount_percent,
      }),
    [
      catMap,
      hpSortMode,
      previewProducts,
      search,
      selectedCat,
      settings.low_stock_threshold,
      settings.min_promo_discount_percent,
      showOutOfStockProducts,
    ],
  );

  const myOrders = useMemo(
    () => (user ? orders.filter((o) => o.user_id === user.id) : []),
    [orders, user],
  );
  const myActiveOrdersCount = useMemo(
    () => myOrders.filter((o) => o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL').length,
    [myOrders],
  );

  const storeStatus = getStoreOpenStatusMeta(settings);
  const hpCheckoutWindow = validateCheckoutWindow(settings);
  const hpStorePauseNotice = getStorePauseNotice(settings);
  const hpCartStockIssues = useMemo(() => findCartStockIssues(cart, prodMap), [cart, prodMap]);
  const hpMiniCartSummary = evaluateMiniCartCheckoutState({
    cart,
    productsByCode: prodMap,
    settings,
    activeMemberOrdersCount: myActiveOrdersCount,
    cartCount,
    cartTotal,
  });
  const hpCartStockNotice = formatCartStockIssueSummary(hpCartStockIssues);
  const hpCheckoutEligibility = validateCheckoutEligibility(
    settings,
    myActiveOrdersCount,
    cartTotal,
  );

  async function handlePhoneLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await login(nikInput, pinInput);
      setScreen('home');
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePhoneCheckout() {
    if (!user) {
      setScreen('login');
      notify('info', 'Masuk dengan Nomor Anggota terlebih dahulu untuk checkout.');
      return;
    }
    const check = validateCheckoutWindow(settings, Date.now());
    if (!check.allowed) {
      const msg = check.message || 'Layanan pre-order sedang ditutup.';
      setHpWindowNotice(msg);
      notify('error', msg);
      return;
    }
    const eligibility = validateCheckoutEligibility(settings, myActiveOrdersCount, cartTotal);
    if (!eligibility.allowed) {
      const msg = eligibility.message || 'Pesanan belum memenuhi syarat checkout.';
      setHpWindowNotice(msg);
      notify('error', msg);
      return;
    }
    setHpWindowNotice(null);
    setBusy(true);
    try {
      await checkout(notes);
      setNotes('');
      setScreen('orders');
    } catch (err) {
      const errMsg = (err as Error).message;
      setHpWindowNotice(errMsg);
      notify('error', errMsg);
    } finally {
      setBusy(false);
    }
  }

  function renderAndroidBottomBar() {
    const tabs: Array<{
      id: AndroidScreen;
      label: string;
      icon: React.ComponentType<{
        className?: string;
        style?: React.CSSProperties;
        'data-cart-target'?: string;
      }>;
      iconColor: string;
      badge?: number;
    }> = [
      { id: 'home', label: 'Beranda', icon: Home, iconColor: MEMBER_NAV_ICON_COLORS.home },
      {
        id: 'cart',
        label: 'Keranjang',
        icon: ShoppingCart,
        iconColor: MEMBER_NAV_ICON_COLORS.cart,
        badge: cartCount,
      },
      {
        id: 'orders',
        label: 'Pesanan',
        icon: ClipboardList,
        iconColor: MEMBER_NAV_ICON_COLORS.orders,
        badge: myOrders.filter((o) => o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL').length,
      },
      { id: 'profile', label: 'Profil', icon: User, iconColor: MEMBER_NAV_ICON_COLORS.profile },
    ];

    return (
      <div className="sticky bottom-0 z-20 grid grid-cols-4 border-t border-hairline bg-paper-white px-2 py-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = screen === t.id || (screen === 'detail' && t.id === 'home');
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setScreen(t.id)}
              className={`group flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
                active ? 'text-ember-orange' : 'text-[#737373]'
              }`}
            >
              <div className="relative">
                <Icon
                  data-cart-target={t.id === 'cart' ? 'android' : undefined}
                  className="h-4 w-4 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                  style={{ color: t.iconColor }}
                />
                {Boolean(t.badge && t.badge > 0) && (
                  <span
                    key={t.badge}
                    className="absolute -right-2 -top-1 flex h-3.5 min-w-[16px] items-center justify-center rounded-full bg-ember-orange px-1 text-[9px] font-semibold text-paper-white tabular-nums spirit-pop"
                  >
                    {t.badge}
                  </span>
                )}
              </div>
              <span>{t.label}</span>
              {active && <span className="h-1 w-1 rounded-full bg-ember-orange spirit-pop" />}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper-white text-graphite">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-paper-white">
        <div className="mx-auto flex max-w-spirit flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToWebapp}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-fog px-4 py-2 text-xs font-semibold text-graphite hover:bg-[#ececec]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Webapp</span>
            </button>
            <BrandMark compact subtitle="Android Mockup Simulator" />
          </div>

          <div className="inline-flex rounded-xl bg-fog p-1">
            <button
              type="button"
              onClick={() => setMode('interactive')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold ${
                mode === 'interactive' ? 'bg-graphite text-paper-white' : 'text-[#595959]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Simulator Interaktif</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('showcase')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold ${
                mode === 'showcase' ? 'bg-graphite text-paper-white' : 'text-[#595959]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Galeri 5 Layar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-spirit px-4 py-8 sm:px-5">
        {mode === 'interactive' ? (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            {/* Left: Interactive Android Device */}
            <div ref={phoneScopeRef} className="lg:col-span-5">
              <AndroidDeviceFrame>
                <div className="flex min-h-full flex-col justify-between">
                  {/* SCREEN: LOGIN */}
                  {screen === 'login' && (
                    <div className="space-y-5 p-5">
                      <div className="pt-2">
                        <BrandMark compact subtitle="Versi Android (Mockup)" />
                      </div>
                      <TwoToneHeading
                        accent="Belanja"
                        rest="Tanpa Antre di Koperasi"
                        accentTone="green"
                        as="h2"
                        className="text-2xl"
                      />
                      <form onSubmit={handlePhoneLogin} className="space-y-3.5">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-graphite">
                            Nomor Anggota Koperasi
                          </label>
                          <input
                            type="text"
                            value={nikInput}
                            onChange={(e) => setNikInput(e.target.value)}
                            className="min-h-[44px] w-full rounded-xl bg-fog px-4 text-sm text-graphite"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-graphite">
                            PIN / Password
                          </label>
                          <input
                            type="password"
                            value={pinInput}
                            onChange={(e) => setPinInput(e.target.value)}
                            className="min-h-[44px] w-full rounded-xl bg-fog px-4 text-sm text-graphite"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-graphite text-sm font-semibold text-paper-white"
                        >
                          <Lock className="h-4 w-4" />
                          <span>{busy ? 'Masuk...' : 'Masuk ke Aplikasi'}</span>
                        </button>
                      </form>

                      {backendMode === 'simulation' && (
                        <button
                          type="button"
                          onClick={() => {
                            setNikInput('10293');
                            setPinInput('123456');
                            void login('10293', '123456').then(() => setScreen('home'));
                          }}
                          className="min-h-[44px] w-full rounded-xl bg-[#fff1eb] px-4 py-2 text-xs font-semibold text-ember-orange"
                        >
                          1-Tap Simulasi Masuk: Budi (No. Anggota 10293)
                        </button>
                      )}
                    </div>
                  )}

                  {/* SCREEN: HOME CATALOG (HP Opsi 1: Compact Frozen Top Bar + Scrollable Grid + Bottom Sheet) */}
                  {screen === 'home' && (
                    <div className="relative flex h-[650px] flex-col overflow-hidden">
                      {/* Frozen Top Pane (~105px tall): Header + Search/Sort + 1-Line Category Strip */}
                      <div className="shrink-0 space-y-1.5 border-b border-hairline bg-paper-white px-3.5 pb-2 pt-2">
                        <div className="flex items-center justify-between gap-2">
                          <BrandMark compact />
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-fog px-2.5 py-1 text-xs font-semibold tabular-nums ${storeStatus.textClass}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${storeStatus.dotClass}`}
                              />
                              <span>{storeStatus.compactLabel}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setScreen('orders')}
                              aria-label="Notifikasi pesanan"
                              className="relative flex h-8 w-8 items-center justify-center rounded-full bg-fog text-graphite"
                            >
                              <Bell className="h-3.5 w-3.5" />
                              {myOrders.some(
                                (o) => o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL',
                              ) && (
                                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-ember-orange" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
                            <input
                              type="search"
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                              placeholder="Cari kebutuhan koperasi"
                              className="min-h-[36px] w-full rounded-xl bg-fog pl-8 pr-3 text-xs font-medium text-graphite placeholder:text-[#737373]"
                            />
                          </div>
                          <button
                            type="button"
                            aria-label="Urutkan harga termurah"
                            onClick={() =>
                              setHpSortMode((prev) =>
                                prev === 'default' ? 'price-asc' : 'default',
                              )
                            }
                            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              hpSortMode === 'price-asc'
                                ? 'border-graphite bg-graphite text-paper-white'
                                : 'border-hairline bg-fog text-graphite'
                            }`}
                          >
                            <ArrowUpDown className="h-3 w-3 shrink-0" />
                            <span>{hpSortMode === 'price-asc' ? 'Termurah' : 'Standar'}</span>
                          </button>
                        </div>

                        {/* 1-Line Quick Strip + Bottom Sheet Trigger */}
                        <div
                          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
                          aria-label="Filter kategori produk HP"
                        >
                          <button
                            type="button"
                            aria-label="Semua"
                            onClick={() => {
                              setSelectedCat('ALL');
                              setShowAllCatsHp(false);
                            }}
                            className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              selectedCat === 'ALL'
                                ? 'border-ember-orange bg-ember-orange text-paper-white'
                                : 'border-hairline bg-fog text-graphite'
                            }`}
                          >
                            <CategoryIcon
                              name="Layers"
                              className="h-3 w-3 shrink-0"
                              style={
                                selectedCat === 'ALL'
                                  ? undefined
                                  : { color: ALL_PRODUCTS_ICON_COLOR }
                              }
                            />
                            <span>Semua</span>
                          </button>
                          {showOutOfStockProducts && (
                            <button
                              type="button"
                              aria-label="Habis"
                              onClick={() => {
                                setSelectedCat('OUT_OF_STOCK');
                                setShowAllCatsHp(false);
                              }}
                              className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                selectedCat === 'OUT_OF_STOCK'
                                  ? 'border-alert-red bg-[#ffecef] text-alert-red'
                                  : 'border-hairline bg-fog text-alert-red'
                              }`}
                            >
                              <CategoryIcon name="PackageX" className="h-3 w-3 shrink-0" />
                              <span>Habis</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setCatSearchHp('');
                              setShowAllCatsHp(true);
                            }}
                            aria-expanded={showAllCatsHp}
                            aria-haspopup="dialog"
                            className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              selectedCat !== 'ALL' && selectedCat !== 'OUT_OF_STOCK'
                                ? 'border-ember-orange bg-[#fff1eb] text-ember-orange'
                                : 'border-hairline bg-fog text-graphite'
                            }`}
                          >
                            <span className="max-w-[140px] truncate">
                              {selectedCat !== 'ALL' && selectedCat !== 'OUT_OF_STOCK'
                                ? (catMap.get(selectedCat)?.nama_kategori ?? 'Kategori')
                                : `Kategori (${previewCategories.length})`}
                            </span>
                            <span aria-hidden="true">▾</span>
                          </button>
                        </div>
                      </div>

                      {/* Middle Scrollable Product Grid (Freeze Panes) */}
                      <div className="flex-1 overflow-y-auto p-3.5 pt-3 no-scrollbar">
                        {hpStorePauseNotice && (
                          <div
                            role="alert"
                            className="mb-3 rounded-[14px] border border-[#f5c2c7] bg-[#ffecef] px-3 py-2 text-xs font-semibold leading-relaxed text-alert-red"
                          >
                            {hpStorePauseNotice}
                          </div>
                        )}
                        {visibleProducts.length === 0 ? (
                          <div className="rounded-2xl bg-fog p-6 text-center text-xs text-[#595959]">
                            Tidak ada barang di kategori ini.
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2.5">
                            {visibleProducts.map((p) => {
                              const stockMeta = getStockStatusMeta(p.stok_tersedia, {
                                lowStockThreshold: settings.low_stock_threshold,
                                displayMode: settings.stock_display_mode,
                              });
                              const priceDropMeta = getProductPriceDropMeta(
                                p,
                                settings.min_promo_discount_percent,
                              );
                              return (
                                <div
                                  key={p.kode_barang}
                                  className="flex flex-col justify-between rounded-[22px] border border-hairline bg-paper-white p-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDetailProd(p);
                                      setDetailQty(1);
                                      setScreen('detail');
                                    }}
                                    className="text-left"
                                  >
                                    <div className="relative">
                                      <img
                                        src={getProductImageUrl(
                                          p,
                                          catMap.get(p.category_id)?.accent_color,
                                        )}
                                        alt={p.nama_barang}
                                        loading="lazy"
                                        decoding="async"
                                        className="aspect-square w-full rounded-[16px] bg-fog object-cover"
                                      />
                                      {priceDropMeta.hasPriceDrop && (
                                        <span className="absolute left-1.5 top-1.5 rounded-lg bg-ember-orange px-2 py-0.5 text-xs font-semibold text-paper-white tabular-nums">
                                          {priceDropMeta.badgeLabel}
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-2 line-clamp-2 min-h-[32px] text-xs font-semibold leading-tight text-graphite">
                                      {p.nama_barang}
                                    </p>
                                  </button>
                                  <div className="mt-2 flex items-center justify-between gap-1">
                                    <div className="min-w-0">
                                      {priceDropMeta.hasPriceDrop &&
                                        priceDropMeta.previousPrice !== null && (
                                          <div className="text-xs font-semibold text-[#737373] line-through tabular-nums">
                                            {formatRupiah(priceDropMeta.previousPrice)}
                                          </div>
                                        )}
                                      <div className="text-xs font-semibold text-graphite tabular-nums">
                                        {formatRupiah(p.harga_satuan)}
                                      </div>
                                      <div
                                        className={`text-xs font-semibold ${stockMeta.colorClass}`}
                                      >
                                        {stockMeta.label}
                                      </div>
                                    </div>
                                    {(() => {
                                      const qtyInHpCart =
                                        cart.find((item) => item.kode_barang === p.kode_barang)
                                          ?.qty ?? 0;
                                      return qtyInHpCart > 0 ? (
                                        <div className="flex items-center gap-0.5 rounded-full bg-fog p-0.5 spirit-pop">
                                          <button
                                            type="button"
                                            aria-label={`Kurangi ${p.nama_barang}`}
                                            onClick={() =>
                                              updateCartQty(p.kode_barang, qtyInHpCart - 1)
                                            }
                                            className="flex h-6 w-6 items-center justify-center rounded-full bg-paper-white text-graphite active:scale-90 transition-transform"
                                          >
                                            <Minus className="h-3 w-3" />
                                          </button>
                                          <span className="min-w-[16px] text-center text-xs font-semibold text-graphite tabular-nums">
                                            {qtyInHpCart}
                                          </span>
                                          <button
                                            type="button"
                                            aria-label={`Tambah ${p.nama_barang}`}
                                            disabled={qtyInHpCart >= p.stok_tersedia}
                                            onClick={(e) => {
                                              updateCartQty(p.kode_barang, qtyInHpCart + 1);
                                              triggerFlyToCart(e.currentTarget, {
                                                scopeRoot: phoneScopeRef.current,
                                                onArrive: () => setAndroidBumpTick((t) => t + 1),
                                              });
                                            }}
                                            className="flex h-6 w-6 items-center justify-center rounded-full bg-graphite text-paper-white active:scale-90 transition-transform disabled:opacity-35"
                                          >
                                            <Plus className="h-3 w-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={!stockMeta.available || !storeStatus.isOpen}
                                          onClick={(e) => {
                                            if (!user) {
                                              setScreen('login');
                                              notify(
                                                'info',
                                                'Login dulu di HP untuk mulai belanja.',
                                              );
                                              return;
                                            }
                                            addToCart(p.kode_barang, 1);
                                            triggerFlyToCart(e.currentTarget, {
                                              scopeRoot: phoneScopeRef.current,
                                              onArrive: () => setAndroidBumpTick((t) => t + 1),
                                            });
                                          }}
                                          aria-label={`Tambah ${p.nama_barang}`}
                                          className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-paper-white transition-transform active:scale-90 disabled:opacity-30"
                                        >
                                          <Plus className="h-4 w-4" />
                                        </button>
                                      );
                                    })()}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <MiniCartBar
                        summary={hpMiniCartSummary}
                        bumpTick={androidBumpTick}
                        variant="android"
                        onOpenCart={() => setScreen('cart')}
                      />

                      <div className="shrink-0">{renderAndroidBottomBar()}</div>

                      {/* HP Opsi 1: Category Bottom Sheet Overlay (Zero Layout Shift) */}
                      {showAllCatsHp && (
                        <div
                          className="absolute inset-0 z-30 flex flex-col justify-end bg-charcoal/40 spirit-fade-in"
                          role="dialog"
                          aria-modal="true"
                          aria-label="Pilih kategori HP"
                          onClick={() => setShowAllCatsHp(false)}
                        >
                          <div
                            className="flex max-h-[82%] flex-col rounded-t-spirit border-t border-hairline bg-paper-white p-3.5 spirit-sheet-up"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-hairline"
                              aria-hidden="true"
                            />
                            <div className="mb-2.5 flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-graphite">
                                Pilih Kategori
                              </span>
                              <button
                                type="button"
                                aria-label="Tutup kategori HP"
                                onClick={() => setShowAllCatsHp(false)}
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-fog text-graphite"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>

                            <div className="relative mb-2">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
                              <input
                                type="search"
                                aria-label="Cari kategori HP"
                                value={catSearchHp}
                                onChange={(e) => setCatSearchHp(e.target.value)}
                                placeholder="Cari kategori"
                                className="min-h-[40px] w-full rounded-xl bg-fog pl-8 pr-3 text-xs font-medium text-graphite placeholder:text-[#737373]"
                              />
                            </div>

                            <div className="flex-1 space-y-1 overflow-y-auto no-scrollbar">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCat('ALL');
                                  setShowAllCatsHp(false);
                                }}
                                className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[14px] px-2.5 py-2 text-left text-xs ${
                                  selectedCat === 'ALL'
                                    ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                                    : 'font-semibold text-graphite hover:bg-fog'
                                }`}
                              >
                                <span className="flex items-center gap-2">
                                  <CategoryIcon
                                    name="Layers"
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: ALL_PRODUCTS_ICON_COLOR }}
                                  />
                                  <span>Semua Kategori</span>
                                </span>
                                <span className="text-xs font-semibold text-[#737373] tabular-nums">
                                  {hpCategorySummary.totalActive}
                                </span>
                              </button>

                              {showOutOfStockProducts && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCat('OUT_OF_STOCK');
                                    setShowAllCatsHp(false);
                                  }}
                                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[14px] px-2.5 py-2 text-left text-xs ${
                                    selectedCat === 'OUT_OF_STOCK'
                                      ? 'bg-[#ffecef] font-semibold text-alert-red'
                                      : 'font-semibold text-alert-red hover:bg-[#ffecef]'
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    <CategoryIcon
                                      name="PackageX"
                                      className="h-4 w-4 shrink-0 text-alert-red"
                                    />
                                    <span>Stok Habis</span>
                                  </span>
                                  <span className="text-xs font-semibold text-alert-red tabular-nums">
                                    {hpCategorySummary.outOfStockCount}
                                  </span>
                                </button>
                              )}

                              {filteredHpCategories.map((c) => {
                                const active = selectedCat === c.id;
                                const count = hpCategorySummary.countByCategoryId[c.id] ?? 0;
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCat(c.id);
                                      setShowAllCatsHp(false);
                                    }}
                                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[14px] px-2.5 py-2 text-left text-xs ${
                                      active
                                        ? 'bg-[#fff1eb] font-semibold text-ember-orange'
                                        : 'font-semibold text-graphite hover:bg-fog'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <CategoryIcon
                                        name={c.icon_name}
                                        className="h-4 w-4 shrink-0"
                                        style={{ color: resolveCategoryIconColor(c.accent_color) }}
                                      />
                                      <span className="leading-snug">{c.nama_kategori}</span>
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
                    </div>
                  )}

                  {/* SCREEN: DETAIL PRODUK */}
                  {screen === 'detail' &&
                    detailProd &&
                    (() => {
                      const detailStockMeta = getStockStatusMeta(detailProd.stok_tersedia, {
                        lowStockThreshold: settings.low_stock_threshold,
                        displayMode: settings.stock_display_mode,
                      });
                      const detailPriceDropMeta = getProductPriceDropMeta(
                        detailProd,
                        settings.min_promo_discount_percent,
                      );
                      return (
                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => setScreen('home')}
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
                                aria-label="Kembali"
                              >
                                <ArrowLeft className="h-4 w-4" />
                              </button>
                              <span className="rounded-xl bg-fog px-3 py-1 text-xs font-semibold">
                                {catMap.get(detailProd.category_id)?.nama_kategori ?? 'Umum'}
                              </span>
                            </div>
                            <img
                              src={getProductImageUrl(
                                detailProd,
                                catMap.get(detailProd.category_id)?.accent_color,
                              )}
                              alt={detailProd.nama_barang}
                              className="mx-auto aspect-square w-52 rounded-xl bg-fog object-cover"
                            />
                            <div>
                              <h3 className="text-lg font-semibold text-graphite">
                                {detailProd.nama_barang}
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xl font-semibold text-ember-orange tabular-nums">
                                    {formatRupiah(detailProd.harga_satuan)}
                                  </span>
                                  {detailPriceDropMeta.hasPriceDrop &&
                                    detailPriceDropMeta.previousPrice !== null && (
                                      <>
                                        <span className="text-xs font-semibold text-[#737373] line-through tabular-nums">
                                          {formatRupiah(detailPriceDropMeta.previousPrice)}
                                        </span>
                                        <span className="rounded-lg bg-[#fff1eb] px-2 py-0.5 text-xs font-semibold text-ember-orange tabular-nums">
                                          {detailPriceDropMeta.badgeLabel}
                                        </span>
                                      </>
                                    )}
                                </div>
                                <span
                                  className={`text-xs font-semibold tabular-nums ${detailStockMeta.colorClass}`}
                                >
                                  {detailStockMeta.detailLabel}
                                </span>
                              </div>
                              <p className="mt-2 text-xs leading-relaxed text-[#595959]">
                                {getProductDetailDescription(
                                  detailProd,
                                  'mobile',
                                  settings.store_name,
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 flex items-center gap-2 border-t border-hairline pt-3">
                            <div className="flex items-center gap-2 rounded-xl bg-fog p-1">
                              <button
                                type="button"
                                aria-label="Kurangi jumlah HP"
                                disabled={
                                  !detailStockMeta.available ||
                                  !storeStatus.isOpen ||
                                  detailQty <= 1
                                }
                                onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-paper-white disabled:opacity-40"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-5 text-center text-xs font-semibold tabular-nums">
                                {detailStockMeta.available ? detailQty : 0}
                              </span>
                              <button
                                type="button"
                                aria-label="Tambah jumlah HP"
                                disabled={
                                  !detailStockMeta.available ||
                                  !storeStatus.isOpen ||
                                  detailQty >= detailProd.stok_tersedia
                                }
                                onClick={() =>
                                  setDetailQty((q) => Math.min(detailProd.stok_tersedia, q + 1))
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-paper-white disabled:opacity-40"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={!detailStockMeta.available || !storeStatus.isOpen}
                              onClick={(e) => {
                                if (!user) {
                                  setScreen('login');
                                  return;
                                }
                                addToCart(detailProd.kode_barang, detailQty);
                                triggerFlyToCart(e.currentTarget, {
                                  scopeRoot: phoneScopeRef.current,
                                  onArrive: () => setAndroidBumpTick((t) => t + 1),
                                });
                                setScreen('cart');
                              }}
                              className="min-h-[44px] flex-1 rounded-xl bg-graphite px-4 text-xs font-semibold text-paper-white disabled:opacity-40"
                            >
                              {!detailStockMeta.available
                                ? 'Stok Habis'
                                : !storeStatus.isOpen
                                  ? 'Pre-Order Sedang Tutup'
                                  : 'Tambah ke Keranjang'}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                  {/* SCREEN: CART */}
                  {screen === 'cart' && (
                    <div className="flex flex-1 flex-col justify-between">
                      <div className="space-y-3 p-4">
                        <h2 className="text-lg font-semibold text-graphite">Keranjang Belanja</h2>
                        {cart.length === 0 ? (
                          <div className="rounded-2xl bg-fog p-6 text-center">
                            <p className="text-sm font-semibold text-graphite">Keranjang kosong</p>
                            <button
                              type="button"
                              onClick={() => setScreen('home')}
                              className="mt-3 rounded-xl bg-graphite px-4 py-2 text-xs font-semibold text-paper-white"
                            >
                              Pilih Barang
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="space-y-2">
                              {cart.map((c) => {
                                const p = prodMap.get(c.kode_barang);
                                if (!p) return null;
                                const avail = p.is_active ? Math.max(0, p.stok_tersedia) : 0;
                                const isOverstocked = c.qty > avail;
                                return (
                                  <div
                                    key={c.kode_barang}
                                    className={`flex items-center justify-between gap-2 rounded-[20px] border p-2.5 ${
                                      isOverstocked
                                        ? 'border-[#f5c2c7] bg-[#fff8f8]'
                                        : 'border-hairline'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-graphite">
                                        {p.nama_barang}
                                      </p>
                                      <p className="text-xs font-semibold text-ember-orange tabular-nums">
                                        {formatRupiah(p.harga_satuan)}
                                      </p>
                                      <p className="text-xs font-medium text-[#737373] tabular-nums">
                                        Sisa stok: {p.stok_tersedia}
                                      </p>
                                      {isOverstocked && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                          <span className="text-xs font-semibold text-alert-red tabular-nums">
                                            {avail > 0
                                              ? `Melebihi stok (sisa ${avail})`
                                              : 'Stok habis'}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => updateCartQty(c.kode_barang, avail)}
                                            className="rounded-md border border-[#f5c2c7] bg-paper-white px-2 py-0.5 text-xs font-semibold text-alert-red tabular-nums"
                                          >
                                            {avail > 0 ? `Sesuaikan ke ${avail}` : 'Hapus'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 rounded-full bg-fog p-1">
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(c.kode_barang, c.qty - 1)}
                                        className="flex h-7 w-7 items-center justify-center rounded-full bg-paper-white"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <span className="w-5 text-center text-xs font-semibold tabular-nums">
                                        {c.qty}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={c.qty >= avail}
                                        onClick={() => updateCartQty(c.kode_barang, c.qty + 1)}
                                        className="flex h-7 w-7 items-center justify-center rounded-full bg-graphite text-paper-white disabled:opacity-40"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <input
                              type="text"
                              value={notes}
                              onChange={(e) => setNotes(e.target.value)}
                              placeholder="Catatan untuk kasir (opsional)"
                              className="min-h-[44px] w-full rounded-xl bg-fog px-4 text-xs text-graphite"
                            />

                            <div className="rounded-2xl bg-fog p-4 space-y-2.5">
                              <div className="flex justify-between text-sm font-semibold">
                                <span>Total Estimasi</span>
                                <span className="text-ember-orange tabular-nums">
                                  {formatRupiah(cartTotal)}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-[#595959] tabular-nums">
                                Checkout dibuka {hpCheckoutWindow.earliestHhmm}–
                                {hpCheckoutWindow.latestHhmm} WITA · Batas ambil{' '}
                                {formatPickupDurationLabel(settings.pickup_expiry_minutes)}
                              </p>
                              {settings.pickup_location_note && (
                                <p className="text-xs font-medium text-[#595959]">
                                  Lokasi ambil: {settings.pickup_location_note}
                                </p>
                              )}
                              {(hpWindowNotice ||
                                hpStorePauseNotice ||
                                hpCartStockNotice ||
                                !hpCheckoutEligibility.allowed) && (
                                <div
                                  role="alert"
                                  className="rounded-[14px] border border-[#f5c2c7] bg-[#ffecef] p-2.5 text-xs font-semibold leading-relaxed text-alert-red"
                                >
                                  {hpWindowNotice ||
                                    hpStorePauseNotice ||
                                    hpCartStockNotice ||
                                    hpCheckoutEligibility.message}
                                </div>
                              )}
                              <button
                                type="button"
                                disabled={
                                  busy ||
                                  !storeStatus.isOpen ||
                                  hpCartStockIssues.length > 0 ||
                                  !hpCheckoutEligibility.allowed
                                }
                                onClick={() => void handlePhoneCheckout()}
                                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ember-orange text-xs font-semibold text-paper-white disabled:opacity-45"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                <span>
                                  {!storeStatus.isOpen
                                    ? 'Pre-Order Sedang Tutup'
                                    : busy
                                      ? 'Memproses...'
                                      : 'Checkout Sekarang'}
                                </span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                      {renderAndroidBottomBar()}
                    </div>
                  )}

                  {/* SCREEN: ORDERS */}
                  {screen === 'orders' && (
                    <div className="flex flex-1 flex-col justify-between">
                      <div className="space-y-3 p-4">
                        <h2 className="text-lg font-semibold text-graphite">Pesanan Saya</h2>
                        {user &&
                          myOrders.some(
                            (o) => o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL',
                          ) && (
                            <div className="flex items-center gap-2 rounded-xl border border-hairline bg-fog px-3.5 py-2.5 text-xs font-semibold text-[#595959]">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verdant-green" />
                              <span>
                                Pesanan diteruskan otomatis ke kasir &amp; notif WA dikirim saat
                                siap diambil.
                              </span>
                            </div>
                          )}
                        {myOrders.length === 0 ? (
                          <p className="rounded-2xl bg-fog p-5 text-center text-xs text-[#595959]">
                            {user ? 'Belum ada pesanan.' : 'Silakan masuk terlebih dahulu.'}
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {myOrders.map((o) => {
                              const meta = getOrderStatusMeta(o.status);
                              const cd = formatCountdown(
                                o.expires_at,
                                Date.now(),
                                settings.pickup_expiry_minutes,
                              );
                              return (
                                <div
                                  key={o.id}
                                  className="space-y-2.5 rounded-[20px] border border-hairline p-3.5"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="text-base font-semibold text-graphite tabular-nums">
                                      {o.order_code}
                                    </span>
                                    <span
                                      className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${meta.pillClass}`}
                                    >
                                      {meta.label}
                                    </span>
                                  </div>
                                  <OrderItemsSummary items={o.items} notes={o.notes} compact />
                                  <div className="flex items-center justify-between border-t border-hairline pt-2 text-xs">
                                    <span className="font-semibold text-ember-orange tabular-nums">
                                      Total: {formatRupiah(o.total_harga)}
                                    </span>
                                    {meta.isActive && (
                                      <span
                                        className={`text-xs font-semibold tabular-nums ${
                                          cd.urgent ? 'text-alert-red' : 'text-[#595959]'
                                        }`}
                                      >
                                        {cd.text}
                                      </span>
                                    )}
                                  </div>
                                  {o.status === 'PENDING' && (
                                    <button
                                      type="button"
                                      onClick={() => void changeOrderStatus(o.id, 'DIBATALKAN')}
                                      className="w-full rounded-xl bg-fog py-2 text-xs font-semibold text-alert-red"
                                    >
                                      Batalkan Pesanan
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      {renderAndroidBottomBar()}
                    </div>
                  )}

                  {/* SCREEN: PROFILE */}
                  {screen === 'profile' && (
                    <div className="flex flex-1 flex-col justify-between">
                      <div className="space-y-4 p-4">
                        <h2 className="text-lg font-semibold text-graphite">Profil Anggota</h2>
                        {user ? (
                          <div className="space-y-3">
                            <div className="rounded-2xl bg-fog p-4">
                              <p className="text-base font-semibold text-graphite">
                                {user.nama_lengkap}
                              </p>
                              <p className="text-xs font-semibold text-[#595959] tabular-nums">
                                No. Anggota {user.nik} · {user.no_wa}
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={showOutOfStockProducts}
                              aria-label="Tampilkan barang stok 0 di katalog HP"
                              onClick={() => setShowOutOfStockProducts(!showOutOfStockProducts)}
                              className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-hairline bg-paper-white px-3.5 py-2 text-left text-xs font-semibold text-graphite"
                            >
                              <span>Tampilkan Barang Stok 0</span>
                              <span
                                className={
                                  showOutOfStockProducts ? 'text-ember-orange' : 'text-[#737373]'
                                }
                              >
                                {showOutOfStockProducts ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void logout().then(() => setScreen('login'))}
                              className="min-h-[44px] w-full rounded-xl bg-[#ffecef] text-xs font-semibold text-alert-red"
                            >
                              Keluar Akun
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setScreen('login')}
                            className="min-h-[44px] w-full rounded-xl bg-graphite text-xs font-semibold text-paper-white"
                          >
                            Masuk Sekarang
                          </button>
                        )}
                      </div>
                      {renderAndroidBottomBar()}
                    </div>
                  )}
                </div>
              </AndroidDeviceFrame>
            </div>

            {/* Right: Inspector & Screen Switcher */}
            <div className="space-y-6 lg:col-span-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="shrink-0 overflow-hidden rounded-2xl border border-hairline bg-paper-white p-1.5">
                  <img
                    src="/images/mascot/mascot-phone.jpg"
                    alt="Maskot SpiritGo versi mobile Android"
                    width={486}
                    height={536}
                    loading="lazy"
                    decoding="async"
                    className="h-28 w-auto rounded-[20px] object-contain"
                  />
                </div>
                <div className="space-y-2">
                  <span className="inline-block rounded-xl bg-[#fff1eb] px-3.5 py-1 text-xs font-semibold text-ember-orange">
                    Model Simulasi Android · Terhubung Real-Time ke State Webapp
                  </span>
                  <TwoToneHeading
                    accent="Simulasi"
                    rest="Aplikasi Android SpiritGo"
                    accentTone="green"
                    as="h1"
                    className="text-3xl sm:text-4xl"
                  />
                  <p className="text-sm leading-relaxed text-[#595959]">
                    Mockup di sebelah kiri merupakan simulasi interaktif versi Android sebelum
                    pengembangan native di folder <code className="font-mono">ANDROID/</code>.
                    Setiap pesanan yang Anda checkout di frame Android langsung tercatat di{' '}
                    <strong>Antrean Pesanan Kasir</strong>.
                  </p>
                </div>
              </div>

              {/* Screen Jumpers */}
              <div className="rounded-2xl bg-fog p-5 space-y-3">
                <h2 className="text-sm font-semibold text-graphite">Lompat ke Layar Simulasi:</h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(
                    [
                      ['login', '1. Login No. Anggota'],
                      ['home', '2. Beranda Katalog'],
                      ['cart', '3. Keranjang & Checkout'],
                      ['orders', '4. Pesanan (SPG)'],
                      ['profile', '5. Profil Anggota'],
                    ] as Array<[AndroidScreen, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setScreen(id)}
                      className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                        screen === id
                          ? 'bg-ember-orange text-paper-white'
                          : 'bg-paper-white text-graphite hover:bg-[#ececec]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setDetailProd(previewProducts[0]);
                      setScreen('detail');
                    }}
                    className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      screen === 'detail'
                        ? 'bg-ember-orange text-paper-white'
                        : 'bg-paper-white text-graphite hover:bg-[#ececec]'
                    }`}
                  >
                    6. Detail Produk
                  </button>
                </div>
              </div>

              {/* Spec Checklist */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-hairline bg-paper-white p-5">
                  <h3 className="text-sm font-semibold text-graphite">Kepatuhan DESIGN.md</h3>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-[#595959]">
                    <li>• Palet: White #ffffff, Fog #f5f5f5, Ember #ff5406, Verdant #00b33f</li>
                    <li>• Sudut seragam 26px, desain flat tanpa drop-shadow</li>
                    <li>• Bottom Navigation Bar ergonomis satu tangan</li>
                    <li>• Touch target minimal 44×44px</li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-hairline bg-paper-white p-5">
                  <h3 className="text-sm font-semibold text-graphite">
                    Kesiapan Build Android Native
                  </h3>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-[#595959]">
                    <li>• Arsitektur Webapp &amp; Supabase RPC sudah disiapkan</li>
                    <li>• Login Nomor Anggota tertutup terintegrasi Auth internal</li>
                    <li>• Notifikasi WhatsApp otomatis via Baileys Outbox siap pakai</li>
                    <li>• Folder ANDROID/ disiapkan setelah Webapp final</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <AndroidShowcaseGallery previewProducts={previewProducts} catMap={catMap} />
        )}
      </main>
    </div>
  );
}
