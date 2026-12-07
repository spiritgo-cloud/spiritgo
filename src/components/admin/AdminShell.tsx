import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  History,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { getRoleLabel, isAdminOnlyRole } from '../../utils/permissions';
import { ADMIN_NAV_ICON_COLORS } from '../../utils/officialCategories';
import { BrandMark } from '../common/BrandMark';
import { ActivityLogsView } from './ActivityLogsView';
import { LiveOrdersView } from './LiveOrdersView';
import { MasterCatalogView } from './MasterCatalogView';
import { MembersView } from './MembersView';
import { SettingsView } from './SettingsView';

export type AdminSection = 'orders' | 'catalog' | 'members' | 'logs' | 'settings';

export function AdminShell({
  initialOrderCode,
  onSwitchToMember,
}: {
  initialOrderCode?: string | null;
  onSwitchToMember: () => void;
}) {
  const { user, orders, logout } = useSpiritGo();
  const [section, setSection] = useState<AdminSection>('orders');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pendingCount = useMemo(() => orders.filter((o) => o.status === 'PENDING').length, [orders]);

  const roleTitle = user ? getRoleLabel(user.role) : 'Kasir';
  const menuItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    iconColor: string;
    badge?: number;
  }> = [
    {
      id: 'orders',
      label: 'Pesanan Masuk',
      icon: ClipboardList,
      iconColor: ADMIN_NAV_ICON_COLORS.orders,
      badge: pendingCount,
    },
    {
      id: 'catalog',
      label: 'Master Katalog',
      icon: Package,
      iconColor: ADMIN_NAV_ICON_COLORS.catalog,
    },
    {
      id: 'members',
      label: 'Data Anggota',
      icon: Users,
      iconColor: ADMIN_NAV_ICON_COLORS.members,
    },
    {
      id: 'logs',
      label: 'Log Aktivitas',
      icon: History,
      iconColor: ADMIN_NAV_ICON_COLORS.logs,
    },
    {
      id: 'settings',
      label: 'Pengaturan Toko',
      icon: Settings,
      iconColor: ADMIN_NAV_ICON_COLORS.settings,
    },
  ];

  function SidebarContent() {
    return (
      <div className="flex h-full flex-col justify-between p-5">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <BrandMark
              compact
              subtitle={isAdminOnlyRole(user?.role) ? 'Admin Panel' : 'Kasir Panel'}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-paper-white lg:hidden"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl border border-hairline bg-paper-white px-4 py-3 text-xs">
            <div className="font-semibold text-graphite">{user?.nama_lengkap}</div>
            <div className="mt-0.5 flex items-center justify-between text-[#737373]">
              <span className="tabular-nums">No. Anggota {user?.nik}</span>
              <span className="font-medium text-[#595959]">{roleTitle}</span>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Menu Admin Kasir">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`group flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? 'border-hairline bg-paper-white text-graphite'
                        : 'border-transparent text-[#595959] hover:bg-paper-white/60 hover:text-graphite'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {active && (
                        <span
                          aria-hidden="true"
                          className="h-4 w-1 shrink-0 rounded-full bg-ember-orange spirit-pop"
                        />
                      )}
                      <Icon
                        className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                        style={{ color: item.iconColor }}
                      />
                      <span>{item.label}</span>
                    </span>
                    {Boolean(item.badge && item.badge > 0) && (
                      <span
                        key={item.badge}
                        className="rounded-full bg-ember-orange px-2 py-0.5 text-xs font-semibold text-paper-white tabular-nums spirit-pop"
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                  {item.id === 'orders' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onSwitchToMember();
                      }}
                      className="group flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-transparent px-3.5 py-2 text-sm font-semibold text-[#595959] transition-colors hover:bg-paper-white/60 hover:text-graphite"
                    >
                      <ShoppingBag
                        className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                        style={{ color: ADMIN_NAV_ICON_COLORS.memberView }}
                      />
                      <span>Lihat Katalog</span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-hairline pt-4">
          <button
            type="button"
            onClick={() => void logout()}
            className="group flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ffecef] hover:text-alert-red"
          >
            <LogOut
              className="h-4 w-4 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
              style={{ color: ADMIN_NAV_ICON_COLORS.logout }}
            />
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
        <div className="fixed inset-0 z-50 flex bg-charcoal/40 lg:hidden spirit-fade-in">
          <div className="h-full w-72 bg-fog spirit-drawer-left">
            <SidebarContent />
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[1120px]">
          {section === 'orders' && <LiveOrdersView highlightedOrderCode={initialOrderCode} />}
          {section === 'catalog' && <MasterCatalogView />}
          {section === 'members' && <MembersView />}
          {section === 'logs' && <ActivityLogsView />}
          {section === 'settings' && <SettingsView />}
        </div>
      </main>
    </div>
  );
}
