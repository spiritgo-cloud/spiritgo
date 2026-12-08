import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardList,
  Clock3,
  Home,
  LayoutDashboard,
  PackageCheck,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { formatPickupDurationLabel, getStoreOpenStatusMeta } from '../../utils/formatters';
import { MEMBER_NAV_ICON_COLORS } from '../../utils/officialCategories';
import { BrandMark } from '../common/BrandMark';
import { CatalogView } from './CatalogView';
import { CartView } from './CartView';
import { OrdersView } from './OrdersView';
import { ProfileView } from './ProfileView';

export type MemberTab = 'home' | 'cart' | 'orders' | 'profile';

export function MemberShell({ onSwitchToAdmin }: { onSwitchToAdmin?: () => void }) {
  const { user, settings, cartCount, orders, memberClosedAlerts, dismissMemberClosedAlert } =
    useSpiritGo();
  const [activeTab, setActiveTab] = useState<MemberTab>('home');

  const activeOrderCount = useMemo(
    () =>
      orders.filter(
        (o) => o.user_id === user?.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL'),
      ).length,
    [orders, user?.id],
  );

  const readyOrders = useMemo(
    () => orders.filter((o) => o.user_id === user?.id && o.status === 'SIAP_DIAMBIL'),
    [orders, user?.id],
  );

  const navItems: Array<{
    id: MemberTab;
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
      badge: activeOrderCount,
    },
    { id: 'profile', label: 'Profil', icon: User, iconColor: MEMBER_NAV_ICON_COLORS.profile },
  ];

  const storeStatus = getStoreOpenStatusMeta(settings);

  return (
    <div className="min-h-screen bg-paper-white pb-24 text-graphite md:pb-12">
      {/* Desktop Utility Strip (ViVA inspired with DESIGN.md Graphite surface) */}
      <div className="hidden border-b border-hairline bg-graphite text-paper-white md:block">
        <div className="mx-auto flex max-w-spirit items-center justify-between px-5 py-2 text-xs font-medium">
          <div className="flex items-center gap-4">
            <span>{settings.store_name}</span>
            <span>•</span>
            <span className="tabular-nums">
              Operasional {storeStatus.openingHhmm}–{storeStatus.closingHhmm} WITA
            </span>
            <span>•</span>
            <span className="tabular-nums">
              Batas Ambil {formatPickupDurationLabel(settings.pickup_expiry_minutes)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-paper-white">
        <div className="mx-auto flex max-w-spirit items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <button type="button" onClick={() => setActiveTab('home')} className="text-left">
            <BrandMark
              compact
              subtitle={user ? `${user.nama_lengkap} · No. Anggota ${user.nik}` : undefined}
            />
          </button>

          {/* Desktop Navigation Pills */}
          <nav className="hidden items-center gap-1.5 md:flex" aria-label="Navigasi anggota">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`group relative inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                    active ? 'bg-fog text-ember-orange' : 'text-graphite hover:bg-fog'
                  }`}
                >
                  <Icon
                    data-cart-target={item.id === 'cart' ? 'member' : undefined}
                    className="h-4 w-4 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    style={{ color: item.iconColor }}
                  />
                  <span>{item.label}</span>
                  {Boolean(item.badge && item.badge > 0) && (
                    <span
                      key={item.badge}
                      className="rounded-full bg-ember-orange px-2 py-0.5 text-xs font-semibold text-paper-white tabular-nums spirit-pop"
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Actions: Admin Switcher */}
          <div className="flex items-center gap-2">
            {onSwitchToAdmin && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="group inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-fog px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
              >
                <LayoutDashboard
                  className="h-4 w-4 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                  style={{ color: MEMBER_NAV_ICON_COLORS.adminSwitch }}
                />
                <span className="hidden sm:inline">Mode Kasir</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-spirit px-4 py-6 sm:px-5">
        {readyOrders.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-[#b7ebc8] bg-paper-white px-4 py-3.5 sm:flex-row sm:items-center spirit-banner-in"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eaf9ef] text-verdant-green animate-pulse">
                <PackageCheck className="h-4 w-4" />
              </span>
              <div className="text-xs sm:text-sm">
                <p className="font-semibold text-graphite">
                  {readyOrders.length === 1
                    ? `Pesanan ${readyOrders[0].order_code} sudah SIAP DIAMBIL di ${settings.pickup_location_note || 'Loket Koperasi'}!`
                    : `${readyOrders.length} pesanan (${readyOrders.map((o) => o.order_code).join(', ')}) sudah SIAP DIAMBIL di ${settings.pickup_location_note || 'Loket Koperasi'}!`}
                </p>
                <p className="mt-0.5 text-xs font-normal text-[#595959]">
                  Silakan datang ke {settings.pickup_location_note || 'loket koperasi'} dengan
                  menyebutkan kode pesanan Anda.
                </p>
              </div>
            </div>
            {activeTab !== 'orders' && (
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-verdant-green px-4 py-2 text-xs font-semibold text-paper-white transition-colors hover:opacity-95"
              >
                Lihat Pesanan
              </button>
            )}
          </div>
        )}
        {memberClosedAlerts.map((alert) => {
          const isCancelled = alert.status === 'DIBATALKAN';
          return (
            <div
              key={alert.id}
              role={isCancelled ? 'alert' : 'status'}
              aria-live="polite"
              className={`mb-4 flex flex-col justify-between gap-3 rounded-2xl border bg-paper-white px-4 py-3.5 sm:flex-row sm:items-center spirit-banner-in ${
                isCancelled ? 'border-[#f5c2c7]' : 'border-[#f5dca8]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    isCancelled ? 'bg-[#fff1f2] text-crimson-red' : 'bg-[#fff8eb] text-[#b45309]'
                  }`}
                >
                  {isCancelled ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Clock3 className="h-4 w-4" />
                  )}
                </span>
                <div className="text-xs sm:text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                        isCancelled
                          ? 'bg-[#fff1f2] text-crimson-red'
                          : 'bg-[#fff8eb] text-[#b45309]'
                      }`}
                    >
                      {isCancelled ? 'Dibatalkan' : 'Kadaluarsa'}
                    </span>
                    <p className="font-semibold text-graphite">
                      Pesanan <span className="tabular-nums">{alert.orderCode}</span>{' '}
                      {isCancelled ? 'dibatalkan oleh kasir.' : 'otomatis kadaluarsa.'}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs font-normal text-[#595959]">
                    {isCancelled
                      ? alert.reason
                        ? `Alasan: ${alert.reason}`
                        : 'Silakan cek riwayat pesanan Anda untuk detailnya.'
                      : 'Batas waktu pengambilan telah terlewati dan stok dikembalikan.'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                {activeTab !== 'orders' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-line-gray bg-paper-white px-3 py-1.5 text-xs font-semibold text-graphite transition-colors hover:bg-[#f5f5f5]"
                  >
                    Lihat Pesanan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissMemberClosedAlert(alert.id)}
                  aria-label={`Tutup notifikasi pesanan ${alert.orderCode}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-gray bg-paper-white text-[#595959] transition-colors hover:bg-[#f5f5f5] hover:text-graphite"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
        {activeTab === 'home' && <CatalogView onGoToCart={() => setActiveTab('cart')} />}
        {activeTab === 'cart' && (
          <CartView
            onBackToCatalog={() => setActiveTab('home')}
            onOrderCreated={() => setActiveTab('orders')}
          />
        )}
        {activeTab === 'orders' && <OrdersView onRepeatDone={() => setActiveTab('cart')} />}
        {activeTab === 'profile' && <ProfileView />}
      </main>

      {/* Mobile Bottom Navigation Bar (DESIGN.md Tab Bar spec) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-hairline bg-paper-white px-2 py-1.5 md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`group relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-xs font-semibold transition-colors ${
                  active ? 'text-ember-orange' : 'text-[#737373]'
                }`}
              >
                <div className="relative">
                  <Icon
                    data-cart-target={item.id === 'cart' ? 'member' : undefined}
                    className="h-5 w-5 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                    style={{ color: item.iconColor }}
                  />
                  {Boolean(item.badge && item.badge > 0) && (
                    <span
                      key={item.badge}
                      className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ember-orange px-1 text-xs font-semibold text-paper-white tabular-nums spirit-pop"
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
                {active && (
                  <span
                    className="h-1 w-1 rounded-full bg-ember-orange spirit-pop"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
