import React, { useEffect, useState } from 'react';
import { Clock, Lock, RotateCcw, Save, SlidersHorizontal, Store, ToggleRight } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { PosPriceRoundingStep, StockDisplayMode, StoreSettings } from '../../types/spiritgo';
import {
  PICKUP_EXPIRY_MINUTE_OPTIONS,
  WITA_DAY_OPTIONS,
  deriveFallbackCheckoutTimes,
  formatPickupDurationLabel,
  normalizeLowStockThreshold,
  normalizeMinPromoDiscountPercent,
  normalizeOperatingDays,
  normalizePickupExpiryMinutes,
  normalizePosRoundingStep,
  normalizeTime24,
  time24ToMinutes,
  validateAdminWaNumber,
} from '../../utils/formatters';
import { isAdminOnlyRole } from '../../utils/permissions';
import { WaPhoneInput } from '../common/WaPhoneInput';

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
      <div className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-fog px-3">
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
        <span className="rounded-lg bg-paper-white px-2.5 py-1 text-xs font-semibold text-[#595959]">
          WITA
        </span>
      </div>
    </div>
  );
}

function AdminLockedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-hairline bg-fog px-2 py-0.5 text-xs font-semibold text-[#595959]">
      <Lock className="h-3 w-3" />
      <span>Khusus Admin</span>
    </span>
  );
}

const PICKUP_EXPIRY_PRESET_SET = new Set<number>(PICKUP_EXPIRY_MINUTE_OPTIONS);

function isPresetExpiryMinutes(minutes: number): boolean {
  return PICKUP_EXPIRY_PRESET_SET.has(minutes);
}

export function StoreSettingsFormPanel() {
  const { user, settings, saveSettings, notify } = useSpiritGo();
  const isAdmin = isAdminOnlyRole(user?.role);

  const savedOpeningTime = normalizeTime24(settings.opening_time, '08:00');
  const savedClosingTime = normalizeTime24(settings.closing_time, '17:00');
  const savedFallbackCheckout = deriveFallbackCheckoutTimes(savedOpeningTime, savedClosingTime);
  const savedCheckoutStartTime = settings.checkout_start_time
    ? normalizeTime24(settings.checkout_start_time, savedFallbackCheckout.startHhmm)
    : savedFallbackCheckout.startHhmm;
  const savedCheckoutEndTime = settings.checkout_end_time
    ? normalizeTime24(settings.checkout_end_time, savedFallbackCheckout.endHhmm)
    : savedFallbackCheckout.endHhmm;
  const savedExpiryMinutes = normalizePickupExpiryMinutes(settings.pickup_expiry_minutes);
  const savedOperatingDays = normalizeOperatingDays(settings.operating_days);
  const savedHolidayMessage = settings.holiday_message ?? '';
  const savedClosedMessage = settings.preorder_closed_message ?? '';
  const savedAnnouncement = settings.store_announcement ?? '';
  const savedMaxActiveOrders = Math.max(0, settings.max_active_orders_per_member ?? 0);
  const savedMinOrderAmount = Math.max(0, settings.min_order_amount ?? 0);
  const savedLowStockThreshold = normalizeLowStockThreshold(settings.low_stock_threshold);
  const savedPosMargin = Math.max(0, Math.min(500, settings.pos_default_cost_margin_percent ?? 0));
  const savedPosPreserve = settings.pos_preserve_existing_price ?? true;
  const savedPosRounding = normalizePosRoundingStep(settings.pos_price_rounding_step);
  const savedMinPromoPct = normalizeMinPromoDiscountPercent(settings.min_promo_discount_percent);
  const savedStockMode: StockDisplayMode =
    settings.stock_display_mode === 'safe_status' ? 'safe_status' : 'exact';
  const savedPickupLoc = settings.pickup_location_note ?? 'Loket Koperasi';
  const savedOriginUrl = settings.webapp_origin_url ?? 'https://spiritgo.my.id';

  const [storeName, setStoreName] = useState(settings.store_name);
  const [waNumber, setWaNumber] = useState(settings.admin_wa_number);
  const [originUrl, setOriginUrl] = useState(savedOriginUrl);
  const [pickupLocationNote, setPickupLocationNote] = useState(savedPickupLoc);

  const [operatingDays, setOperatingDays] = useState<number[]>(savedOperatingDays);
  const [holidayMessage, setHolidayMessage] = useState(savedHolidayMessage);
  const [openingTime, setOpeningTime] = useState(savedOpeningTime);
  const [closingTime, setClosingTime] = useState(savedClosingTime);
  const [checkoutStartTime, setCheckoutStartTime] = useState(savedCheckoutStartTime);
  const [checkoutEndTime, setCheckoutEndTime] = useState(savedCheckoutEndTime);
  const [expiryMode, setExpiryMode] = useState<'preset' | 'custom'>(() =>
    isPresetExpiryMinutes(savedExpiryMinutes) ? 'preset' : 'custom',
  );
  const [expiryMinutes, setExpiryMinutes] = useState(savedExpiryMinutes);
  const [customExpiryInput, setCustomExpiryInput] = useState(String(savedExpiryMinutes));

  const [isOpen, setIsOpen] = useState(settings.is_preorder_open);
  const [closedMessage, setClosedMessage] = useState(savedClosedMessage);
  const [announcement, setAnnouncement] = useState(savedAnnouncement);
  const [maxActiveOrdersInput, setMaxActiveOrdersInput] = useState(String(savedMaxActiveOrders));
  const [minOrderAmountInput, setMinOrderAmountInput] = useState(String(savedMinOrderAmount));

  const [lowStockThresholdInput, setLowStockThresholdInput] = useState(
    String(savedLowStockThreshold),
  );
  const [stockDisplayMode, setStockDisplayMode] = useState<StockDisplayMode>(savedStockMode);
  const [minPromoDiscountPctInput, setMinPromoDiscountPctInput] = useState(
    String(savedMinPromoPct),
  );
  const [posMarginPercentInput, setPosMarginPercentInput] = useState(String(savedPosMargin));
  const [posPreservePrice, setPosPreservePrice] = useState(savedPosPreserve);
  const [posRoundingStep, setPosRoundingStep] = useState<PosPriceRoundingStep>(savedPosRounding);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setOriginUrl(savedOriginUrl);
    setPickupLocationNote(savedPickupLoc);
    setOperatingDays(savedOperatingDays);
    setHolidayMessage(savedHolidayMessage);
    setOpeningTime(savedOpeningTime);
    setClosingTime(savedClosingTime);
    setCheckoutStartTime(savedCheckoutStartTime);
    setCheckoutEndTime(savedCheckoutEndTime);
    setExpiryMode(isPresetExpiryMinutes(savedExpiryMinutes) ? 'preset' : 'custom');
    setExpiryMinutes(savedExpiryMinutes);
    setCustomExpiryInput(String(savedExpiryMinutes));
    setIsOpen(settings.is_preorder_open);
    setClosedMessage(savedClosedMessage);
    setAnnouncement(savedAnnouncement);
    setMaxActiveOrdersInput(String(savedMaxActiveOrders));
    setMinOrderAmountInput(String(savedMinOrderAmount));
    setLowStockThresholdInput(String(savedLowStockThreshold));
    setStockDisplayMode(savedStockMode);
    setMinPromoDiscountPctInput(String(savedMinPromoPct));
    setPosMarginPercentInput(String(savedPosMargin));
    setPosPreservePrice(savedPosPreserve);
    setPosRoundingStep(savedPosRounding);
  }, [
    settings,
    savedOriginUrl,
    savedPickupLoc,
    savedHolidayMessage,
    savedOpeningTime,
    savedClosingTime,
    savedCheckoutStartTime,
    savedCheckoutEndTime,
    savedExpiryMinutes,
    savedClosedMessage,
    savedAnnouncement,
    savedMaxActiveOrders,
    savedMinOrderAmount,
    savedLowStockThreshold,
    savedStockMode,
    savedMinPromoPct,
    savedPosMargin,
    savedPosPreserve,
    savedPosRounding,
    savedOperatingDays.join(','),
  ]);

  const parsedMaxActiveOrders = Math.max(0, Math.floor(Number(maxActiveOrdersInput) || 0));
  const parsedMinOrderAmount = Math.max(0, Math.floor(Number(minOrderAmountInput) || 0));
  const parsedLowStockThreshold = normalizeLowStockThreshold(lowStockThresholdInput);
  const parsedMinPromoDiscountPct = normalizeMinPromoDiscountPercent(minPromoDiscountPctInput);
  const parsedPosMarginPercent = Math.max(
    0,
    Math.min(500, Math.round(Number(posMarginPercentInput) || 0)),
  );

  const trimmedCustomExpiry = customExpiryInput.trim();
  const parsedCustomExpiryRaw = /^\d+$/.test(trimmedCustomExpiry)
    ? Number(trimmedCustomExpiry)
    : NaN;
  const effectiveExpiryMinutes =
    expiryMode === 'custom'
      ? Number.isInteger(parsedCustomExpiryRaw) &&
        parsedCustomExpiryRaw >= 5 &&
        parsedCustomExpiryRaw <= 720
        ? parsedCustomExpiryRaw
        : null
      : expiryMinutes;

  const hasUnsavedChanges =
    (isAdmin &&
      (storeName.trim() !== settings.store_name.trim() ||
        waNumber.trim() !== settings.admin_wa_number.trim() ||
        originUrl.trim().replace(/\/+$/, '') !== savedOriginUrl)) ||
    pickupLocationNote.trim() !== savedPickupLoc.trim() ||
    JSON.stringify(operatingDays) !== JSON.stringify(savedOperatingDays) ||
    holidayMessage.trim() !== savedHolidayMessage.trim() ||
    openingTime !== savedOpeningTime ||
    closingTime !== savedClosingTime ||
    checkoutStartTime !== savedCheckoutStartTime ||
    checkoutEndTime !== savedCheckoutEndTime ||
    effectiveExpiryMinutes === null ||
    effectiveExpiryMinutes !== savedExpiryMinutes ||
    isOpen !== settings.is_preorder_open ||
    closedMessage.trim() !== savedClosedMessage.trim() ||
    announcement.trim() !== savedAnnouncement.trim() ||
    parsedMaxActiveOrders !== savedMaxActiveOrders ||
    parsedMinOrderAmount !== savedMinOrderAmount ||
    parsedLowStockThreshold !== savedLowStockThreshold ||
    stockDisplayMode !== savedStockMode ||
    parsedMinPromoDiscountPct !== savedMinPromoPct ||
    parsedPosMarginPercent !== savedPosMargin ||
    posPreservePrice !== savedPosPreserve ||
    posRoundingStep !== savedPosRounding;

  function handleResetForm() {
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setOriginUrl(savedOriginUrl);
    setPickupLocationNote(savedPickupLoc);
    setOperatingDays(savedOperatingDays);
    setHolidayMessage(savedHolidayMessage);
    setOpeningTime(savedOpeningTime);
    setClosingTime(savedClosingTime);
    setCheckoutStartTime(savedCheckoutStartTime);
    setCheckoutEndTime(savedCheckoutEndTime);
    setExpiryMode(isPresetExpiryMinutes(savedExpiryMinutes) ? 'preset' : 'custom');
    setExpiryMinutes(savedExpiryMinutes);
    setCustomExpiryInput(String(savedExpiryMinutes));
    setIsOpen(settings.is_preorder_open);
    setClosedMessage(savedClosedMessage);
    setAnnouncement(savedAnnouncement);
    setMaxActiveOrdersInput(String(savedMaxActiveOrders));
    setMinOrderAmountInput(String(savedMinOrderAmount));
    setLowStockThresholdInput(String(savedLowStockThreshold));
    setStockDisplayMode(savedStockMode);
    setMinPromoDiscountPctInput(String(savedMinPromoPct));
    setPosMarginPercentInput(String(savedPosMargin));
    setPosPreservePrice(savedPosPreserve);
    setPosRoundingStep(savedPosRounding);
  }

  function toggleOperatingDay(dow: number) {
    setOperatingDays((prev) => {
      if (prev.includes(dow)) {
        const next = prev.filter((d) => d !== dow);
        if (next.length === 0) {
          notify('error', 'Minimal pilih 1 hari operasional dalam seminggu.');
          return prev;
        }
        return normalizeOperatingDays(next);
      }
      return normalizeOperatingDays([...prev, dow]);
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();

    if (isAdmin) {
      if (storeName.trim().length < 2) {
        notify('error', 'Nama koperasi / toko minimal 2 karakter dan tidak boleh kosong.');
        return;
      }
      const waCheck = validateAdminWaNumber(waNumber);
      if (!waCheck.valid) {
        notify('error', waCheck.error || 'Nomor WhatsApp Admin Kasir tidak valid.');
        return;
      }
      const cleanOrigin = originUrl.trim().replace(/\/+$/, '');
      if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(cleanOrigin)) {
        notify('error', 'URL Domain WebApp harus diawali http:// atau https:// dan valid.');
        return;
      }
    }

    if (time24ToMinutes(closingTime) - time24ToMinutes(openingTime) < 60) {
      notify('error', 'Jam tutup operasional minimal 1 jam setelah jam buka.');
      return;
    }
    if (time24ToMinutes(checkoutEndTime) - time24ToMinutes(checkoutStartTime) < 30) {
      notify('error', 'Jam akhir checkout minimal 30 menit setelah jam mulai checkout.');
      return;
    }
    if (effectiveExpiryMinutes === null) {
      notify('error', 'Batas waktu pengambilan kustom harus antara 5 hingga 720 menit.');
      return;
    }

    const patch: Partial<StoreSettings> = {
      pickup_location_note: pickupLocationNote.trim() || 'Loket Koperasi',
      operating_days: operatingDays,
      holiday_message: holidayMessage.trim(),
      opening_time: openingTime,
      closing_time: closingTime,
      checkout_start_time: checkoutStartTime,
      checkout_end_time: checkoutEndTime,
      pickup_expiry_minutes: effectiveExpiryMinutes,
      is_preorder_open: isOpen,
      preorder_closed_message: closedMessage.trim(),
      store_announcement: announcement.trim(),
      max_active_orders_per_member: parsedMaxActiveOrders,
      min_order_amount: parsedMinOrderAmount,
      low_stock_threshold: parsedLowStockThreshold,
      stock_display_mode: stockDisplayMode,
      min_promo_discount_percent: parsedMinPromoDiscountPct,
      pos_default_cost_margin_percent: parsedPosMarginPercent,
      pos_preserve_existing_price: posPreservePrice,
      pos_price_rounding_step: posRoundingStep,
    };

    if (isAdmin) {
      const waCheck = validateAdminWaNumber(waNumber);
      patch.store_name = storeName.trim();
      patch.admin_wa_number = waCheck.normalized;
      patch.webapp_origin_url = originUrl.trim().replace(/\/+$/, '');
    }

    setSaving(true);
    try {
      await saveSettings(patch);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4 lg:col-span-7">
      {/* Kartu 1: Identitas, Kontak & Lokasi Loket */}
      <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
        <div className="flex items-start gap-2.5">
          <Store className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
          <div>
            <h2 className="text-base font-semibold text-graphite">
              Identitas, Kontak &amp; Loket Pengambilan
            </h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              Identitas toko dan nomor WA Admin Kasir (terkunci khusus Admin) serta info loket untuk
              anggota.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="st-name" className="text-xs font-semibold text-graphite">
                Nama Koperasi / Toko
              </label>
              {!isAdmin && <AdminLockedBadge />}
            </div>
            <input
              id="st-name"
              type="text"
              required
              disabled={!isAdmin}
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="st-wa" className="text-xs font-semibold text-graphite">
                  Nomor WhatsApp Admin Kasir
                </label>
                {!isAdmin && <AdminLockedBadge />}
              </div>
              <WaPhoneInput
                id="st-wa"
                required
                lockPrefix62
                disabled={!isAdmin}
                value={waNumber}
                onChange={setWaNumber}
                placeholder="6287771998277"
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 pr-20 text-sm text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="st-origin" className="text-xs font-semibold text-graphite">
                  URL Domain Web Kasir (WA)
                </label>
                {!isAdmin && <AdminLockedBadge />}
              </div>
              <input
                id="st-origin"
                type="url"
                required
                disabled={!isAdmin}
                value={originUrl}
                onChange={(e) => setOriginUrl(e.target.value)}
                placeholder="https://spiritgo.my.id"
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="st-pickup-loc"
              className="mb-1.5 block text-xs font-semibold text-graphite"
            >
              Lokasi Loket &amp; Info Pengambilan
            </label>
            <input
              id="st-pickup-loc"
              type="text"
              value={pickupLocationNote}
              onChange={(e) => setPickupLocationNote(e.target.value)}
              placeholder="Loket Koperasi Gedung A"
              className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Kartu 2: Hari Buka, Jam Operasional WITA & Batas Pengambilan */}
      <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
        <div className="flex items-start gap-2.5">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
          <div>
            <h2 className="text-base font-semibold text-graphite">
              Jam Operasional WITA &amp; Batas Pengambilan
            </h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              Tentukan hari buka, jendela waktu operasional, jam checkout, dan durasi tunggu
              pengambilan.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-graphite">
              Hari Operasional Mingguan (WITA)
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hari Operasional WITA">
              {WITA_DAY_OPTIONS.map((day) => {
                const active = operatingDays.includes(day.dow);
                return (
                  <button
                    key={day.dow}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleOperatingDay(day.dow)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-graphite text-paper-white'
                        : 'border border-hairline bg-fog text-[#595959] hover:text-graphite'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="st-exp" className="mb-1.5 block text-xs font-semibold text-graphite">
                Batas Waktu Pengambilan
              </label>
              <select
                id="st-exp"
                value={expiryMode === 'custom' ? 'custom' : String(expiryMinutes)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'custom') {
                    setExpiryMode('custom');
                    setCustomExpiryInput(String(expiryMinutes));
                    return;
                  }
                  const nextMinutes = normalizePickupExpiryMinutes(Number(val));
                  setExpiryMode('preset');
                  setExpiryMinutes(nextMinutes);
                  setCustomExpiryInput(String(nextMinutes));
                }}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              >
                {PICKUP_EXPIRY_MINUTE_OPTIONS.map((minutes) => (
                  <option key={minutes} value={String(minutes)}>
                    {formatPickupDurationLabel(minutes)}
                  </option>
                ))}
                <option value="custom">Kustom (atur menit)...</option>
              </select>
              {expiryMode === 'custom' && (
                <div className="mt-2 space-y-1">
                  <label
                    htmlFor="st-exp-custom"
                    className="block text-xs font-semibold text-[#595959]"
                  >
                    Durasi Kustom (5–720 menit)
                  </label>
                  <input
                    id="st-exp-custom"
                    type="number"
                    min={5}
                    max={720}
                    step={1}
                    value={customExpiryInput}
                    onChange={(e) => setCustomExpiryInput(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
                    placeholder="Contoh: 50"
                  />
                  <p className="text-xs text-[#737373] tabular-nums">
                    {effectiveExpiryMinutes !== null
                      ? `Setara ${formatPickupDurationLabel(effectiveExpiryMinutes)}`
                      : 'Masukkan angka bulat 5–720 menit.'}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="st-holiday-msg"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Pesan Saat Hari Libur (Opsional)
              </label>
              <input
                id="st-holiday-msg"
                type="text"
                value={holidayMessage}
                onChange={(e) => setHolidayMessage(e.target.value)}
                placeholder="Bawaan: Koperasi sedang libur hari ini..."
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Kartu 3: Status Layanan Pre-Order, Pengumuman & Kuota */}
      <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ToggleRight
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                isOpen ? 'text-verdant-green' : 'text-[#737373]'
              }`}
            />
            <div>
              <h2 className="text-base font-semibold text-graphite">
                Status Layanan Pre-Order &amp; Batas Checkout
              </h2>
              <p className="mt-0.5 text-xs text-[#595959]">
                Atur sakelar layanan, pengumuman katalog, serta kuota pesanan aktif per anggota.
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

        <div className="space-y-3">
          <div>
            <label
              htmlFor="st-closed-msg"
              className="mb-1.5 block text-xs font-semibold text-graphite"
            >
              Pesan Saat Pre-Order Ditutup Sementara (Opsional)
            </label>
            <input
              id="st-closed-msg"
              type="text"
              value={closedMessage}
              onChange={(e) => setClosedMessage(e.target.value)}
              placeholder="Contoh: Stock opname akhir bulan, buka kembali Senin."
              className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="st-announcement"
              className="mb-1.5 block text-xs font-semibold text-graphite"
            >
              Banner Pengumuman di Katalog Anggota (Opsional)
            </label>
            <input
              id="st-announcement"
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Kosongkan bila tidak ada pengumuman aktif."
              className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm text-graphite focus:border focus:border-ember-orange focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="st-max-orders"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Maks. Order Aktif / Anggota (0 = bebas)
              </label>
              <input
                id="st-max-orders"
                type="number"
                min={0}
                max={20}
                value={maxActiveOrdersInput}
                onChange={(e) => setMaxActiveOrdersInput(e.target.value)}
                onBlur={() => setMaxActiveOrdersInput(String(parsedMaxActiveOrders))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="st-min-amount"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Minimal Checkout (Rp, 0 = bebas)
              </label>
              <input
                id="st-min-amount"
                type="number"
                min={0}
                step={500}
                value={minOrderAmountInput}
                onChange={(e) => setMinOrderAmountInput(e.target.value)}
                onBlur={() => setMinOrderAmountInput(String(parsedMinOrderAmount))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Kartu 4: Katalog, Tampilan Stok & Kebijakan Default POS */}
      <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
        <div className="flex items-start gap-2.5">
          <SlidersHorizontal className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
          <div>
            <h2 className="text-base font-semibold text-graphite">
              Katalog, Tampilan Stok &amp; Default Import POS
            </h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              Samakan ambang peringatan stok menipis, mode stok anggota, promo Hemat %, dan bawaan
              import Excel POS.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="st-low-stock"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Ambang Batas Stok Menipis (Pcs)
              </label>
              <input
                id="st-low-stock"
                type="number"
                min={1}
                max={100}
                value={lowStockThresholdInput}
                onChange={(e) => setLowStockThresholdInput(e.target.value)}
                onBlur={() => setLowStockThresholdInput(String(parsedLowStockThreshold))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="st-min-promo"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Min. Diskon Label Hemat (%)
              </label>
              <input
                id="st-min-promo"
                type="number"
                min={1}
                max={90}
                value={minPromoDiscountPctInput}
                onChange={(e) => setMinPromoDiscountPctInput(e.target.value)}
                onBlur={() => setMinPromoDiscountPctInput(String(parsedMinPromoDiscountPct))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="st-stock-mode"
              className="mb-1.5 block text-xs font-semibold text-graphite"
            >
              Mode Tampilan Stok ke Anggota
            </label>
            <select
              id="st-stock-mode"
              value={stockDisplayMode}
              onChange={(e) => setStockDisplayMode(e.target.value as StockDisplayMode)}
              className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite focus:border focus:border-ember-orange focus:outline-none"
            >
              <option value="exact">Angka pasti (contoh: Stok 24 / Sisa 3)</option>
              <option value="safe_status">
                Status aman (&quot;Tersedia&quot;; angka hanya saat menipis)
              </option>
            </select>
          </div>

          <label
            htmlFor="st-pos-preserve"
            className="flex cursor-pointer items-center justify-between rounded-xl bg-fog px-4 py-3"
          >
            <span className="text-xs font-semibold text-graphite">
              Default Import POS: Pertahankan harga jual lama saat file pakai HPP
            </span>
            <input
              id="st-pos-preserve"
              type="checkbox"
              checked={posPreservePrice}
              onChange={(e) => setPosPreservePrice(e.target.checked)}
              className="h-5 w-5 accent-ember-orange"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="st-pos-margin"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Default Margin HPP POS (%)
              </label>
              <input
                id="st-pos-margin"
                type="number"
                min={0}
                max={500}
                value={posMarginPercentInput}
                onChange={(e) => setPosMarginPercentInput(e.target.value)}
                onBlur={() => setPosMarginPercentInput(String(parsedPosMarginPercent))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="st-pos-round"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Default Pembulatan Harga POS
              </label>
              <select
                id="st-pos-round"
                value={posRoundingStep}
                onChange={(e) => setPosRoundingStep(normalizePosRoundingStep(e.target.value))}
                className="min-h-[44px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              >
                <option value={0}>Tanpa pembulatan (Rp 1)</option>
                <option value={100}>Ke atas kelipatan Rp 100</option>
                <option value={500}>Ke atas kelipatan Rp 500</option>
                <option value={1000}>Ke atas kelipatan Rp 1.000</option>
              </select>
            </div>
          </div>
        </div>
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
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-hairline bg-paper-white px-4 py-2.5 text-sm font-semibold text-graphite transition-colors hover:bg-fog disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-graphite px-6 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
