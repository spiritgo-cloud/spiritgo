import React, { useEffect, useState } from 'react';
import {
  Clock,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  RotateCcw,
  Save,
  Store,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import {
  PICKUP_EXPIRY_HOUR_OPTIONS,
  minutesToPickupHours,
  normalizeTime24,
  pickupHoursToMinutes,
  validateCheckoutWindow,
} from '../../utils/formatters';
import { isAdminOnlyRole } from '../../utils/permissions';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';
import { WhatsAppBotPanel } from './WhatsAppBotPanel';

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function Time24Picker({
  idPrefix,
  label,
  value,
  onChange,
}: {
  idPrefix: string;
  label: string;
  value: string;
  onChange: (nextHhmm: string) => void;
}) {
  const normalized = normalizeTime24(value, '08:00');
  const [hh, mm] = normalized.split(':');

  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-graphite">{label}</span>
      <div className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-fog px-3">
        <select
          id={`${idPrefix}-hh`}
          aria-label={`${label} (Jam 24h)`}
          value={hh}
          onChange={(e) => onChange(`${e.target.value}:${mm}`)}
          className="flex-1 bg-transparent py-2 text-center text-sm font-semibold text-graphite tabular-nums focus:outline-none"
        >
          {HOURS_24.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="text-sm font-semibold text-graphite">:</span>
        <select
          id={`${idPrefix}-mm`}
          aria-label={`${label} (Menit)`}
          value={mm}
          onChange={(e) => onChange(`${hh}:${e.target.value}`)}
          className="flex-1 bg-transparent py-2 text-center text-sm font-semibold text-graphite tabular-nums focus:outline-none"
        >
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <span className="rounded-lg bg-paper-white px-2.5 py-1 text-[11px] font-semibold text-[#595959]">
          WITA
        </span>
      </div>
    </div>
  );
}

export function SettingsView() {
  const {
    user,
    settings,
    backendMode,
    categories,
    products,
    users,
    orders,
    stockImports,
    saveSettings,
    clearTransactionsOnly,
    clearCatalogAndOrders,
    resetDemo,
    notify,
  } = useSpiritGo();
  const canAccessDatabase = isAdminOnlyRole(user?.role);
  const [subTab, setSubTab] = useState<'store' | 'whatsapp' | 'database'>('store');
  const [confirmClearTx, setConfirmClearTx] = useState(false);
  const [txPassword, setTxPassword] = useState('');
  const [showTxPass, setShowTxPass] = useState(false);
  const [clearingTx, setClearingTx] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearAllPhrase, setClearAllPhrase] = useState('');
  const [clearingAll, setClearingAll] = useState(false);
  const [storeName, setStoreName] = useState(settings.store_name);
  const [waNumber, setWaNumber] = useState(settings.admin_wa_number);
  const [expiryHours, setExpiryHours] = useState(() =>
    minutesToPickupHours(settings.pickup_expiry_minutes),
  );
  const [openingTime, setOpeningTime] = useState(normalizeTime24(settings.opening_time, '08:00'));
  const [closingTime, setClosingTime] = useState(normalizeTime24(settings.closing_time, '17:00'));
  const [isOpen, setIsOpen] = useState(settings.is_preorder_open);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setExpiryHours(minutesToPickupHours(settings.pickup_expiry_minutes));
    setOpeningTime(normalizeTime24(settings.opening_time, '08:00'));
    setClosingTime(normalizeTime24(settings.closing_time, '17:00'));
    setIsOpen(settings.is_preorder_open);
  }, [settings]);

  useEffect(() => {
    if (!canAccessDatabase && subTab === 'database') {
      setSubTab('store');
    }
  }, [canAccessDatabase, subTab]);

  const previewWindow = validateCheckoutWindow({
    is_preorder_open: isOpen,
    opening_time: openingTime,
    closing_time: closingTime,
  });

  const recordSummary = [
    { label: 'Kategori', count: categories.length },
    { label: 'Produk', count: products.length },
    { label: 'Anggota', count: users.length },
    { label: 'Pesanan', count: orders.length },
    { label: 'Riwayat Import POS', count: stockImports.length },
  ];

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const [oh, om] = openingTime.split(':').map(Number);
    const [ch, cm] = closingTime.split(':').map(Number);
    if (ch * 60 + cm - (oh * 60 + om) < 60) {
      notify('error', 'Jam tutup operasional minimal 1 jam setelah jam buka.');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        store_name: storeName.trim(),
        admin_wa_number: waNumber.trim(),
        pickup_expiry_minutes: pickupHoursToMinutes(expiryHours),
        opening_time: openingTime,
        closing_time: closingTime,
        is_preorder_open: isOpen,
      });
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearTransactionsOnly(e: React.FormEvent) {
    e.preventDefault();
    if (!txPassword) {
      notify('error', 'Masukkan password admin terlebih dahulu.');
      return;
    }
    setClearingTx(true);
    try {
      await clearTransactionsOnly(txPassword);
      setConfirmClearTx(false);
      setTxPassword('');
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal menghapus transaksi pesanan.');
    } finally {
      setClearingTx(false);
    }
  }

  async function handleClearAllData() {
    setClearingAll(true);
    try {
      await clearCatalogAndOrders();
      setConfirmClearAll(false);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengosongkan data.');
    } finally {
      setClearingAll(false);
    }
  }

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
          <form onSubmit={handleSave} className="space-y-4 lg:col-span-7">
            <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
              <div className="flex items-start gap-2.5">
                <Store className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
                <div>
                  <h2 className="text-base font-semibold text-graphite">
                    Identitas &amp; Kontak WhatsApp
                  </h2>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    Nama resmi koperasi dan nomor WhatsApp admin kasir untuk tujuan pesan checkout
                    anggota.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="st-name"
                    className="mb-1.5 block text-xs font-semibold text-graphite"
                  >
                    Nama Koperasi / Toko
                  </label>
                  <input
                    id="st-name"
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="st-wa"
                    className="mb-1.5 block text-xs font-semibold text-graphite"
                  >
                    Nomor WhatsApp Admin Kasir (Tujuan Notifikasi Checkout)
                  </label>
                  <input
                    id="st-wa"
                    type="text"
                    required
                    value={waNumber}
                    onChange={(e) => setWaNumber(e.target.value)}
                    placeholder="6287771998277"
                    className="min-h-[42px] w-full rounded-lg bg-fog px-4 text-sm text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
                  />
                </div>
              </div>
            </section>

            <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
                <div>
                  <h2 className="text-base font-semibold text-graphite">
                    Jam Operasional WITA &amp; Batas Pengambilan
                  </h2>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    Tentukan jendela waktu operasional koperasi (zona WITA) dan durasi tunggu
                    pengambilan pesanan.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Time24Picker
                    idPrefix="st-open"
                    label="Jam Buka Operasional (WITA, 24 Jam)"
                    value={openingTime}
                    onChange={setOpeningTime}
                  />
                  <Time24Picker
                    idPrefix="st-close"
                    label="Jam Tutup Operasional (WITA, 24 Jam)"
                    value={closingTime}
                    onChange={setClosingTime}
                  />
                </div>
                <p className="rounded-xl bg-fog px-3.5 py-2 text-xs text-[#595959] tabular-nums">
                  Aturan checkout aktif:{' '}
                  <strong className="font-semibold text-graphite">
                    {previewWindow.earliestHhmm}–{previewWindow.latestHhmm} WITA
                  </strong>{' '}
                  (paling cepat 1 jam sebelum buka, paling lambat 30 menit sebelum tutup).
                </p>

                <div>
                  <label
                    htmlFor="st-exp"
                    className="mb-1.5 block text-xs font-semibold text-graphite"
                  >
                    Batas Waktu Pengambilan (Jam)
                  </label>
                  <select
                    id="st-exp"
                    value={expiryHours}
                    onChange={(e) => setExpiryHours(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
                  >
                    {PICKUP_EXPIRY_HOUR_OPTIONS.map((hour) => (
                      <option key={hour} value={hour}>
                        {hour} Jam
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            <section className="space-y-3 rounded-2xl border border-hairline bg-paper-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ToggleRight
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      isOpen ? 'text-verdant-green' : 'text-[#737373]'
                    }`}
                  />
                  <div>
                    <h2 className="text-base font-semibold text-graphite">
                      Status Layanan Pre-Order
                    </h2>
                    <p className="mt-0.5 text-xs text-[#595959]">
                      Jika dimatikan, anggota sementara tidak bisa menekan tombol Checkout.
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    isOpen
                      ? 'bg-[#eaf9ef] text-verdant-green'
                      : 'border border-hairline bg-fog text-[#737373]'
                  }`}
                >
                  {isOpen ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>

              <label
                htmlFor="st-preorder"
                className="flex cursor-pointer items-center justify-between rounded-xl bg-fog px-4 py-3"
              >
                <span className="text-xs font-semibold text-graphite">
                  Izinkan anggota membuat pesanan baru (Pre-Order)
                </span>
                <input
                  id="st-preorder"
                  type="checkbox"
                  aria-label="Status Layanan Pre-Order"
                  checked={isOpen}
                  onChange={(e) => setIsOpen(e.target.checked)}
                  className="h-5 w-5 accent-verdant-green"
                />
              </label>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-graphite px-6 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            </div>
          </form>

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

          <section className="space-y-4 rounded-2xl bg-fog p-6 lg:col-span-7">
            <div className="flex items-center gap-2.5">
              <Database className="h-5 w-5 text-ember-orange" />
              <h2 className="text-base font-semibold text-graphite">Pemeliharaan Data Toko</h2>
            </div>

            <div className="space-y-3 rounded-xl border border-hairline bg-paper-white p-4 text-xs">
              <div>
                <p className="font-semibold text-graphite">Hapus Transaksi Pesanan Saja</p>
                <p className="mt-1 leading-relaxed text-[#595959]">
                  Menghapus seluruh daftar transaksi pesanan. Stok barang dari pesanan yang masih
                  aktif otomatis dikembalikan, sedangkan katalog barang, foto, akun, dan nomor urut
                  order tetap berlanjut aman.
                </p>
              </div>

              {confirmClearTx ? (
                <form
                  onSubmit={handleClearTransactionsOnly}
                  className="space-y-3 rounded-xl border border-hairline bg-fog p-4"
                >
                  <label htmlFor="clear-tx-password" className="block font-semibold text-[#945300]">
                    Masukkan Password Admin untuk Konfirmasi:
                  </label>
                  <div className="relative">
                    <input
                      id="clear-tx-password"
                      type={showTxPass ? 'text' : 'password'}
                      required
                      value={txPassword}
                      onChange={(e) => setTxPassword(e.target.value)}
                      placeholder="Masukkan password admin Anda"
                      className="min-h-[40px] w-full rounded-lg border border-hairline bg-paper-white px-3.5 py-2 pr-10 text-xs font-semibold text-graphite focus:border-ember-orange focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTxPass((v) => !v)}
                      aria-label={showTxPass ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#595959] hover:bg-fog"
                    >
                      {showTxPass ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={clearingTx || !txPassword}
                      className="min-h-[40px] rounded-lg bg-ember-orange px-4 py-2 font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-50"
                    >
                      {clearingTx ? 'Menghapus...' : 'Ya, Hapus Transaksi Pesanan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearTx(false);
                        setTxPassword('');
                        setShowTxPass(false);
                      }}
                      className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-4 py-2 font-semibold text-graphite transition-colors hover:bg-fog"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTxPassword('');
                    setShowTxPass(false);
                    setConfirmClearTx(true);
                  }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-fog px-4 py-2 text-xs font-semibold text-[#945300] transition-colors hover:bg-[#fff6e5]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Hapus Transaksi Pesanan Saja</span>
                </button>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-hairline bg-paper-white p-4 text-xs">
              <p className="leading-relaxed text-[#595959]">
                Atau gunakan opsi di bawah ini jika ingin mengosongkan seluruh transaksi pesanan,
                riwayat import POS, sekaligus seluruh daftar barang di katalog.
              </p>

              {confirmClearAll ? (
                <div className="space-y-3 rounded-xl border border-[#f5c2c7] bg-paper-white p-4 text-xs">
                  <p className="font-semibold text-alert-red">
                    Tindakan ini akan menghapus permanen seluruh pesanan, riwayat import POS, dan
                    data barang. Ketik <code className="font-mono">HAPUS SEMUA</code> untuk
                    melanjutkan:
                  </p>
                  <input
                    type="text"
                    value={clearAllPhrase}
                    onChange={(e) => setClearAllPhrase(e.target.value)}
                    placeholder="Ketik HAPUS SEMUA"
                    className="min-h-[40px] w-full rounded-lg border border-[#f5c2c7] bg-fog px-3.5 py-2 text-xs font-semibold text-graphite uppercase focus:border-alert-red focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        clearingAll || clearAllPhrase.trim().toUpperCase() !== 'HAPUS SEMUA'
                      }
                      onClick={async () => {
                        await handleClearAllData();
                        setClearAllPhrase('');
                      }}
                      className="min-h-[40px] rounded-lg bg-alert-red px-4 py-2 font-semibold text-paper-white transition-opacity hover:opacity-95 disabled:opacity-50"
                    >
                      {clearingAll ? 'Mengosongkan...' : 'Ya, Kosongkan Semua'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearAll(false);
                        setClearAllPhrase('');
                      }}
                      className="min-h-[40px] rounded-lg border border-hairline bg-fog px-4 py-2 font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setClearAllPhrase('');
                    setConfirmClearAll(true);
                  }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-white px-4 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Kosongkan Semua Transaksi &amp; Data Barang</span>
                </button>
              )}
            </div>

            {backendMode === 'simulation' && (
              <button
                type="button"
                onClick={() => void resetDemo(true)}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-white px-4 py-2 text-xs font-semibold text-[#595959] transition-colors hover:text-graphite"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Muat Contoh Data Simulasi (Demo)</span>
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
