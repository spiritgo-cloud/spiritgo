import React, { useEffect, useState } from 'react';
import { Clock, HardDrive, RotateCcw, Save, Store, ToggleRight } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import {
  PICKUP_EXPIRY_HOUR_OPTIONS,
  deriveFallbackCheckoutTimes,
  minutesToPickupHours,
  normalizeTime24,
  pickupHoursToMinutes,
  time24ToMinutes,
  validateAdminWaNumber,
} from '../../utils/formatters';
import { isAdminOnlyRole } from '../../utils/permissions';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';
import { DatabaseCleanupPanel } from './DatabaseCleanupPanel';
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
    activityLogs,
    waOutbox,
    saveSettings,
    notify,
  } = useSpiritGo();
  const canAccessDatabase = isAdminOnlyRole(user?.role);
  const [subTab, setSubTab] = useState<'store' | 'whatsapp' | 'database'>('store');
  const [storeName, setStoreName] = useState(settings.store_name);
  const [waNumber, setWaNumber] = useState(settings.admin_wa_number);
  const [expiryHours, setExpiryHours] = useState(() =>
    minutesToPickupHours(settings.pickup_expiry_minutes),
  );
  const initialOpeningTime = normalizeTime24(settings.opening_time, '08:00');
  const initialClosingTime = normalizeTime24(settings.closing_time, '17:00');
  const initialFallbackCheckout = deriveFallbackCheckoutTimes(
    initialOpeningTime,
    initialClosingTime,
  );
  const [openingTime, setOpeningTime] = useState(initialOpeningTime);
  const [closingTime, setClosingTime] = useState(initialClosingTime);
  const [checkoutStartTime, setCheckoutStartTime] = useState(() =>
    settings.checkout_start_time
      ? normalizeTime24(settings.checkout_start_time, initialFallbackCheckout.startHhmm)
      : initialFallbackCheckout.startHhmm,
  );
  const [checkoutEndTime, setCheckoutEndTime] = useState(() =>
    settings.checkout_end_time
      ? normalizeTime24(settings.checkout_end_time, initialFallbackCheckout.endHhmm)
      : initialFallbackCheckout.endHhmm,
  );
  const [isOpen, setIsOpen] = useState(settings.is_preorder_open);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const nextOpen = normalizeTime24(settings.opening_time, '08:00');
    const nextClose = normalizeTime24(settings.closing_time, '17:00');
    const nextFallbackCheckout = deriveFallbackCheckoutTimes(nextOpen, nextClose);
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setExpiryHours(minutesToPickupHours(settings.pickup_expiry_minutes));
    setOpeningTime(nextOpen);
    setClosingTime(nextClose);
    setCheckoutStartTime(
      settings.checkout_start_time
        ? normalizeTime24(settings.checkout_start_time, nextFallbackCheckout.startHhmm)
        : nextFallbackCheckout.startHhmm,
    );
    setCheckoutEndTime(
      settings.checkout_end_time
        ? normalizeTime24(settings.checkout_end_time, nextFallbackCheckout.endHhmm)
        : nextFallbackCheckout.endHhmm,
    );
    setIsOpen(settings.is_preorder_open);
  }, [settings]);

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

  const savedOpeningTime = normalizeTime24(settings.opening_time, '08:00');
  const savedClosingTime = normalizeTime24(settings.closing_time, '17:00');
  const savedFallbackCheckout = deriveFallbackCheckoutTimes(savedOpeningTime, savedClosingTime);
  const savedCheckoutStartTime = settings.checkout_start_time
    ? normalizeTime24(settings.checkout_start_time, savedFallbackCheckout.startHhmm)
    : savedFallbackCheckout.startHhmm;
  const savedCheckoutEndTime = settings.checkout_end_time
    ? normalizeTime24(settings.checkout_end_time, savedFallbackCheckout.endHhmm)
    : savedFallbackCheckout.endHhmm;
  const savedExpiryHours = minutesToPickupHours(settings.pickup_expiry_minutes);

  const hasUnsavedChanges =
    storeName.trim() !== settings.store_name.trim() ||
    waNumber.trim() !== settings.admin_wa_number.trim() ||
    expiryHours !== savedExpiryHours ||
    openingTime !== savedOpeningTime ||
    closingTime !== savedClosingTime ||
    checkoutStartTime !== savedCheckoutStartTime ||
    checkoutEndTime !== savedCheckoutEndTime ||
    isOpen !== settings.is_preorder_open;

  function handleResetForm() {
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setExpiryHours(savedExpiryHours);
    setOpeningTime(savedOpeningTime);
    setClosingTime(savedClosingTime);
    setCheckoutStartTime(savedCheckoutStartTime);
    setCheckoutEndTime(savedCheckoutEndTime);
    setIsOpen(settings.is_preorder_open);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const cleanStoreName = storeName.trim();
    if (cleanStoreName.length < 2) {
      notify('error', 'Nama koperasi / toko minimal 2 karakter dan tidak boleh kosong.');
      return;
    }
    const waCheck = validateAdminWaNumber(waNumber);
    if (!waCheck.valid) {
      notify('error', waCheck.error || 'Nomor WhatsApp Admin Kasir tidak valid.');
      return;
    }
    if (time24ToMinutes(closingTime) - time24ToMinutes(openingTime) < 60) {
      notify('error', 'Jam tutup operasional minimal 1 jam setelah jam buka.');
      return;
    }
    if (time24ToMinutes(checkoutEndTime) - time24ToMinutes(checkoutStartTime) < 30) {
      notify('error', 'Jam akhir checkout minimal 30 menit setelah jam mulai checkout.');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        store_name: cleanStoreName,
        admin_wa_number: waCheck.normalized,
        pickup_expiry_minutes: pickupHoursToMinutes(expiryHours),
        opening_time: openingTime,
        closing_time: closingTime,
        checkout_start_time: checkoutStartTime,
        checkout_end_time: checkoutEndTime,
        is_preorder_open: isOpen,
      });
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSaving(false);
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

              <div className="space-y-4">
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
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Time24Picker
                    idPrefix="st-checkout-start"
                    label="Jam Mulai Checkout (WITA, 24 Jam)"
                    value={checkoutStartTime}
                    onChange={setCheckoutStartTime}
                  />
                  <Time24Picker
                    idPrefix="st-checkout-end"
                    label="Jam Akhir Checkout (WITA, 24 Jam)"
                    value={checkoutEndTime}
                    onChange={setCheckoutEndTime}
                  />
                </div>
                <p className="rounded-xl bg-fog px-3.5 py-2 text-xs text-[#595959] tabular-nums">
                  Jadwal Checkout aktif:{' '}
                  <strong className="font-semibold text-graphite">
                    {checkoutStartTime}–{checkoutEndTime} WITA
                  </strong>
                  . Pesanan yang dibuat sebelum jam buka mulai dihitung batas pengambilannya sejak{' '}
                  <strong className="font-semibold text-graphite">{openingTime} WITA</strong>.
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              {hasUnsavedChanges ? (
                <span className="rounded-lg border border-[#f5dca8] bg-[#fff6e5] px-3 py-1.5 text-xs font-semibold text-[#945300]">
                  Ada perubahan belum disimpan
                </span>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {hasUnsavedChanges && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleResetForm}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-hairline bg-paper-white px-4 py-2.5 text-sm font-semibold text-graphite transition-colors hover:bg-fog disabled:opacity-60"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-graphite px-6 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                </button>
              </div>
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

          <DatabaseCleanupPanel />
        </div>
      )}
    </div>
  );
}
