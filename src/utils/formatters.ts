import {
  CartItem,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  PosPriceRoundingStep,
  Product,
  StockDisplayMode,
  StoreSettings,
  WaBridgeStatus,
  WaOutboxItem,
} from '../types/spiritgo';

export const ORDER_CODE_PREFIX = 'SPG-';
export const WITA_TIMEZONE = 'Asia/Makassar';

export const WITA_DAY_OPTIONS = [
  { dow: 1, short: 'Sen', full: 'Senin' },
  { dow: 2, short: 'Sel', full: 'Selasa' },
  { dow: 3, short: 'Rab', full: 'Rabu' },
  { dow: 4, short: 'Kam', full: 'Kamis' },
  { dow: 5, short: 'Jum', full: 'Jumat' },
  { dow: 6, short: 'Sab', full: 'Sabtu' },
  { dow: 0, short: 'Min', full: 'Minggu' },
] as const;

export const DEFAULT_OPERATING_DAYS: number[] = [1, 2, 3, 4, 5, 6, 0];

export function normalizeOperatingDays(days: unknown): number[] {
  if (!Array.isArray(days)) return [...DEFAULT_OPERATING_DAYS];
  const valid = new Set<number>();
  for (const item of days) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      valid.add(n);
    }
  }
  if (valid.size === 0) return [...DEFAULT_OPERATING_DAYS];
  return WITA_DAY_OPTIONS.map((d) => d.dow).filter((dow) => valid.has(dow));
}

export function getWitaDayOfWeek(nowMs: number = Date.now()): number {
  const { year, month, day } = getWitaDateParts(nowMs);
  const utcDay = Date.parse(`${year}-${month}-${day}T12:00:00Z`);
  return new Date(utcDay).getUTCDay();
}

export function normalizeLowStockThreshold(threshold: unknown): number {
  const n = Number(threshold);
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(100, Math.round(n)));
}

export function normalizeMinPromoDiscountPercent(pct: unknown): number {
  const n = Number(pct);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(90, Math.round(n)));
}

export function normalizePosRoundingStep(step: unknown): PosPriceRoundingStep {
  const n = Number(step);
  if (n === 100 || n === 500 || n === 1000) return n;
  return 0;
}

export function normalizeWaCooldownHours(hours: unknown): number {
  const n = Number(hours);
  if (n === 1 || n === 3 || n === 6 || n === 12 || n === 24) return n;
  return 6;
}

export function normalizeStoreSettings(
  raw: Partial<StoreSettings> | null | undefined,
): StoreSettings {
  const openingTime = normalizeTime24(raw?.opening_time, '08:00');
  const closingTime = normalizeTime24(raw?.closing_time, '17:00');
  const fallbackCheckout = deriveFallbackCheckoutTimes(openingTime, closingTime);
  const rawOrigin = (raw?.webapp_origin_url ?? 'https://spiritgo.my.id').trim();
  const safeOrigin = /^https?:\/\//i.test(rawOrigin)
    ? rawOrigin.replace(/\/+$/, '')
    : 'https://spiritgo.my.id';
  const rawPickupNote = (raw?.pickup_location_note ?? 'Loket Koperasi').trim();

  return {
    id: raw?.id ?? 1,
    store_name:
      (raw?.store_name ?? 'Koperasi Karyawan Spirit').trim() || 'Koperasi Karyawan Spirit',
    admin_wa_number: (raw?.admin_wa_number ?? '6287771998277').trim() || '6287771998277',
    pickup_expiry_minutes: normalizePickupExpiryMinutes(raw?.pickup_expiry_minutes),
    opening_time: openingTime,
    closing_time: closingTime,
    checkout_start_time: raw?.checkout_start_time
      ? normalizeTime24(raw.checkout_start_time, fallbackCheckout.startHhmm)
      : fallbackCheckout.startHhmm,
    checkout_end_time: raw?.checkout_end_time
      ? normalizeTime24(raw.checkout_end_time, fallbackCheckout.endHhmm)
      : fallbackCheckout.endHhmm,
    is_preorder_open: raw?.is_preorder_open ?? true,
    operating_days: normalizeOperatingDays(raw?.operating_days),
    holiday_message: (raw?.holiday_message ?? '').trim(),
    preorder_closed_message: (raw?.preorder_closed_message ?? '').trim(),
    store_announcement: (raw?.store_announcement ?? '').trim(),
    max_active_orders_per_member: Math.max(
      0,
      Math.floor(Number(raw?.max_active_orders_per_member ?? 0) || 0),
    ),
    min_order_amount: Math.max(0, Math.floor(Number(raw?.min_order_amount ?? 0) || 0)),
    low_stock_threshold: normalizeLowStockThreshold(raw?.low_stock_threshold),
    pos_default_cost_margin_percent: Math.max(
      0,
      Math.min(500, Math.round(Number(raw?.pos_default_cost_margin_percent ?? 0) || 0)),
    ),
    pos_preserve_existing_price: raw?.pos_preserve_existing_price ?? true,
    pos_price_rounding_step: normalizePosRoundingStep(raw?.pos_price_rounding_step),
    min_promo_discount_percent: normalizeMinPromoDiscountPercent(raw?.min_promo_discount_percent),
    stock_display_mode: raw?.stock_display_mode === 'safe_status' ? 'safe_status' : 'exact',
    wa_auto_checkout_kasir: raw?.wa_auto_checkout_kasir ?? true,
    wa_auto_ready_member: raw?.wa_auto_ready_member ?? true,
    wa_auto_cancelled_member: raw?.wa_auto_cancelled_member ?? false,
    wa_auto_expired_member: raw?.wa_auto_expired_member ?? false,
    wa_inbound_autoreply_enabled: raw?.wa_inbound_autoreply_enabled ?? true,
    wa_inbound_cooldown_hours: normalizeWaCooldownHours(raw?.wa_inbound_cooldown_hours),
    wa_speed_preset: raw?.wa_speed_preset === 'SANTAI' ? 'SANTAI' : 'NORMAL',
    pickup_location_note: rawPickupNote || 'Loket Koperasi',
    webapp_origin_url: safeOrigin,
    updated_at: raw?.updated_at ?? new Date().toISOString(),
  };
}

export function getWitaDateParts(nowMs: number = Date.now()): {
  year: string;
  month: string;
  day: string;
  periodYm: string;
  hhmm: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WITA_TIMEZONE,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(nowMs));

  const get = (type: string, fallback = '00') =>
    parts.find((p) => p.type === type)?.value ?? fallback;
  const year = get('year', '1970');
  const month = get('month', '01');
  const day = get('day', '01');
  const rawHour = get('hour', '00');
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = get('minute', '00');
  return {
    year,
    month,
    day,
    periodYm: `${year}-${month}`,
    hhmm: `${hour}:${minute}`,
  };
}

/** Menormalkan string jam ke format 24-jam HH:MM. */
export function normalizeTime24(value: string | undefined | null, fallback = '08:00'): string {
  const raw = (value ?? '').trim().slice(0, 5);
  const match = raw.match(/^(\d{2}):(\d{2})$/);
  if (!match) return fallback;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function time24ToMinutes(hhmm: string, fallbackMinutes = 0): number {
  const normalized = normalizeTime24(hhmm, '');
  if (!normalized) return fallbackMinutes;
  const [hh, mm] = normalized.split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Menghasilkan nilai bawaan Jam Checkout (-1 jam buka, -30 menit tutup) bila kolom belum diisi. */
export function deriveFallbackCheckoutTimes(
  openingTime: string | undefined | null,
  closingTime: string | undefined | null,
): { startHhmm: string; endHhmm: string } {
  const openMin = time24ToMinutes(normalizeTime24(openingTime, '08:00'), 8 * 60);
  const closeMin = time24ToMinutes(normalizeTime24(closingTime, '17:00'), 17 * 60);
  const startMin = Math.max(0, openMin - 60);
  const endMin = Math.max(Math.min(23 * 60 + 59, startMin + 30), closeMin - 30);
  return {
    startHhmm: minutesToTime24(startMin),
    endHhmm: minutesToTime24(endMin),
  };
}

export function formatMonthlyOrderCode(
  seq: number,
  nowMs: number = Date.now(),
  prefix: string = ORDER_CODE_PREFIX,
): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  const { month } = getWitaDateParts(nowMs);
  return `${prefix}${month}${String(safeSeq).padStart(5, '0')}`;
}

export const PICKUP_EXPIRY_MINUTE_OPTIONS = [
  15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660, 720,
] as const;

export function normalizePickupExpiryMinutes(minutes: unknown): number {
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return 120;
  return Math.max(5, Math.min(720, Math.round(n)));
}

export function formatPickupDurationLabel(minutes: number): string {
  const safe = !Number.isFinite(minutes) || minutes <= 0 ? 120 : Math.round(minutes);
  if (safe < 60) return `${safe} menit`;
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${hrs} jam ${rem} menit` : `${hrs} jam`;
}

export function computePickupExpiryIso(
  nowMs: number,
  pickupExpiryMinutes: number,
  closingTime: string,
  openingTime?: string,
): string {
  const { year, month, day } = getWitaDateParts(nowMs);
  let baseMs = nowMs;
  const openHhmm = normalizeTime24(openingTime, '');
  if (openHhmm) {
    const openMs = Date.parse(`${year}-${month}-${day}T${openHhmm}:00+08:00`);
    if (!Number.isNaN(openMs) && openMs > nowMs) {
      baseMs = openMs;
    }
  }

  const defaultExpiryMs = baseMs + pickupExpiryMinutes * 60_000;
  const closeHhmm = normalizeTime24(closingTime, '');
  if (closeHhmm) {
    const closeMs = Date.parse(`${year}-${month}-${day}T${closeHhmm}:00+08:00`);
    if (!Number.isNaN(closeMs) && closeMs > baseMs && closeMs < defaultExpiryMs) {
      return new Date(closeMs).toISOString();
    }
  }
  return new Date(defaultExpiryMs).toISOString();
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function nikToInternalEmail(nik: string): string {
  const clean = nik
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return `${clean}@spiritgo.internal`;
}

export const DEFAULT_INITIAL_PASSWORD = 'Spirit@123';
export const ALLOWED_PASSWORD_SYMBOLS_LABEL = '! @ # $ % ^ & * ( ) _ + - = . , : ?';
const ALLOWED_PASSWORD_CHARS_RE = /^[A-Za-z0-9!@#$%^&*()_+\-=.,:?]+$/;
const PASSWORD_SYMBOL_RE = /[!@#$%^&*()_+\-=.,:?]/;

export interface PasswordPolicyResult {
  valid: boolean;
  password: string;
  error: string | null;
}

export function validatePasswordPolicy(rawPassword: string): PasswordPolicyResult {
  const password = rawPassword.trim();
  if (password.length < 8) {
    return { valid: false, password: '', error: 'Password minimal 8 karakter.' };
  }
  if (password.length > 128) {
    return { valid: false, password: '', error: 'Password maksimal 128 karakter.' };
  }
  if (/\s/.test(password)) {
    return {
      valid: false,
      password: '',
      error: 'Password mengandung karakter terlarang (spasi tidak diizinkan).',
    };
  }
  if (!ALLOWED_PASSWORD_CHARS_RE.test(password)) {
    return {
      valid: false,
      password: '',
      error: `Password mengandung karakter atau simbol terlarang. Simbol yang diizinkan: ${ALLOWED_PASSWORD_SYMBOLS_LABEL}`,
    };
  }
  if (!/[A-Za-z]/.test(password)) {
    return {
      valid: false,
      password: '',
      error: 'Password wajib mengandung minimal 1 huruf (A-Z / a-z).',
    };
  }
  if (!/[0-9]/.test(password)) {
    return {
      valid: false,
      password: '',
      error: 'Password wajib mengandung minimal 1 angka (0-9).',
    };
  }
  if (!PASSWORD_SYMBOL_RE.test(password)) {
    return {
      valid: false,
      password: '',
      error: `Password wajib mengandung minimal 1 simbol (${ALLOWED_PASSWORD_SYMBOLS_LABEL}).`,
    };
  }
  return { valid: true, password, error: null };
}

export const WA_CHANGE_COOLDOWN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeIndoPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

/**
 * Menjaga input nomor WhatsApp selalu memakai awalan `62` secara otomatis,
 * membersihkan karakter non-angka serta awalan ganda (`0`, `+62`, `620`, `6262...`)
 * sekaligus melindungi awalan `62` saat mengetik atau mengedit digit.
 */
export function formatAuto62PhoneInput(raw: string, prevValue = ''): string {
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '');
    if (digits.startsWith('62')) {
      return `62${digits.slice(2).replace(/^(?:62|0)+/, '')}`.slice(0, 15);
    }
    return (digits ? `62${digits}` : '62').slice(0, 15);
  }
  if (prevValue.startsWith('62') && digits.length < prevValue.length) {
    if (digits.startsWith('2') && !digits.startsWith('62')) {
      digits = `6${digits}`;
    } else if (digits.startsWith('6') && !digits.startsWith('62') && digits.length > 1) {
      digits = `62${digits.slice(1)}`;
    }
  }
  if (digits === '6') return '6';
  if (digits.startsWith('62')) {
    digits = `62${digits.slice(2).replace(/^(?:62|0)+/, '')}`;
  } else {
    digits = `62${digits}`;
  }
  return digits.slice(0, 15);
}

export function validateIndoWaNumber(
  phone: string,
  fieldLabel = 'Nomor WhatsApp',
): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeIndoPhone(phone);
  if (!/^628\d{7,13}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: `${fieldLabel} harus berupa nomor seluler Indonesia yang valid (contoh: 62812... atau 0812..., 10–15 digit).`,
    };
  }
  return { valid: true, normalized };
}

/** Validasi & normalisasi kolom WA opsional (input kosong atau hanya `62` dianggap kosong `""`). */
export function validateOptionalIndoWaNumber(rawWa: string, fieldLabel = 'Nomor WhatsApp'): string {
  const trimmed = rawWa.trim();
  if (!trimmed || trimmed === '62') return '';
  const waCheck = validateIndoWaNumber(trimmed, fieldLabel);
  if (!waCheck.valid) {
    throw new Error(waCheck.error ?? `${fieldLabel} tidak valid.`);
  }
  return waCheck.normalized;
}

export function validateAdminWaNumber(phone: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  return validateIndoWaNumber(phone, 'Nomor WhatsApp Admin Kasir');
}

export interface WaChangeEligibilityResult {
  allowed: boolean;
  hasActiveOrders: boolean;
  cooldownRemainingDays: number;
  reason: string | null;
}

export function getWaChangeEligibility(params: {
  waUpdatedAt?: string | null;
  activeOrderCount: number;
  nowMs?: number;
}): WaChangeEligibilityResult {
  const nowMs = params.nowMs ?? Date.now();
  if (params.activeOrderCount > 0) {
    return {
      allowed: false,
      hasActiveOrders: true,
      cooldownRemainingDays: 0,
      reason:
        'Tidak dapat mengubah nomor WhatsApp saat masih ada pesanan aktif (Menunggu Disiapkan atau Siap Diambil). Selesaikan atau batalkan pesanan terlebih dahulu.',
    };
  }

  if (params.waUpdatedAt) {
    const updatedMs = Date.parse(params.waUpdatedAt);
    if (!Number.isNaN(updatedMs)) {
      const nextAllowedMs = updatedMs + WA_CHANGE_COOLDOWN_DAYS * DAY_MS;
      if (nowMs < nextAllowedMs) {
        const remainingDays = Math.max(1, Math.ceil((nextAllowedMs - nowMs) / DAY_MS));
        const formattedDate = new Date(nextAllowedMs).toLocaleDateString('id-ID', {
          timeZone: WITA_TIMEZONE,
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
        return {
          allowed: false,
          hasActiveOrders: false,
          cooldownRemainingDays: remainingDays,
          reason: `Perubahan nomor WhatsApp dibatasi 1x setiap ${WA_CHANGE_COOLDOWN_DAYS} hari. Anda dapat mengubah lagi dalam ${remainingDays} hari (${formattedDate}), atau hubungi Admin Koperasi bila darurat.`,
        };
      }
    }
  }

  return {
    allowed: true,
    hasActiveOrders: false,
    cooldownRemainingDays: 0,
    reason: null,
  };
}

export function formatCountdown(
  expiresAtIso: string,
  nowMs: number = Date.now(),
  pickupExpiryMinutes?: number,
): { text: string; expired: boolean; urgent: boolean; remainingSeconds: number } {
  const target = new Date(expiresAtIso).getTime();
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (Number.isNaN(target) || diffSec <= 0) {
    return { text: 'Waktu habis', expired: true, urgent: true, remainingSeconds: 0 };
  }
  const urgentThresholdSec =
    pickupExpiryMinutes && Number.isFinite(pickupExpiryMinutes) && pickupExpiryMinutes > 0
      ? Math.max(60, Math.min(15 * 60, Math.round((pickupExpiryMinutes * 60) / 4)))
      : 15 * 60;
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const text = hrs > 0 ? `${hrs}j ${pad(mins)}m ${pad(secs)}d` : `${pad(mins)}m ${pad(secs)}d`;
  return {
    text,
    expired: false,
    urgent: diffSec <= urgentThresholdSec,
    remainingSeconds: diffSec,
  };
}

export function getOrderStatusMeta(status: OrderStatus): {
  label: string;
  pillClass: string;
  queueBgClass: string;
  queueBorderClass: string;
  queuePillClass: string;
  dotColor: string;
  isActive: boolean;
} {
  switch (status) {
    case 'PENDING':
      return {
        label: 'Menunggu Disiapkan',
        pillClass: 'bg-[#fff6e5] text-[#945300] border border-[#f5dca8]',
        queueBgClass: 'bg-[#fffcf5]',
        queueBorderClass: 'border-[#eadec7] border-l-4 border-l-ember-orange',
        queuePillClass: 'bg-paper-white text-[#945300] border border-[#e8c68e]',
        dotColor: '#ff5406',
        isActive: true,
      };
    case 'SIAP_DIAMBIL':
      return {
        label: 'Siap Diambil',
        pillClass: 'bg-[#eaf9ef] text-[#00b33f] border border-[#b7ebc8]',
        queueBgClass: 'bg-[#f6fbf8]',
        queueBorderClass: 'border-[#c8e4d1] border-l-4 border-l-verdant-green',
        queuePillClass: 'bg-paper-white text-[#00822c] border border-[#9fdcb4]',
        dotColor: '#00b33f',
        isActive: true,
      };
    case 'SELESAI':
      return {
        label: 'Selesai',
        pillClass: 'bg-fog text-graphite border border-hairline',
        queueBgClass: 'bg-[#f6f6f6]',
        queueBorderClass: 'border-[#e2e2e2] border-l-4 border-l-[#595959]',
        queuePillClass: 'bg-paper-white text-graphite border border-border-strong',
        dotColor: '#2f2f2f',
        isActive: false,
      };
    case 'DIBATALKAN':
      return {
        label: 'Dibatalkan',
        pillClass: 'bg-[#ffecef] text-[#ff001e] border border-[#ffc6ce]',
        queueBgClass: 'bg-[#fdf8f8]',
        queueBorderClass: 'border-[#ebd0d4] border-l-4 border-l-alert-red',
        queuePillClass: 'bg-paper-white text-[#d90429] border border-[#f3b6bf]',
        dotColor: '#ff001e',
        isActive: false,
      };
    case 'KADALUARSA':
      return {
        label: 'Kadaluarsa',
        pillClass: 'bg-[#ffecef] text-[#ff001e] border border-[#ffc6ce]',
        queueBgClass: 'bg-[#faf7f4]',
        queueBorderClass: 'border-[#e2d7cc] border-l-4 border-l-[#945300]',
        queuePillClass: 'bg-paper-white text-[#d90429] border border-[#f3b6bf]',
        dotColor: '#ff001e',
        isActive: false,
      };
  }
}

/** Label & warna status buka/tutup Pre-Order Koperasi dalam zona waktu WITA (24 jam). */
export function getStoreOpenStatusMeta(
  settings: Pick<StoreSettings, 'is_preorder_open' | 'opening_time' | 'closing_time'>,
): {
  isOpen: boolean;
  openingHhmm: string;
  closingHhmm: string;
  label: string;
  compactLabel: string;
  dotClass: string;
  textClass: string;
} {
  const openingHhmm = normalizeTime24(settings.opening_time, '08:00');
  const closingHhmm = normalizeTime24(settings.closing_time, '17:00');
  if (settings.is_preorder_open) {
    return {
      isOpen: true,
      openingHhmm,
      closingHhmm,
      label: `Buka ${openingHhmm} · Tutup ${closingHhmm} WITA`,
      compactLabel: `Buka ${openingHhmm}–${closingHhmm} WITA`,
      dotClass: 'bg-verdant-green',
      textClass: 'text-verdant-green',
    };
  }
  return {
    isOpen: false,
    openingHhmm,
    closingHhmm,
    label: 'Pre-Order Tutup',
    compactLabel: 'Pre-Order Tutup',
    dotClass: 'bg-alert-red',
    textClass: 'text-alert-red',
  };
}

export interface CheckoutWindowValidation {
  allowed: boolean;
  reason?: 'CLOSED_MANUAL' | 'HOLIDAY' | 'BEFORE_OPEN_WINDOW' | 'AFTER_CLOSE_WINDOW';
  message?: string;
  openingHhmm: string;
  closingHhmm: string;
  earliestHhmm: string;
  latestHhmm: string;
}

/**
 * Validasi aturan Jam Checkout koperasi (WITA 24-jam) berdasarkan pengaturan admin:
 * mengecek toggle Pre-Order, hari operasional WITA, dan `checkout_start_time`–`checkout_end_time`.
 */
export function validateCheckoutWindow(
  settings: Pick<
    StoreSettings,
    | 'is_preorder_open'
    | 'opening_time'
    | 'closing_time'
    | 'checkout_start_time'
    | 'checkout_end_time'
    | 'operating_days'
    | 'holiday_message'
    | 'preorder_closed_message'
  >,
  nowMs: number = Date.now(),
): CheckoutWindowValidation {
  const openingHhmm = normalizeTime24(settings.opening_time, '08:00');
  const closingHhmm = normalizeTime24(settings.closing_time, '17:00');
  const fallback = deriveFallbackCheckoutTimes(openingHhmm, closingHhmm);
  const earliestHhmm = normalizeTime24(settings.checkout_start_time, fallback.startHhmm);
  const latestHhmm = normalizeTime24(settings.checkout_end_time, fallback.endHhmm);
  const { year, month, day } = getWitaDateParts(nowMs);
  const operatingDays = normalizeOperatingDays(settings.operating_days);
  const todayDow = getWitaDayOfWeek(nowMs);

  const earliestMs = Date.parse(`${year}-${month}-${day}T${earliestHhmm}:00+08:00`);
  const latestMs = Date.parse(`${year}-${month}-${day}T${latestHhmm}:00+08:00`);

  if (!settings.is_preorder_open) {
    const customClosedMsg = settings.preorder_closed_message?.trim();
    return {
      allowed: false,
      reason: 'CLOSED_MANUAL',
      message:
        customClosedMsg ||
        'Mohon maaf, layanan pre-order koperasi sedang ditutup sementara oleh kasir. Silakan coba beberapa saat lagi ya.',
      openingHhmm,
      closingHhmm,
      earliestHhmm,
      latestHhmm,
    };
  }

  if (!operatingDays.includes(todayDow)) {
    const customHolidayMsg = settings.holiday_message?.trim();
    return {
      allowed: false,
      reason: 'HOLIDAY',
      message:
        customHolidayMsg ||
        'Mohon maaf, koperasi sedang libur operasional hari ini. Silakan checkout kembali pada hari buka berikutnya.',
      openingHhmm,
      closingHhmm,
      earliestHhmm,
      latestHhmm,
    };
  }

  if (nowMs < earliestMs) {
    return {
      allowed: false,
      reason: 'BEFORE_OPEN_WINDOW',
      message: `Mohon maaf, checkout belum dibuka. Jadwal checkout aktif pukul ${earliestHhmm}–${latestHhmm} WITA. Simpan dulu di keranjang dan coba lagi mulai pukul ${earliestHhmm} WITA.`,
      openingHhmm,
      closingHhmm,
      earliestHhmm,
      latestHhmm,
    };
  }

  if (nowMs > latestMs) {
    return {
      allowed: false,
      reason: 'AFTER_CLOSE_WINDOW',
      message: `Mohon maaf, batas waktu checkout hari ini sudah berakhir pukul ${latestHhmm} WITA (jadwal checkout ${earliestHhmm}–${latestHhmm} WITA). Silakan checkout kembali pada jadwal berikutnya mulai pukul ${earliestHhmm} WITA.`,
      openingHhmm,
      closingHhmm,
      earliestHhmm,
      latestHhmm,
    };
  }

  return {
    allowed: true,
    openingHhmm,
    closingHhmm,
    earliestHhmm,
    latestHhmm,
  };
}

/** Mengembalikan pesan tutup sementara atau hari libur aktif jika toko sedang pause checkout manual/libur. */
export function getStorePauseNotice(
  settings: Parameters<typeof validateCheckoutWindow>[0],
  nowMs: number = Date.now(),
): string | null {
  const check = validateCheckoutWindow(settings, nowMs);
  if (!check.allowed && (check.reason === 'CLOSED_MANUAL' || check.reason === 'HOLIDAY')) {
    return check.message ?? null;
  }
  return null;
}

export function validateCheckoutEligibility(
  settings: Pick<StoreSettings, 'max_active_orders_per_member' | 'min_order_amount'>,
  activeMemberOrdersCount: number,
  cartTotal: number,
): { allowed: boolean; message?: string } {
  const maxActive = Math.max(0, Math.floor(settings.max_active_orders_per_member ?? 0));
  if (maxActive > 0 && activeMemberOrdersCount >= maxActive) {
    return {
      allowed: false,
      message: `Anda sudah memiliki ${activeMemberOrdersCount} pesanan aktif (batas maksimal ${maxActive} pesanan sekaligus). Silakan ambil atau selesaikan pesanan aktif terlebih dahulu.`,
    };
  }
  const minAmount = Math.max(0, Math.floor(settings.min_order_amount ?? 0));
  if (minAmount > 0 && cartTotal < minAmount) {
    return {
      allowed: false,
      message: `Minimal total belanja checkout adalah ${formatRupiah(minAmount)}. Silakan tambah item lagi ya.`,
    };
  }
  return { allowed: true };
}

export function getStockStatusMeta(
  stock: number,
  options?: { lowStockThreshold?: number; displayMode?: StockDisplayMode },
): {
  label: string;
  detailLabel: string;
  colorClass: string;
  available: boolean;
} {
  const lowThreshold = normalizeLowStockThreshold(options?.lowStockThreshold);
  const displayMode: StockDisplayMode =
    options?.displayMode === 'safe_status' ? 'safe_status' : 'exact';

  if (stock <= 0) {
    return {
      label: 'Habis',
      detailLabel: 'Stok Habis',
      colorClass: 'text-alert-red',
      available: false,
    };
  }
  if (stock <= lowThreshold) {
    return {
      label: `Sisa ${stock}`,
      detailLabel: `Sisa ${stock} tersedia`,
      colorClass: 'text-amber',
      available: true,
    };
  }
  if (displayMode === 'safe_status') {
    return {
      label: 'Tersedia',
      detailLabel: 'Stok Tersedia',
      colorClass: 'text-verdant-green',
      available: true,
    };
  }
  return {
    label: `Stok ${stock}`,
    detailLabel: `Stok ${stock} tersedia`,
    colorClass: 'text-verdant-green',
    available: true,
  };
}

/** Menghasilkan teks deskripsi produk yang akurat sesuai status stok (menghindari klaim "tersedia" saat stok habis). */
export function getProductDetailDescription(
  product: Pick<Product, 'deskripsi' | 'stok_tersedia'>,
  variant: 'web' | 'mobile' = 'web',
  storeName = 'Koperasi Karyawan Spirit',
): string {
  const cleanStore = storeName.trim() || 'Koperasi Karyawan Spirit';
  const customDesc = product.deskripsi.trim();
  if (product.stok_tersedia <= 0) {
    if (customDesc && !/^produk tersedia di koperasi karyawan spirit\.?$/i.test(customDesc)) {
      return customDesc;
    }
    return `Stok sedang habis di ${cleanStore}.`;
  }
  if (customDesc) return customDesc;
  return variant === 'web'
    ? `Produk resmi ${cleanStore}. Pengambilan dilakukan langsung di loket koperasi dengan menunjukkan kode order.`
    : `Produk tersedia di ${cleanStore}.`;
}

export function groupOrderItemsByCategory(
  items: OrderItem[],
): Array<{ category: string; items: OrderItem[] }> {
  const map = new Map<string, OrderItem[]>();
  for (const item of items) {
    const cat = item.kategori_snapshot || 'Lainnya';
    const existing = map.get(cat) ?? [];
    existing.push(item);
    map.set(cat, existing);
  }
  return Array.from(map.entries()).map(([category, list]) => ({
    category,
    items: list,
  }));
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d
    .toLocaleTimeString('id-ID', {
      timeZone: WITA_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
}

export const WA_BRIDGE_OFFLINE_THRESHOLD_MS = 7 * 60 * 1000;

/** Menilai apakah WA Bridge di PC Kasir terhubung aktif (CONNECTED + heartbeat <= 7 menit). */
export function isWaBridgeOnline(
  status: Pick<WaBridgeStatus, 'connection_state' | 'last_heartbeat_at'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!status || status.connection_state !== 'CONNECTED' || !status.last_heartbeat_at) {
    return false;
  }
  const lastMs = Date.parse(status.last_heartbeat_at);
  if (Number.isNaN(lastMs)) return false;
  return nowMs - lastMs <= WA_BRIDGE_OFFLINE_THRESHOLD_MS;
}

export function getWaBridgeConnectionMeta(
  status:
    Pick<WaBridgeStatus, 'connection_state' | 'qr_string' | 'last_heartbeat_at'> | null | undefined,
  nowMs: number = Date.now(),
): {
  online: boolean;
  waitingQr: boolean;
  label: string;
  shortLabel: string;
  pillClass: string;
  dotColor: string;
} {
  const online = isWaBridgeOnline(status, nowMs);
  if (online) {
    return {
      online: true,
      waitingQr: false,
      label: 'Terhubung',
      shortLabel: 'WA Bot: Terhubung',
      pillClass: 'border border-[#9fdcb4] bg-paper-white text-[#00822c]',
      dotColor: '#00b33f',
    };
  }
  const waitingQr = status?.connection_state === 'WAITING_QR' && Boolean(status.qr_string?.trim());
  if (waitingQr) {
    return {
      online: false,
      waitingQr: true,
      label: 'Menunggu Scan QR',
      shortLabel: 'WA Bot: Scan QR',
      pillClass: 'border border-[#e8c68e] bg-paper-white text-[#945300]',
      dotColor: '#ff5406',
    };
  }
  return {
    online: false,
    waitingQr: false,
    label: 'Offline',
    shortLabel: 'WA Bot: Offline',
    pillClass: 'border border-hairline bg-paper-white text-[#595959]',
    dotColor: '#737373',
  };
}

export interface WaOutboxStatusMeta {
  label: string;
  pillClass: string;
  dotColor: string;
  canRetry: boolean;
}

/** Pill status putih kontras untuk baris antrean WhatsApp di OrderQueueRow & SettingsView. */
export function getWaOutboxStatusMeta(
  item: Pick<WaOutboxItem, 'status' | 'sent_at'>,
): WaOutboxStatusMeta {
  switch (item.status) {
    case 'SENT':
      return {
        label: item.sent_at ? `WA Terkirim · ${formatTimeShort(item.sent_at)}` : 'WA Terkirim',
        pillClass: 'border border-[#9fdcb4] bg-paper-white text-[#00822c]',
        dotColor: '#00b33f',
        canRetry: false,
      };
    case 'FAILED':
      return {
        label: 'WA Gagal',
        pillClass: 'border border-[#f3b6bf] bg-paper-white text-[#d90429]',
        dotColor: '#ff001e',
        canRetry: true,
      };
    case 'SKIPPED':
      return {
        label: 'WA Dilewati',
        pillClass: 'border border-hairline bg-paper-white text-[#737373]',
        dotColor: '#737373',
        canRetry: false,
      };
    case 'PENDING':
    case 'PROCESSING':
      return {
        label: 'WA Antre',
        pillClass: 'border border-[#e8c68e] bg-paper-white text-[#945300]',
        dotColor: '#ff5406',
        canRetry: false,
      };
  }
}

const WA_EVENT_DISPLAY_PRIORITY: Record<WaOutboxItem['event_type'], number> = {
  CHECKOUT_NOTIFY_ADMIN: 1,
  READY_NOTIFY_MEMBER: 2,
  CANCELLED_NOTIFY_MEMBER: 3,
  EXPIRED_NOTIFY_MEMBER: 3,
};

/** Memilih item outbox WA paling relevan per order (event final > siap diambil > checkout). */
export function selectPrimaryWaOutboxByOrder(outbox: WaOutboxItem[]): Map<string, WaOutboxItem> {
  const map = new Map<string, WaOutboxItem>();
  for (const item of outbox) {
    const existing = map.get(item.order_id);
    if (!existing) {
      map.set(item.order_id, item);
      continue;
    }
    const candidateRank = WA_EVENT_DISPLAY_PRIORITY[item.event_type] ?? 0;
    const existingRank = WA_EVENT_DISPLAY_PRIORITY[existing.event_type] ?? 0;
    const candidateTs = Date.parse(item.created_at) || 0;
    const existingTs = Date.parse(existing.created_at) || 0;
    if (
      candidateRank > existingRank ||
      (candidateRank === existingRank && candidateTs > existingTs)
    ) {
      map.set(item.order_id, item);
    }
  }
  return map;
}

export function formatDateTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d
    .toLocaleString('id-ID', {
      timeZone: WITA_TIMEZONE,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
}

export function formatDateTimeFullWita(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d
    .toLocaleString('id-ID', {
      timeZone: WITA_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
}

export type CatalogSortMode = 'default' | 'available' | 'price-asc';

export type CatalogStockFilter = 'all' | 'available' | 'low' | 'out_of_stock';

export interface ProductPriceDropMeta {
  hasPriceDrop: boolean;
  previousPrice: number | null;
  discountPercent: number;
  badgeLabel: string;
}

/** Menghitung meta penurunan harga ("Hemat X%"). Hanya aktif bila stok tersedia (> 0) & memenuhi ambang % diskon minimal. */
export function getProductPriceDropMeta(
  product: Pick<Product, 'harga_satuan' | 'harga_sebelumnya' | 'stok_tersedia'>,
  minDiscountPercent = 1,
): ProductPriceDropMeta {
  const minPct = normalizeMinPromoDiscountPercent(minDiscountPercent);
  const prev = product.harga_sebelumnya;
  if (
    product.stok_tersedia <= 0 ||
    typeof prev !== 'number' ||
    !Number.isFinite(prev) ||
    prev <= product.harga_satuan ||
    product.harga_satuan < 0
  ) {
    return {
      hasPriceDrop: false,
      previousPrice: null,
      discountPercent: 0,
      badgeLabel: '',
    };
  }
  const rawPct = Math.round(((prev - product.harga_satuan) / prev) * 100);
  const discountPercent = Math.max(1, Math.min(99, rawPct));
  if (discountPercent < minPct) {
    return {
      hasPriceDrop: false,
      previousPrice: null,
      discountPercent: 0,
      badgeLabel: '',
    };
  }
  return {
    hasPriceDrop: true,
    previousPrice: prev,
    discountPercent,
    badgeLabel: `Hemat ${discountPercent}%`,
  };
}

/**
 * Menentukan nilai `harga_sebelumnya` berikutnya saat produk diedit atau disinkronkan dari POS:
 * - Harga turun  -> simpan harga lama
 * - Harga naik   -> reset ke null
 * - Harga sama   -> pertahankan harga_sebelumnya (Pilihan 1)
 */
export function resolveNextPreviousPrice(
  previousProduct: Pick<Product, 'harga_satuan' | 'harga_sebelumnya'> | undefined,
  nextPrice: number,
  clearPriceDrop = false,
): number | null {
  if (clearPriceDrop || !previousProduct) return null;
  if (nextPrice < previousProduct.harga_satuan) {
    return previousProduct.harga_satuan;
  }
  if (nextPrice > previousProduct.harga_satuan) {
    return null;
  }
  return previousProduct.harga_sebelumnya ?? null;
}

/**
 * Sorts products so in-stock items (`stok_tersedia > 0`) always precede out-of-stock items (`<= 0`).
 * When `prioritizePriceDrops` is true (category `ALL` in `default` sort), discounted items float to the top by highest % saved.
 */
export function sortCatalogProducts(
  items: Product[],
  sortMode: CatalogSortMode = 'default',
  options?: { prioritizePriceDrops?: boolean; minPromoDiscountPercent?: number },
): Product[] {
  const prioritizePriceDrops = Boolean(options?.prioritizePriceDrops) && sortMode === 'default';
  const minPromoPct = options?.minPromoDiscountPercent ?? 1;
  return [...items].sort((a, b) => {
    const aOut = a.stok_tersedia > 0 ? 0 : 1;
    const bOut = b.stok_tersedia > 0 ? 0 : 1;
    if (aOut !== bOut) return aOut - bOut;

    if (prioritizePriceDrops && aOut === 0) {
      const aDrop = getProductPriceDropMeta(a, minPromoPct);
      const bDrop = getProductPriceDropMeta(b, minPromoPct);
      if (aDrop.hasPriceDrop !== bDrop.hasPriceDrop) {
        return aDrop.hasPriceDrop ? -1 : 1;
      }
      if (
        aDrop.hasPriceDrop &&
        bDrop.hasPriceDrop &&
        bDrop.discountPercent !== aDrop.discountPercent
      ) {
        return bDrop.discountPercent - aDrop.discountPercent;
      }
    }

    if (sortMode === 'price-asc') return a.harga_satuan - b.harga_satuan;
    if (sortMode === 'available') return b.stok_tersedia - a.stok_tersedia;
    return 0;
  });
}

function matchesStockFilter(
  stok: number,
  stockFilter: CatalogStockFilter,
  lowStockThreshold = 5,
): boolean {
  if (stockFilter === 'available') return stok > 0;
  if (stockFilter === 'low')
    return stok > 0 && stok <= normalizeLowStockThreshold(lowStockThreshold);
  if (stockFilter === 'out_of_stock') return stok <= 0;
  return true;
}

export function filterAndSortCatalogProducts(
  products: Product[],
  options: {
    selectedCategoryId: string;
    searchQuery: string;
    sortMode?: CatalogSortMode;
    stockFilter?: CatalogStockFilter;
    categoryMap?: Map<string, Category>;
    includeInactive?: boolean;
    includeOutOfStock?: boolean;
    prioritizePriceDrops?: boolean;
    lowStockThreshold?: number;
    minPromoDiscountPercent?: number;
  },
): Product[] {
  const q = options.searchQuery.trim().toLowerCase();
  const sortMode = options.sortMode ?? 'default';
  const stockFilter = options.stockFilter ?? 'all';
  const includeOutOfStock = options.includeOutOfStock ?? true;
  const lowThreshold = options.lowStockThreshold ?? 5;
  const prioritizePriceDrops =
    Boolean(options.prioritizePriceDrops) &&
    options.selectedCategoryId === 'ALL' &&
    sortMode === 'default';

  const filtered = products.filter((p) => {
    if (!options.includeInactive && !p.is_active) return false;
    if (!includeOutOfStock && p.stok_tersedia <= 0) return false;
    if (options.selectedCategoryId === 'OUT_OF_STOCK') {
      if (p.stok_tersedia > 0) return false;
    } else if (
      options.selectedCategoryId !== 'ALL' &&
      p.category_id !== options.selectedCategoryId
    ) {
      return false;
    }
    if (!matchesStockFilter(p.stok_tersedia, stockFilter, lowThreshold)) return false;
    if (sortMode === 'available' && p.stok_tersedia <= 0) return false;
    if (!q) return true;
    const catName = options.categoryMap?.get(p.category_id)?.nama_kategori.toLowerCase() ?? '';
    return (
      p.nama_barang.toLowerCase().includes(q) ||
      p.kode_barang.toLowerCase().includes(q) ||
      catName.includes(q)
    );
  });

  return sortCatalogProducts(filtered, sortMode, {
    prioritizePriceDrops,
    minPromoDiscountPercent: options.minPromoDiscountPercent,
  });
}

export interface CatalogCategorySummary {
  totalActive: number;
  outOfStockCount: number;
  countByCategoryId: Record<string, number>;
}

/** Hitung ringkasan jumlah produk aktif, stok habis, dan jumlah per kategori dalam satu pass O(N). */
export function summarizeCatalogCategories(
  products: Product[],
  options?: { includeOutOfStock?: boolean },
): CatalogCategorySummary {
  const includeOutOfStock = options?.includeOutOfStock ?? true;
  let totalActive = 0;
  let outOfStockCount = 0;
  const countByCategoryId: Record<string, number> = {};

  for (const product of products) {
    if (!product.is_active) continue;
    const isOut = product.stok_tersedia <= 0;
    if (isOut) {
      outOfStockCount += 1;
      if (!includeOutOfStock) continue;
    }
    totalActive += 1;
    countByCategoryId[product.category_id] = (countByCategoryId[product.category_id] ?? 0) + 1;
  }

  return {
    totalActive,
    outOfStockCount,
    countByCategoryId,
  };
}

export function compareOrdersNewestFirst(a: Order, b: Order): number {
  const aTime = Date.parse(a.created_at) || 0;
  const bTime = Date.parse(b.created_at) || 0;
  return bTime - aTime || b.order_code.localeCompare(a.order_code);
}

/**
 * Urutan antrean Kasir/Admin (FIFO):
 * 1. Pesanan aktif (PENDING / SIAP_DIAMBIL) selalu di atas dan urut FIFO (terlama -> terbaru).
 * 2. Pesanan selesai/batal/kadaluarsa di bawahnya (terbaru -> terlama) agar mudah dilacak.
 */
export function sortAdminOrdersFifo(orders: Order[]): Order[] {
  const isActiveOrder = (status: OrderStatus) => status === 'PENDING' || status === 'SIAP_DIAMBIL';

  return [...orders].sort((a, b) => {
    const aActive = isActiveOrder(a.status);
    const bActive = isActiveOrder(b.status);
    if (aActive !== bActive) return aActive ? -1 : 1;

    return aActive ? compareOrdersNewestFirst(b, a) : compareOrdersNewestFirst(a, b);
  });
}

export interface AdminOrderPartitionItem {
  order: Order;
  periodYm: string;
  isCarryover: boolean;
}

export interface AdminOrderPartitionResult {
  currentPeriodYm: string;
  liveItems: AdminOrderPartitionItem[];
  carryoverCount: number;
  currentMonthDoneCount: number;
  archivedOrders: Order[];
}

/** Mengembalikan periode kalender WITA (`YYYY-MM`) dari stempel waktu pesanan. */
export function getOrderWitaPeriodYm(createdAtIso: string): string {
  const ms = Date.parse(createdAtIso);
  if (Number.isNaN(ms)) return '';
  return getWitaDateParts(ms).periodYm;
}

/**
 * Memisahkan daftar pesanan ke dalam `Antrean Live` dan `Arsip Bulanan` berdasarkan bulan kalender WITA.
 * - Pesanan aktif (`PENDING` / `SIAP_DIAMBIL`) selalu masuk `Antrean Live`; jika berasal dari bulan lalu, ditandai `isCarryover`.
 * - Pesanan final (`SELESAI` / `DIBATALKAN` / `KADALUARSA`) bulan berjalan masuk `Antrean Live`, sedangkan bulan sebelumnya masuk `Arsip Bulanan`.
 */
export function partitionAdminOrdersByWitaMonth(
  orders: Order[],
  nowMs: number = Date.now(),
): AdminOrderPartitionResult {
  const currentPeriodYm = getWitaDateParts(nowMs).periodYm;
  const liveRaw: Order[] = [];
  const metaByOrderId = new Map<string, { periodYm: string; isCarryover: boolean }>();
  const archivedRaw: Order[] = [];

  let carryoverCount = 0;
  let currentMonthDoneCount = 0;

  for (const order of orders) {
    const periodYm = getOrderWitaPeriodYm(order.created_at);
    const isActive = getOrderStatusMeta(order.status).isActive;
    const isPreviousMonth = Boolean(periodYm) && periodYm < currentPeriodYm;

    if (isActive) {
      if (isPreviousMonth) carryoverCount += 1;
      liveRaw.push(order);
      metaByOrderId.set(order.id, { periodYm, isCarryover: isPreviousMonth });
      continue;
    }

    if (isPreviousMonth) {
      archivedRaw.push(order);
    } else {
      if (order.status === 'SELESAI' && periodYm === currentPeriodYm) {
        currentMonthDoneCount += 1;
      }
      liveRaw.push(order);
      metaByOrderId.set(order.id, { periodYm, isCarryover: false });
    }
  }

  const liveItems = sortAdminOrdersFifo(liveRaw).map((order) => {
    const meta = metaByOrderId.get(order.id) ?? { periodYm: '', isCarryover: false };
    return {
      order,
      periodYm: meta.periodYm,
      isCarryover: meta.isCarryover,
    };
  });

  const archivedOrders = [...archivedRaw].sort(compareOrdersNewestFirst);

  return {
    currentPeriodYm,
    liveItems,
    carryoverCount,
    currentMonthDoneCount,
    archivedOrders,
  };
}

const INDONESIAN_MONTH_NAMES: Record<string, string> = {
  '01': 'Januari',
  '02': 'Februari',
  '03': 'Maret',
  '04': 'April',
  '05': 'Mei',
  '06': 'Juni',
  '07': 'Juli',
  '08': 'Agustus',
  '09': 'September',
  '10': 'Oktober',
  '11': 'November',
  '12': 'Desember',
};

export function getIndonesianMonthName(monthTwoDigit: string): string {
  const normalized = monthTwoDigit.trim().padStart(2, '0');
  return INDONESIAN_MONTH_NAMES[normalized] ?? monthTwoDigit;
}

export function formatWitaPeriodLabel(year: string, month: string): string {
  if (!year) return 'Semua Periode';
  if (month === 'ALL' || !month) return `Semua Bulan ${year}`;
  return `${getIndonesianMonthName(month)} ${year}`;
}

export interface ArchivePeriodOptions {
  years: string[];
  monthsByYear: Record<string, string[]>;
  defaultYear: string;
  defaultMonth: string;
}

/** Mengecek apakah stempel waktu `created_at` berada dalam filter Tahun/Bulan WITA. */
export function matchesWitaPeriod(
  createdAtIso: string,
  options: { year?: string; month?: string },
): boolean {
  const periodYm = getOrderWitaPeriodYm(createdAtIso);
  if (!options.year || options.year === 'ALL') return true;
  if (!periodYm.startsWith(`${options.year}-`)) return false;
  if (options.month && options.month !== 'ALL' && periodYm !== `${options.year}-${options.month}`) {
    return false;
  }
  return true;
}

/** Menghasilkan daftar Tahun & Bulan WITA dari daftar record bertanggal (default ke bulan terbaru). */
export function getWitaPeriodOptions(
  items: ReadonlyArray<{ created_at: string }>,
): ArchivePeriodOptions {
  const monthsSetByYear = new Map<string, Set<string>>();
  let latestPeriodYm = '';

  for (const item of items) {
    const periodYm = getOrderWitaPeriodYm(item.created_at);
    if (!periodYm) continue;
    const [year, month] = periodYm.split('-');
    if (!year || !month) continue;

    if (!monthsSetByYear.has(year)) {
      monthsSetByYear.set(year, new Set<string>());
    }
    monthsSetByYear.get(year)!.add(month);

    if (periodYm > latestPeriodYm) {
      latestPeriodYm = periodYm;
    }
  }

  const years = Array.from(monthsSetByYear.keys()).sort((a, b) => b.localeCompare(a));
  const monthsByYear: Record<string, string[]> = {};
  for (const y of years) {
    monthsByYear[y] = Array.from(monthsSetByYear.get(y)!).sort((a, b) => b.localeCompare(a));
  }

  const [defaultYear = '', defaultMonth = 'ALL'] = latestPeriodYm ? latestPeriodYm.split('-') : [];
  return {
    years,
    monthsByYear,
    defaultYear,
    defaultMonth,
  };
}

/** Menghasilkan rentang ISO-8601 WITA (`[startIso, endIso)`) dari filter Tahun & Bulan untuk query Supabase. */
export function getWitaPeriodRangeIso(
  year: string,
  month: string,
): { startIso: string; endIso: string } | null {
  if (!/^\d{4}$/.test(year)) return null;
  const yearNum = Number(year);
  if (!month || month === 'ALL') {
    return {
      startIso: `${year}-01-01T00:00:00+08:00`,
      endIso: `${String(yearNum + 1).padStart(4, '0')}-01-01T00:00:00+08:00`,
    };
  }
  const normalizedMonth = month.trim().padStart(2, '0');
  if (!/^(0[1-9]|1[0-2])$/.test(normalizedMonth)) return null;
  const monthNum = Number(normalizedMonth);
  const nextYear = monthNum === 12 ? yearNum + 1 : yearNum;
  const nextMonth = monthNum === 12 ? 1 : monthNum + 1;
  return {
    startIso: `${year}-${normalizedMonth}-01T00:00:00+08:00`,
    endIso: `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+08:00`,
  };
}

/** Menghasilkan daftar Tahun & Bulan arsip dari transaksi yang tersedia (default ke bulan arsip terbaru). */
export function getArchivePeriodOptions(archivedOrders: Order[]): ArchivePeriodOptions {
  return getWitaPeriodOptions(archivedOrders);
}

export function filterArchivedOrders(
  archivedOrders: Order[],
  options: { year: string; month: string; searchQuery: string },
): Order[] {
  const q = options.searchQuery.trim().toLowerCase();
  const filtered = archivedOrders.filter((order) => {
    if (!matchesWitaPeriod(order.created_at, options)) return false;
    if (!q) return true;
    return (
      order.order_code.toLowerCase().includes(q) ||
      (order.member_name ?? '').toLowerCase().includes(q) ||
      (order.member_nik ?? '').toLowerCase().includes(q)
    );
  });

  return filtered.sort(compareOrdersNewestFirst);
}

export interface ArchivePeriodSummary {
  totalOrders: number;
  completedCount: number;
  completedRevenue: number;
  closedCount: number;
}

export function summarizeArchivedOrders(orders: Order[]): ArchivePeriodSummary {
  let completedCount = 0;
  let completedRevenue = 0;
  let closedCount = 0;

  for (const order of orders) {
    if (order.status === 'SELESAI') {
      completedCount += 1;
      completedRevenue += order.total_harga;
    } else if (order.status === 'DIBATALKAN' || order.status === 'KADALUARSA') {
      closedCount += 1;
    }
  }

  return {
    totalOrders: orders.length,
    completedCount,
    completedRevenue,
    closedCount,
  };
}

export interface ArchiveExcelRow {
  'Kode Order': string;
  'Tanggal Masuk (WITA)': string;
  'Bulan Periode': string;
  'Nama Anggota': string;
  'No. Anggota': string;
  Status: string;
  'Daftar Barang': string;
  Catatan: string;
  'Total (Rp)': number;
}

export function sanitizeSpreadsheetCell(raw: string): string {
  if (!raw || raw.trim() === '-') return raw;
  if (/^[=+@\t\r]|^-(?!\s*$)/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

const MAX_SPREADSHEET_FILE_BYTES = 5 * 1024 * 1024;
const SPREADSHEET_EXT_REGEX = /\.(xlsx|xls|csv)$/i;

/** Memvalidasi ekstensi (.xlsx/.xls/.csv), ukuran maksimal 5 MB, lalu membaca bytes file spreadsheet. */
export async function readValidatedSpreadsheetBuffer(file: File): Promise<ArrayBuffer> {
  if (!SPREADSHEET_EXT_REGEX.test(file.name)) {
    throw new Error(
      `Format file "${file.name}" tidak didukung. Gunakan file .xlsx, .xls, atau .csv.`,
    );
  }
  if (file.size <= 0) {
    throw new Error(`File "${file.name}" kosong.`);
  }
  if (file.size > MAX_SPREADSHEET_FILE_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas maksimal 5 MB.`);
  }
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Gagal membaca file spreadsheet.'));
    reader.readAsArrayBuffer(file);
  });
}

export function buildArchiveExportRows(orders: Order[]): ArchiveExcelRow[] {
  return orders.map((order) => ({
    'Kode Order': sanitizeSpreadsheetCell(order.order_code),
    'Tanggal Masuk (WITA)': formatDateTimeFullWita(order.created_at),
    'Bulan Periode': getOrderWitaPeriodYm(order.created_at),
    'Nama Anggota': sanitizeSpreadsheetCell(order.member_name ?? 'Anggota'),
    'No. Anggota': sanitizeSpreadsheetCell(order.member_nik ?? '-'),
    Status: sanitizeSpreadsheetCell(getOrderStatusMeta(order.status).label),
    'Daftar Barang': sanitizeSpreadsheetCell(
      order.items.map((item) => `${item.qty}x ${item.nama_barang_snapshot}`).join('; '),
    ),
    Catatan: sanitizeSpreadsheetCell(order.notes ?? ''),
    'Total (Rp)': order.total_harga,
  }));
}

export async function buildArchiveExcelWorkbook(
  orders: Order[],
  options: { year: string; month: string },
) {
  const XLSX = await import('xlsx');
  const rows = buildArchiveExportRows(orders);
  const summary = summarizeArchivedOrders(orders);
  const periodLabel = formatWitaPeriodLabel(options.year, options.month);

  const txSheet = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [
          {
            'Kode Order': '-',
            'Tanggal Masuk (WITA)': '-',
            'Bulan Periode': '-',
            'Nama Anggota': '-',
            'No. Anggota': '-',
            Status: '-',
            'Daftar Barang': 'Tidak ada transaksi',
            Catatan: '',
            'Total (Rp)': 0,
          },
        ],
  );
  const summarySheet = XLSX.utils.json_to_sheet([
    {
      Periode: periodLabel,
      'Jumlah Transaksi': summary.totalOrders,
      'Pesanan Selesai': summary.completedCount,
      'Total Omzet Selesai (Rp)': summary.completedRevenue,
      'Batal / Kadaluarsa': summary.closedCount,
    },
  ]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, txSheet, 'Arsip_Transaksi');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan_Periode');

  const suffix = !options.year
    ? 'semua'
    : options.month && options.month !== 'ALL'
      ? `${options.year}-${options.month}`
      : `${options.year}_semua`;
  const filename = `arsip_pesanan_spiritgo_${suffix}.xlsx`;

  return { workbook, filename };
}

export async function exportArchiveOrdersToExcel(
  orders: Order[],
  options: { year: string; month: string },
): Promise<string> {
  const XLSX = await import('xlsx');
  const { workbook, filename } = await buildArchiveExcelWorkbook(orders, options);
  XLSX.writeFile(workbook, filename);
  return filename;
}

export interface MemberOrderTransitionEvents {
  newlyReady: Order[];
  newlyDone: Order[];
  newlyCancelled: Order[];
  newlyExpired: Order[];
  nextStatuses: Map<string, OrderStatus>;
}

/** Detects real-time member order status transitions without firing on initial load. */
export function detectMemberOrderTransitions(
  myOrders: Order[],
  previousStatuses: Map<string, OrderStatus> | null,
): MemberOrderTransitionEvents {
  const nextStatuses = new Map<string, OrderStatus>(myOrders.map((o) => [o.id, o.status]));
  if (previousStatuses === null) {
    return {
      newlyReady: [],
      newlyDone: [],
      newlyCancelled: [],
      newlyExpired: [],
      nextStatuses,
    };
  }

  const newlyReady: Order[] = [];
  const newlyDone: Order[] = [];
  const newlyCancelled: Order[] = [];
  const newlyExpired: Order[] = [];

  for (const order of myOrders) {
    const prev = previousStatuses.get(order.id);
    if (prev === undefined || prev === order.status) continue;
    if (order.status === 'SIAP_DIAMBIL') newlyReady.push(order);
    else if (order.status === 'SELESAI') newlyDone.push(order);
    else if (order.status === 'DIBATALKAN') newlyCancelled.push(order);
    else if (order.status === 'KADALUARSA') newlyExpired.push(order);
  }

  return { newlyReady, newlyDone, newlyCancelled, newlyExpired, nextStatuses };
}

export interface AdminOrderTransitionEvents {
  newPending: Order[];
  newlyExpired: Order[];
  nextStatuses: Map<string, OrderStatus>;
}

/** Detects newly arrived PENDING orders and newly KADALUARSA orders for admin alerts. */
export function detectAdminOrderTransitions(
  orders: Order[],
  previousStatuses: Map<string, OrderStatus> | null,
): AdminOrderTransitionEvents {
  const nextStatuses = new Map<string, OrderStatus>(orders.map((o) => [o.id, o.status]));
  if (previousStatuses === null) {
    return { newPending: [], newlyExpired: [], nextStatuses };
  }

  const newPending: Order[] = [];
  const newlyExpired: Order[] = [];

  for (const order of orders) {
    const prev = previousStatuses.get(order.id);
    if (order.status === 'PENDING' && prev !== 'PENDING') {
      newPending.push(order);
    } else if (order.status === 'KADALUARSA' && prev !== undefined && prev !== 'KADALUARSA') {
      newlyExpired.push(order);
    }
  }

  return { newPending, newlyExpired, nextStatuses };
}

export interface CartStockIssue {
  kode_barang: string;
  nama_barang: string;
  requestedQty: number;
  availableStock: number;
  isInactive: boolean;
}

/**
 * Menghitung jumlah baru item keranjang agar tombol `-` tetap bisa menurunkan
 * jumlah saat stok turun di bawah jumlah di keranjang (langsung clamp ke stok atau 0).
 */
export function resolveUpdatedCartQty(
  currentQty: number,
  requestedQty: number,
  availableStock: number,
): { nextQty: number; rejected: boolean; clampedToStock: boolean } {
  const safeAvail = Math.max(0, Math.floor(availableStock));
  if (requestedQty <= 0) {
    return { nextQty: 0, rejected: false, clampedToStock: false };
  }
  if (requestedQty <= safeAvail) {
    return { nextQty: requestedQty, rejected: false, clampedToStock: false };
  }
  if (requestedQty < currentQty) {
    return {
      nextQty: safeAvail,
      rejected: false,
      clampedToStock: true,
    };
  }
  return {
    nextQty: currentQty,
    rejected: true,
    clampedToStock: false,
  };
}

/** Mendeteksi item keranjang yang melebihi stok terkini atau nonaktif. */
export function findCartStockIssues(
  cartItems: CartItem[],
  productMap: Map<string, Product>,
): CartStockIssue[] {
  const issues: CartStockIssue[] = [];
  for (const item of cartItems) {
    const prod = productMap.get(item.kode_barang);
    if (!prod || !prod.is_active) {
      issues.push({
        kode_barang: item.kode_barang,
        nama_barang: prod?.nama_barang ?? item.kode_barang,
        requestedQty: item.qty,
        availableStock: 0,
        isInactive: true,
      });
      continue;
    }
    const avail = Math.max(0, Math.floor(prod.stok_tersedia));
    if (item.qty > avail) {
      issues.push({
        kode_barang: item.kode_barang,
        nama_barang: prod.nama_barang,
        requestedQty: item.qty,
        availableStock: avail,
        isInactive: false,
      });
    }
  }
  return issues;
}

/** Merangkum peringatan stok keranjang untuk alert banner sebelum checkout. */
export function formatCartStockIssueSummary(issues: CartStockIssue[]): string | null {
  if (issues.length === 0) return null;
  const first = issues[0];
  if (first.isInactive) {
    return `"${first.nama_barang}" sudah tidak tersedia di katalog. Hapus item sebelum checkout.`;
  }
  if (first.availableStock <= 0) {
    return `Stok "${first.nama_barang}" sudah habis (di keranjang ${first.requestedQty} pcs). Hapus item ini sebelum checkout.`;
  }
  return `Stok "${first.nama_barang}" berubah menjadi tersisa ${first.availableStock} pcs (di keranjang ${first.requestedQty} pcs). Sesuaikan jumlah sebelum checkout.`;
}

export type WaOutboxFilterTab = 'ALL' | 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED';

export const WA_OUTBOX_PAGE_SIZE = 30;

export interface WaOutboxStatusSummary {
  all: number;
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
}

export function matchesWaOutboxStatusTab(
  status: WaOutboxItem['status'],
  statusTab: WaOutboxFilterTab,
): boolean {
  switch (statusTab) {
    case 'ALL':
      return true;
    case 'QUEUED':
      return status === 'PENDING' || status === 'PROCESSING';
    case 'SENT':
      return status === 'SENT';
    case 'FAILED':
      return status === 'FAILED';
    case 'SKIPPED':
      return status === 'SKIPPED';
  }
}

/** Menghitung ringkasan seluruh 5 status `wa_outbox` (PENDING+PROCESSING digabung ke Antre). */
export function summarizeWaOutbox(items: ReadonlyArray<WaOutboxItem>): WaOutboxStatusSummary {
  let queued = 0;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const item of items) {
    if (item.status === 'PENDING' || item.status === 'PROCESSING') queued += 1;
    else if (item.status === 'SENT') sent += 1;
    else if (item.status === 'FAILED') failed += 1;
    else if (item.status === 'SKIPPED') skipped += 1;
  }
  return {
    all: queued + sent + failed + skipped,
    queued,
    sent,
    failed,
    skipped,
  };
}

/** Menyaring log antrean WhatsApp menurut periode Tahun/Bulan WITA & tab status, lalu mengurutkan terbaru dulu. */
export function filterWaOutboxItems(
  items: ReadonlyArray<WaOutboxItem>,
  options: { year: string; month: string; statusTab: WaOutboxFilterTab },
): WaOutboxItem[] {
  return items
    .filter(
      (item) =>
        matchesWitaPeriod(item.created_at, options) &&
        matchesWaOutboxStatusTab(item.status, options.statusTab),
    )
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
}

export interface PaginatedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Memecah daftar log terfilter menjadi halaman berukuran tetap (bawaan 30 item/halaman). */
export function paginateWaOutboxItems<T>(
  items: ReadonlyArray<T>,
  requestedPage: number,
  pageSize: number = WA_OUTBOX_PAGE_SIZE,
): PaginatedResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / safeSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(requestedPage || 1)));
  const start = (page - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    totalCount,
    page,
    pageSize: safeSize,
    totalPages,
  };
}
