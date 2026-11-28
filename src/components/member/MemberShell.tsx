import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  Home,
  LayoutDashboard,
  ShoppingCart,
  Smartphone,
  User,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { getStoreOpenStatusMeta } from '../../utils/formatters';
import { BrandMark } from '../common/BrandMark';
import { CatalogView } from './CatalogView';
import { CartView } from './CartView';
import { OrdersView } from './OrdersView';
import { ProfileView } from './ProfileView';

export type MemberTab = 'home' | 'cart' | 'orders' | 'profile';

export function MemberShell({
  onSwitchToAdmin,
  onOpenAndroidMockup,
}: {
  onSwitchToAdmin?: () => void;
  onOpenAndroidMockup: () => void;
}) {
  const { user, backendMode, settings, cartCount, orders } = useSpiritGo();
  const [activeTab, setActiveTab] = useState<MemberTab>('home');

  const activeOrderCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.user_id === user?.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL'),
      ).length,
    [orders, user?.id],
  );

  const navItems: Array<{
    id: MemberTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'cart', label: 'Keranjang', icon: ShoppingCart, badge: cartCount },
    { id: 'orders', label: 'Pesanan', icon: ClipboardList, badge: activeOrderCount },
    { id: 'profile', label: 'Profil', icon: User },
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
            <span className="tabular-nums">Batas Ambil {settings.pickup_expiry_minutes} Menit</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-spirit bg-paper-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
              {backendMode === 'supabase' ? 'Supabase Live' : 'Simulasi Lokal'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-paper-white">
        <div className="mx-auto flex max-w-spirit items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-left"
          >
            <BrandMark compact subtitle={user ? `${user.nama_lengkap} · NIK ${user.nik}` : undefined} />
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
                  className={`relative inline-flex min-h-[44px] items-center gap-2 rounded-spirit px-4 py-2 text-sm font-semibold transition-colors ${
                    active ? 'bg-fog text-ember-orange' : 'text-graphite hover:bg-fog'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="rounded-full bg-ember-orange px-2 py-0.5 text-[11px] font-extrabold text-paper-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Actions: Android Mockup + Admin Switcher */}
          <div className="flex items-center gap-2">
            {onSwitchToAdmin && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-fog px-3.5 py-2 text-xs font-bold text-graphite hover:bg-[#ececec]"
              >
                <LayoutDashboard className="h-4 w-4 text-verdant-green" />
                <span className="hidden sm:inline">Mode Kasir</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAndroidMockup}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-ember-orange px-3.5 py-2 text-xs font-bold text-paper-white hover:bg-signal-red-orange"
            >
              <Smartphone className="h-4 w-4" />
              <span className="hidden sm:inline">Simulasi Android</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-spirit px-4 py-6 sm:px-5">
        {activeTab === 'home' && <CatalogView onGoToCart={() => setActiveTab('cart')} />}
        {activeTab === 'cart' && (
          <CartView
            onBackToCatalog={() => setActiveTab('home')}
            onOrderCreated={() => setActiveTab('orders')}
          />
        )}
        {activeTab === 'orders' && <OrdersView onRepeatDone={() => setActiveTab('cart')} />}
        {activeTab === 'profile' && <ProfileView onOpenAndroidMockup={onOpenAndroidMockup} />}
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
                className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-2 py-1 text-[11px] font-bold transition-colors ${
                  active ? 'text-ember-orange' : 'text-[#737373]'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ember-orange px-1 text-[10px] font-extrabold text-paper-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
                {active && (
                  <span className="h-1 w-1 rounded-full bg-ember-orange" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
