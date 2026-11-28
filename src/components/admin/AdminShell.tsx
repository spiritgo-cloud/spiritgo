import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { BrandMark } from '../common/BrandMark';
import { LiveOrdersView } from './LiveOrdersView';
import { PosImportView } from './PosImportView';
import { MasterCatalogView } from './MasterCatalogView';
import { MembersView } from './MembersView';
import { SettingsView } from './SettingsView';

export type AdminSection = 'orders' | 'import' | 'catalog' | 'members' | 'settings';

export function AdminShell({
  initialOrderCode,
  onSwitchToMember,
  onOpenAndroidMockup,
}: {
  initialOrderCode?: string | null;
  onSwitchToMember: () => void;
  onOpenAndroidMockup: () => void;
}) {
  const { user, orders, logout, backendMode } = useSpiritGo();
  const [section, setSection] = useState<AdminSection>('orders');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pendingCount = useMemo(
    () => orders.filter((o) => o.status === 'PENDING').length,
    [orders],
  );

  const menuItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'orders', label: 'Antrean Pesanan', icon: ClipboardList, badge: pendingCount },
    { id: 'import', label: 'Import Stok POS', icon: FileSpreadsheet },
    { id: 'catalog', label: 'Master Katalog', icon: Package },
    { id: 'members', label: 'Data Anggota', icon: Users },
    { id: 'settings', label: 'Pengaturan Toko', icon: Settings },
  ];

  function SidebarContent() {
    return (
      <div className="flex h-full flex-col justify-between p-5">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <BrandMark compact subtitle="Kasir &amp; Admin Panel" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-paper-white lg:hidden"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-[20px] bg-paper-white px-4 py-3 text-xs">
            <div className="font-bold text-graphite">{user?.nama_lengkap}</div>
            <div className="mt-0.5 flex items-center justify-between text-[#737373]">
              <span className="tabular-nums">NIK {user?.nik}</span>
              <span className="font-bold text-ember-orange">
                {backendMode === 'supabase' ? 'Live DB' : 'Simulasi'}
              </span>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Menu Admin Kasir">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-[46px] w-full items-center justify-between rounded-spirit px-4 py-2.5 text-sm font-bold transition-colors ${
                    active
                      ? 'bg-paper-white text-ember-orange'
                      : 'text-graphite hover:bg-paper-white/60'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="rounded-full bg-ember-orange px-2 py-0.5 text-[11px] font-extrabold text-paper-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-hairline pt-4">
          <button
            type="button"
            onClick={onOpenAndroidMockup}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-spirit bg-ember-orange px-4 py-2 text-xs font-bold text-paper-white hover:bg-signal-red-orange"
          >
            <Smartphone className="h-4 w-4" />
            <span>Simulasi Android (Mockup)</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToMember}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-spirit bg-paper-white px-4 py-2 text-xs font-bold text-graphite hover:bg-[#ececec]"
          >
            <ShoppingBag className="h-4 w-4 text-verdant-green" />
            <span>Lihat Katalog Anggota</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-spirit bg-paper-white px-4 py-2 text-xs font-bold text-alert-red hover:bg-[#ffecef]"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper-white text-graphite lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[272px] shrink-0 border-r border-hairline bg-fog lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile/Tablet Top Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-paper-white px-4 py-3 lg:hidden">
        <BrandMark compact subtitle="Dashboard Kasir" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Buka menu kasir"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-fog text-graphite"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex bg-charcoal/40 lg:hidden">
          <div className="h-full w-72 bg-fog">
            <SidebarContent />
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[1120px]">
          {section === 'orders' && <LiveOrdersView highlightedOrderCode={initialOrderCode} />}
          {section === 'import' && <PosImportView />}
          {section === 'catalog' && <MasterCatalogView />}
          {section === 'members' && <MembersView />}
          {section === 'settings' && <SettingsView />}
        </div>
      </main>
    </div>
  );
}
