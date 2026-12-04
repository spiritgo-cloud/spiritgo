import { useEffect, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { isAdminOnlyRole } from '../../utils/permissions';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';
import { DatabaseCleanupPanel } from './DatabaseCleanupPanel';
import { StoreSettingsFormPanel } from './StoreSettingsFormPanel';
import { WhatsAppBotPanel } from './WhatsAppBotPanel';

export function SettingsView() {
  const {
    user,
    backendMode,
    categories,
    products,
    users,
    orders,
    stockImports,
    activityLogs,
    waOutbox,
  } = useSpiritGo();
  const canAccessDatabase = isAdminOnlyRole(user?.role);
  const [subTab, setSubTab] = useState<'store' | 'whatsapp' | 'database'>('store');

  useEffect(() => {
    if (!canAccessDatabase && subTab === 'database') {
      setSubTab('store');
    }
  }, [canAccessDatabase, subTab]);

  const recordSummary = [
    { label: 'Kategori', count: categories.length },
    { label: 'Produk', count: products.length },
    { label: 'Anggota', count: users.length },
    { label: 'Pesanan', count: orders.length },
    { label: 'Riwayat Import POS', count: stockImports.length },
    { label: 'Log Antrean WA', count: waOutbox.length },
    { label: 'Log Aktivitas', count: activityLogs.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <TwoToneHeading
          accent="Pengaturan"
          rest={canAccessDatabase ? 'Toko & Database' : 'Toko'}
          accentTone="orange"
          as="h1"
          className="text-[28px]"
        />

        <div
          role="tablist"
          aria-label="Sub-tab Pengaturan"
          className="inline-flex rounded-xl bg-fog p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'store'}
            onClick={() => setSubTab('store')}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'store'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Pengaturan Toko
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'whatsapp'}
            onClick={() => setSubTab('whatsapp')}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'whatsapp'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            WhatsApp Otomatis
          </button>
          {canAccessDatabase && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'database'}
              onClick={() => setSubTab('database')}
              className={`min-h-[40px] rounded-lg px-5 py-2 text-xs font-semibold transition-colors ${
                subTab === 'database'
                  ? 'bg-graphite text-paper-white'
                  : 'text-[#595959] hover:text-graphite'
              }`}
            >
              Pengaturan Database
            </button>
          )}
        </div>
      </div>

      {subTab === 'whatsapp' ? (
        <WhatsAppBotPanel />
      ) : subTab === 'store' || !canAccessDatabase ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <StoreSettingsFormPanel />

          <div className="lg:col-span-5">
            <NotificationVolumeControl
              surface="white"
              title="Volume Suara Notifikasi Kasir"
              subtitle="Atur keras suara notifikasi saat ada pesanan baru masuk di perangkat kasir ini."
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <section className="space-y-3 rounded-2xl border border-hairline bg-paper-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <HardDrive
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      backendMode === 'supabase' ? 'text-verdant-green' : 'text-ember-orange'
                    }`}
                  />
                  <div>
                    <h2 className="text-base font-semibold text-graphite">
                      Mode Penyimpanan Aktif
                    </h2>
                    <p className="mt-0.5 text-xs text-[#595959]">
                      {backendMode === 'supabase'
                        ? 'Data katalog, anggota, dan pesanan tersinkron langsung ke layanan cloud.'
                        : 'Aplikasi berjalan pada penyimpanan lokal browser untuk simulasi dan uji coba.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    backendMode === 'supabase'
                      ? 'border-[#b7ebc8] bg-[#eaf9ef] text-verdant-green'
                      : 'border-[#f5dca8] bg-[#fff6e5] text-[#945300]'
                  }`}
                >
                  {backendMode === 'supabase' ? 'Supabase Cloud' : 'Simulasi Lokal'}
                </span>
              </div>
            </section>

            <section
              aria-label="Ringkasan Data Tersimpan"
              className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5"
            >
              <div>
                <h2 className="text-base font-semibold text-graphite">Ringkasan Data Tersimpan</h2>
                <p className="mt-0.5 text-xs text-[#595959]">
                  Jumlah entri aktif yang saat ini tersimpan di sistem.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {recordSummary.map((item) => (
                  <div
                    key={item.label}
                    className="flex flex-col justify-between rounded-xl bg-fog px-4 py-3 last:col-span-2"
                  >
                    <span className="text-xs font-semibold text-[#595959]">{item.label}</span>
                    <span className="mt-1 text-xl font-semibold text-graphite tabular-nums">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <DatabaseCleanupPanel />
        </div>
      )}
    </div>
  );
}
