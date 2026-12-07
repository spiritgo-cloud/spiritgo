import {
  ActivityLog,
  AppUser,
  CartItem,
  Category,
  DatabaseCleanupSelection,
  Order,
  OrderItem,
  OrderStatus,
  PosRawRow,
  Product,
  StockImportLog,
  StoreSettings,
  WaBridgeStatus,
  WaEventType,
  WaOutboxItem,
} from '../types/spiritgo';
import { isCustomProductImageUrl, resolveDatabaseCleanupSelection } from '../utils/databaseCleanup';
import { isStaffRole } from '../utils/permissions';
import { createProductIllustration } from '../utils/productArt';
import {
  createOfficialCategories,
  getOfficialCategoryMeta,
  upgradeLegacyCategoryOrder,
} from '../utils/officialCategories';
import {
  computePickupExpiryIso,
  formatMonthlyOrderCode,
  getOrderStatusMeta,
  getWaChangeEligibility,
  getWitaDateParts,
  normalizeIndoPhone,
  normalizeStoreSettings,
  resolveNextPreviousPrice,
  validateCheckoutEligibility,
  validateCheckoutWindow,
  validateIndoWaNumber,
} from '../utils/formatters';

export const SIM_STORAGE_KEY = 'spiritgo_sim_state_v3';
const LEGACY_STORAGE_KEYS = ['spiritgo_sim_state_v1', 'spiritgo_sim_state_v2'];

export interface SimUserRecord extends AppUser {
  password: string;
}

export interface SimulationState {
  users: SimUserRecord[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  stockImports: StockImportLog[];
  activityLogs: ActivityLog[];
  waOutbox: WaOutboxItem[];
  waBridgeStatus: WaBridgeStatus;
  currentUserId: string | null;
  orderPeriodYm: string;
  orderSeq: number;
}

function createDefaultWaBridgeStatus(nowIso: string): WaBridgeStatus {
  return {
    id: 1,
    connection_state: 'DISCONNECTED',
    connected_phone: '',
    qr_string: '',
    qr_updated_at: null,
    last_heartbeat_at: null,
    command: 'NONE',
    updated_at: nowIso,
  };
}

function createOrderOutboxPayload(
  order: Order,
  storeName: string,
  pickupLocation = 'Loket Koperasi',
): Record<string, unknown> {
  return {
    order_code: order.order_code,
    store_name: storeName,
    pickup_location: pickupLocation,
    member_name: order.member_name ?? 'Anggota',
    member_nik: order.member_nik ?? '-',
    total_harga: order.total_harga,
    notes: order.notes ?? '',
    expires_at: order.expires_at,
    cancelled_by: order.cancelled_by ?? undefined,
    item_count: order.items.reduce((sum, item) => sum + item.qty, 0),
    items: order.items.map((item) => ({
      nama: item.nama_barang_snapshot,
      kategori: item.kategori_snapshot,
      qty: item.qty,
      harga: item.harga_saat_pesan,
    })),
  };
}

function appendSimOutboxIfAbsent(
  outbox: WaOutboxItem[],
  params: {
    order: Order;
    storeName: string;
    pickupLocation?: string;
    eventType: WaEventType;
    targetUserId: string | null;
    targetPhone: string;
    emptyPhoneError: string;
    nowIso: string;
  },
): WaOutboxItem[] {
  if (
    outbox.some((item) => item.order_id === params.order.id && item.event_type === params.eventType)
  ) {
    return outbox;
  }
  const phone = params.targetPhone.trim();
  const hasPhone = phone.length > 0;
  const entry: WaOutboxItem = {
    id: `outbox-${params.order.id}-${params.eventType}-${Date.now()}`,
    order_id: params.order.id,
    event_type: params.eventType,
    target_user_id: params.targetUserId,
    target_phone: phone,
    payload: createOrderOutboxPayload(params.order, params.storeName, params.pickupLocation),
    message_body: null,
    status: hasPhone ? 'PENDING' : 'FAILED',
    attempts: hasPhone ? 0 : 3,
    max_attempts: 3,
    last_error: hasPhone ? null : params.emptyPhoneError,
    scheduled_at: params.nowIso,
    sent_at: null,
    created_at: params.nowIso,
    updated_at: params.nowIso,
  };
  return [entry, ...outbox];
}

function skipPendingOutboxForOrder(
  outbox: WaOutboxItem[],
  orderIds: Set<string>,
  reason: string,
  nowIso: string,
): WaOutboxItem[] {
  if (orderIds.size === 0) return outbox;
  return outbox.map((item) =>
    orderIds.has(item.order_id) &&
    (item.event_type === 'CHECKOUT_NOTIFY_ADMIN' || item.event_type === 'READY_NOTIFY_MEMBER') &&
    (item.status === 'PENDING' || item.status === 'FAILED')
      ? { ...item, status: 'SKIPPED', last_error: reason, updated_at: nowIso }
      : item,
  );
}

function addMinutesIso(base: Date, mins: number): string {
  return new Date(base.getTime() + mins * 60_000).toISOString();
}

/** Creates rich seeded demo state (sample products & sample orders) for testing/preview. */
export function createDemoSimulationState(nowMs: number = Date.now()): SimulationState {
  const now = new Date(nowMs);
  const { periodYm } = getWitaDateParts(nowMs);
  const prevMonthMs = new Date(nowMs - 32 * 24 * 60 * 60_000).getTime();
  const categories: Category[] = createOfficialCategories();

  const catColor = Object.fromEntries(categories.map((c) => [c.id, c.accent_color]));
  const mkProd = (
    kode_barang: string,
    category_id: string,
    nama_barang: string,
    deskripsi: string,
    harga_satuan: number,
    stok_tersedia: number,
  ): Product => ({
    kode_barang,
    category_id,
    nama_barang,
    deskripsi,
    harga_satuan,
    stok_tersedia,
    image_url: createProductIllustration(kode_barang, nama_barang, catColor[category_id]),
    is_active: true,
    updated_at: now.toISOString(),
  });

  const products: Product[] = [
    mkProd(
      'SMB-001',
      'cat-sembako',
      'Minyak Goreng Bimoli 2L',
      'Minyak goreng sawit kemasan pouch 2 liter untuk kebutuhan rumah tangga.',
      35000,
      18,
    ),
    mkProd(
      'SMB-002',
      'cat-sembako',
      'Beras Ramos Premium 5kg',
      'Beras pulen berkualitas pilihan koperasi dalam karung 5kg.',
      74000,
      12,
    ),
    mkProd(
      'SMB-003',
      'cat-sembako',
      'Gula Pasir Gulaku 1kg',
      'Gula tebu murni kemasan hijau 1kg.',
      17500,
      24,
    ),
    mkProd(
      'SMB-004',
      'cat-sembako',
      'Indomie Goreng (Paket 5 pcs)',
      'Paket hemat 5 bungkus mie instan favorit karyawan.',
      15500,
      4,
    ),
    mkProd(
      'SMB-005',
      'cat-sembako',
      'Telur Ayam Negeri 1kg',
      'Telur ayam segar pilihan koperasi isi ±16 butir.',
      29000,
      9,
    ),
    mkProd(
      'SBK-001',
      'cat-kebersihan',
      'Sabun Lifebuoy Cair 450ml',
      'Refill sabun mandi cair Total 10 perlindungan kuman.',
      22000,
      15,
    ),
    mkProd(
      'SBK-002',
      'cat-kebersihan',
      'Detergen Rinso Anti Noda 770g',
      'Detergen bubuk wangi segar untuk pakaian kerja.',
      24500,
      10,
    ),
    mkProd(
      'SBK-003',
      'cat-kebersihan',
      'Pasta Gigi Pepsodent 190g',
      'Pasta gigi pencegah berlubang ukuran keluarga.',
      14000,
      20,
    ),
    mkProd(
      'RKK-001',
      'cat-rokok',
      'Rokok Gudang Garam Surya 12',
      'Kemasan isi 12 batang.',
      26000,
      22,
    ),
    mkProd('RKK-002', 'cat-rokok', 'Sampoerna A Mild 16', 'Kemasan isi 16 batang.', 33000, 16),
    mkProd(
      'MNM-001',
      'cat-minuman',
      'Kopi Kapal Api Special 165g',
      'Kopi bubuk hitam murni kemasan 165 gram.',
      16000,
      25,
    ),
    mkProd(
      'MNM-002',
      'cat-minuman',
      'Teh Pucuk Harum 350ml',
      'Minuman teh melati dingin botol 350ml.',
      4000,
      48,
    ),
    mkProd(
      'MNM-003',
      'cat-minuman',
      'Biskuit Roma Kelapa 300g',
      'Biskuit kelapa renyah teman minum kopi/teh.',
      11500,
      0,
    ),
    mkProd(
      'ATK-001',
      'cat-atk',
      'Pulpen Standard AE7 Hitam',
      'Pulpen tinta hitam lancar untuk catatan kantor.',
      3500,
      40,
    ),
  ];

  const users: SimUserRecord[] = [
    {
      id: 'user-budi',
      nik: '10293',
      nama_lengkap: 'Budi Santoso',
      no_wa: '6281298765432',
      role: 'anggota',
      is_active: true,
      password: '123456',
      created_at: addMinutesIso(now, -1440),
    },
    {
      id: 'user-rina',
      nik: '10294',
      nama_lengkap: 'Rina Wijaya',
      no_wa: '6281377788899',
      role: 'anggota',
      is_active: true,
      password: '123456',
      created_at: addMinutesIso(now, -1200),
    },
    {
      id: 'user-kasir',
      nik: '90001',
      nama_lengkap: 'Siti Rahma (Admin)',
      no_wa: '6287771998277',
      role: 'admin',
      is_active: true,
      password: 'admin123',
      created_at: addMinutesIso(now, -2880),
    },
    {
      id: 'user-kasir-op',
      nik: '90002',
      nama_lengkap: 'Andi Pratama (Kasir)',
      no_wa: '6281398765432',
      role: 'kasir',
      is_active: true,
      password: 'kasir123',
      created_at: addMinutesIso(now, -2400),
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord-init-2',
      order_code: formatMonthlyOrderCode(2, nowMs),
      user_id: 'user-budi',
      member_name: 'Budi Santoso',
      member_nik: '10293',
      member_wa: '6281298765432',
      total_harga: 118000,
      status: 'PENDING',
      notes: 'Tolong bungkus terpisah antara sabun dan sembako ya bu.',
      expires_at: addMinutesIso(now, 95),
      wa_sent_at: null,
      created_at: addMinutesIso(now, -12),
      items: [
        {
          id: 'oi-1',
          order_id: 'ord-init-2',
          kode_barang: 'SMB-001',
          nama_barang_snapshot: 'Minyak Goreng Bimoli 2L',
          kategori_snapshot: 'Sembako',
          qty: 2,
          harga_saat_pesan: 35000,
        },
        {
          id: 'oi-2',
          order_id: 'ord-init-2',
          kode_barang: 'SBK-001',
          nama_barang_snapshot: 'Sabun Lifebuoy Cair 450ml',
          kategori_snapshot: 'Sabun & Kebersihan',
          qty: 1,
          harga_saat_pesan: 22000,
        },
        {
          id: 'oi-3',
          order_id: 'ord-init-2',
          kode_barang: 'RKK-001',
          nama_barang_snapshot: 'Rokok Gudang Garam Surya 12',
          kategori_snapshot: 'Rokok',
          qty: 1,
          harga_saat_pesan: 26000,
        },
      ],
    },
    {
      id: 'ord-init-1',
      order_code: formatMonthlyOrderCode(1, nowMs),
      user_id: 'user-rina',
      member_name: 'Rina Wijaya',
      member_nik: '10294',
      member_wa: '6281377788899',
      total_harga: 91500,
      status: 'SIAP_DIAMBIL',
      notes: '',
      expires_at: addMinutesIso(now, 65),
      ready_at: addMinutesIso(now, -5),
      wa_sent_at: addMinutesIso(now, -28),
      created_at: addMinutesIso(now, -30),
      items: [
        {
          id: 'oi-4',
          order_id: 'ord-init-1',
          kode_barang: 'SMB-002',
          nama_barang_snapshot: 'Beras Ramos Premium 5kg',
          kategori_snapshot: 'Sembako',
          qty: 1,
          harga_saat_pesan: 74000,
        },
        {
          id: 'oi-5',
          order_id: 'ord-init-1',
          kode_barang: 'SMB-003',
          nama_barang_snapshot: 'Gula Pasir Gulaku 1kg',
          kategori_snapshot: 'Sembako',
          qty: 1,
          harga_saat_pesan: 17500,
        },
      ],
    },
    {
      id: 'ord-init-prev',
      order_code: formatMonthlyOrderCode(39, prevMonthMs),
      user_id: 'user-budi',
      member_name: 'Budi Santoso',
      member_nik: '10293',
      member_wa: '6281298765432',
      total_harga: 35500,
      status: 'SELESAI',
      notes: '',
      expires_at: addMinutesIso(now, -1200),
      ready_at: addMinutesIso(now, -1290),
      wa_sent_at: new Date(prevMonthMs).toISOString(),
      completed_at: addMinutesIso(now, -1260),
      created_at: new Date(prevMonthMs).toISOString(),
      items: [
        {
          id: 'oi-6',
          order_id: 'ord-init-prev',
          kode_barang: 'MNM-001',
          nama_barang_snapshot: 'Kopi Kapal Api Special 165g',
          kategori_snapshot: 'Minuman & Snack',
          qty: 1,
          harga_saat_pesan: 16000,
        },
        {
          id: 'oi-7',
          order_id: 'ord-init-prev',
          kode_barang: 'MNM-002',
          nama_barang_snapshot: 'Teh Pucuk Harum 350ml',
          kategori_snapshot: 'Minuman & Snack',
          qty: 4,
          harga_saat_pesan: 4000,
        },
        {
          id: 'oi-8',
          order_id: 'ord-init-prev',
          kode_barang: 'ATK-001',
          nama_barang_snapshot: 'Pulpen Standard AE7 Hitam',
          kategori_snapshot: 'ATK & Lainnya',
          qty: 1,
          harga_saat_pesan: 3500,
        },
      ],
    },
  ];

  const settings: StoreSettings = normalizeStoreSettings({
    id: 1,
    updated_at: now.toISOString(),
  });

  const stockImports: StockImportLog[] = [
    {
      id: 'imp-1',
      imported_by: 'user-kasir',
      file_name: 'export_pos_harian_kemarin.xlsx',
      total_rows: 14,
      updated_count: 14,
      inserted_count: 0,
      created_at: addMinutesIso(now, -900),
    },
  ];

  const waOutbox: WaOutboxItem[] = [
    {
      id: 'outbox-init-1-ready',
      order_id: 'ord-init-1',
      event_type: 'READY_NOTIFY_MEMBER',
      target_user_id: 'user-rina',
      target_phone: '6281377788899',
      payload: createOrderOutboxPayload(orders[0], settings.store_name),
      message_body: 'Pesanan SPG-0900001 sudah SIAP DIAMBIL di loket koperasi.',
      status: 'SENT',
      attempts: 1,
      max_attempts: 3,
      last_error: null,
      scheduled_at: addMinutesIso(now, -5),
      sent_at: addMinutesIso(now, -4),
      created_at: addMinutesIso(now, -5),
      updated_at: addMinutesIso(now, -4),
    },
  ];

  return {
    users,
    categories,
    products,
    orders,
    settings,
    stockImports,
    activityLogs: [],
    waOutbox,
    waBridgeStatus: createDefaultWaBridgeStatus(now.toISOString()),
    currentUserId: null,
    orderPeriodYm: periodYm,
    orderSeq: 3,
  };
}

/**
 * Creates a clean initial state ready for live cooperative operations:
 * preserves accounts, categories, and store settings with 0 products and 0 transactions.
 */
export function createInitialSimulationState(nowMs: number = Date.now()): SimulationState {
  const demo = createDemoSimulationState(nowMs);
  return {
    ...demo,
    products: [],
    orders: [],
    stockImports: [],
    activityLogs: [],
    waOutbox: [],
    waBridgeStatus: createDefaultWaBridgeStatus(new Date(nowMs).toISOString()),
    orderPeriodYm: getWitaDateParts(nowMs).periodYm,
    orderSeq: 1,
  };
}

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function clearStoredCartsAndLegacyKeys(): void {
  if (!hasStorage()) return;
  for (const oldKey of LEGACY_STORAGE_KEYS) {
    window.localStorage.removeItem(oldKey);
  }
  const cartKeys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith('spiritgo_cart_')) {
      cartKeys.push(key);
    }
  }
  for (const key of cartKeys) {
    window.localStorage.removeItem(key);
  }
}

export function loadSimState(): SimulationState {
  if (!hasStorage()) return createInitialSimulationState();
  const raw = window.localStorage.getItem(SIM_STORAGE_KEY);
  if (!raw) {
    clearStoredCartsAndLegacyKeys();
    const initial = createInitialSimulationState();
    saveSimState(initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(raw) as SimulationState;
    let mutated = false;
    if (parsed.settings?.admin_wa_number === '6281234567890') {
      parsed.settings.admin_wa_number = '6287771998277';
      parsed.users = parsed.users.map((u) =>
        u.id === 'user-kasir' && u.no_wa === '6281234567890' ? { ...u, no_wa: '6287771998277' } : u,
      );
      mutated = true;
    }
    const catColors = new Map((parsed.categories ?? []).map((c) => [c.id, c.accent_color]));
    if (Array.isArray(parsed.products)) {
      parsed.products = parsed.products.map((p) => {
        if (!p.image_url || p.image_url.startsWith('data:image/svg+xml')) {
          const upgraded = createProductIllustration(
            p.kode_barang,
            p.nama_barang,
            catColors.get(p.category_id) ?? '#ff5406',
          );
          if (upgraded !== p.image_url) {
            mutated = true;
            return { ...p, image_url: upgraded };
          }
        }
        return p;
      });
    }
    if (parsed.settings) {
      const normalized = normalizeStoreSettings(parsed.settings);
      if (JSON.stringify(normalized) !== JSON.stringify(parsed.settings)) {
        parsed.settings = normalized;
        mutated = true;
      }
    }
    if (!parsed.orderPeriodYm) {
      const currentPeriod = getWitaDateParts().periodYm;
      parsed.orderPeriodYm = currentPeriod;
      parsed.orderSeq = Math.max(1, (parsed.orders?.length ?? 0) + 1);
      if (Array.isArray(parsed.orders)) {
        parsed.orders = parsed.orders.map((o, idx) => {
          if (/^SPG-\d{3}$/.test(o.order_code)) {
            const seq = Math.max(1, parsed.orders.length - idx);
            const ts = Date.parse(o.created_at) || Date.now();
            return { ...o, order_code: formatMonthlyOrderCode(seq, ts) };
          }
          return o;
        });
      }
      mutated = true;
    }
    if (
      Array.isArray(parsed.products) &&
      parsed.products.length === 0 &&
      Array.isArray(parsed.orders) &&
      parsed.orders.length === 0 &&
      Array.isArray(parsed.categories) &&
      parsed.categories.length < 17
    ) {
      parsed.categories = createOfficialCategories();
      mutated = true;
    } else if (Array.isArray(parsed.categories)) {
      const upgradedCats = upgradeLegacyCategoryOrder(parsed.categories);
      if (upgradedCats.changed) {
        parsed.categories = upgradedCats.categories;
        mutated = true;
      }
    }
    if (!Array.isArray(parsed.activityLogs)) {
      parsed.activityLogs = [];
      mutated = true;
    }
    if (parsed.settings) {
      if (parsed.settings.wa_auto_checkout_kasir === undefined) {
        parsed.settings.wa_auto_checkout_kasir = true;
        mutated = true;
      }
      if (parsed.settings.wa_auto_ready_member === undefined) {
        parsed.settings.wa_auto_ready_member = true;
        mutated = true;
      }
      if (!parsed.settings.wa_speed_preset) {
        parsed.settings.wa_speed_preset = 'NORMAL';
        mutated = true;
      }
    }
    if (!Array.isArray(parsed.waOutbox)) {
      parsed.waOutbox = [];
      mutated = true;
    }
    if (!parsed.waBridgeStatus) {
      parsed.waBridgeStatus = createDefaultWaBridgeStatus(new Date().toISOString());
      mutated = true;
    }
    if (mutated) saveSimState(parsed);
    return parsed;
  } catch {
    const initial = createInitialSimulationState();
    saveSimState(initial);
    return initial;
  }
}

export function saveSimState(state: SimulationState): void {
  if (!hasStorage()) return;
  window.localStorage.setItem(SIM_STORAGE_KEY, JSON.stringify(state));
}

export function resetSimState(includeDemoData = false): SimulationState {
  clearStoredCartsAndLegacyKeys();
  const initial = includeDemoData ? createDemoSimulationState() : createInitialSimulationState();
  saveSimState(initial);
  return initial;
}

/** Menghapus seluruh antrean & log WA outbox tanpa mengganggu pesanan. */
export function simClearWaOutbox(state: SimulationState, persist = true): SimulationState {
  const next: SimulationState = { ...state, waOutbox: [] };
  if (persist) saveSimState(next);
  return next;
}

/** Menghapus seluruh log aktivitas staff tanpa mengganggu data operasional. */
export function simClearActivityLogs(state: SimulationState, persist = true): SimulationState {
  const next: SimulationState = { ...state, activityLogs: [] };
  if (persist) saveSimState(next);
  return next;
}

/** Menghapus riwayat import POS tanpa mengubah stok atau katalog produk. */
export function simClearStockImports(state: SimulationState, persist = true): SimulationState {
  const next: SimulationState = { ...state, stockImports: [] };
  if (persist) saveSimState(next);
  return next;
}

/** Mengosongkan cache `wa_jid` pada seluruh user tanpa mengubah `no_wa`. */
export function simClearWaJidCache(state: SimulationState, persist = true): SimulationState {
  const next: SimulationState = {
    ...state,
    users: state.users.map((u) => (u.wa_jid ? { ...u, wa_jid: null } : u)),
  };
  if (persist) saveSimState(next);
  return next;
}

/** Menghapus label promo Hemat X% (`harga_sebelumnya = null`) pada seluruh produk. */
export function simClearPriceDrops(
  state: SimulationState,
  nowMs = Date.now(),
  persist = true,
): SimulationState {
  const nowIso = new Date(nowMs).toISOString();
  const next: SimulationState = {
    ...state,
    products: state.products.map((p) =>
      p.harga_sebelumnya != null ? { ...p, harga_sebelumnya: null, updated_at: nowIso } : p,
    ),
  };
  if (persist) saveSimState(next);
  return next;
}

/** Mengembalikan foto produk kustom ke ilustrasi bawaan tanpa menghapus barang maupun pesanan. */
export function simClearProductPhotos(
  state: SimulationState,
  nowMs = Date.now(),
  persist = true,
): SimulationState {
  const nowIso = new Date(nowMs).toISOString();
  const catColorMap = new Map(state.categories.map((c) => [c.id, c.accent_color]));
  const next: SimulationState = {
    ...state,
    products: state.products.map((p) => {
      if (!isCustomProductImageUrl(p.image_url)) return p;
      return {
        ...p,
        image_url: createProductIllustration(
          p.kode_barang,
          p.nama_barang,
          catColorMap.get(p.category_id) ?? '#ff5406',
        ),
        updated_at: nowIso,
      };
    }),
  };
  if (persist) saveSimState(next);
  return next;
}

/**
 * Mengosongkan katalog produk sekaligus transaksi terkait dan counter order,
 * tanpa ikut menghapus riwayat import POS atau log aktivitas kecuali diminta terpisah.
 */
export function simClearCatalogAndTransactions(
  state: SimulationState,
  nowMs = Date.now(),
  persist = true,
): SimulationState {
  clearStoredCartsAndLegacyKeys();
  const next: SimulationState = {
    ...state,
    products: [],
    orders: [],
    waOutbox: [],
    orderPeriodYm: getWitaDateParts(nowMs).periodYm,
    orderSeq: 1,
  };
  if (persist) saveSimState(next);
  return next;
}

/**
 * Menghapus transaksi pesanan sambil mengembalikan stok pesanan aktif (`PENDING`/`SIAP_DIAMBIL`)
 * serta mereset nomor antrian order kembali ke awal (`00001`).
 */
export function simClearTransactionsOnly(
  state: SimulationState,
  nowMs = Date.now(),
  persist = true,
): SimulationState {
  const products = state.products.map((p) => ({ ...p }));
  const prodMap = new Map(products.map((p) => [p.kode_barang, p]));
  const nowIso = new Date(nowMs).toISOString();

  for (const order of state.orders) {
    if (order.status === 'PENDING' || order.status === 'SIAP_DIAMBIL') {
      for (const item of order.items) {
        const prod = prodMap.get(item.kode_barang);
        if (prod) {
          prod.stok_tersedia += item.qty;
          prod.updated_at = nowIso;
        }
      }
    }
  }

  const next: SimulationState = {
    ...state,
    products,
    orders: [],
    waOutbox: [],
    orderPeriodYm: getWitaDateParts(nowMs).periodYm,
    orderSeq: 1,
  };
  if (persist) saveSimState(next);
  return next;
}

/** Menjalankan pembersihan database simulasi secara selektif sesuai aturan ketergantungan. */
export function simClearSelectedData(
  state: SimulationState,
  rawSelection: DatabaseCleanupSelection,
  nowMs = Date.now(),
): SimulationState {
  const resolved = resolveDatabaseCleanupSelection(rawSelection);
  let next = state;

  if (resolved.clearWaOutbox && !resolved.clearTransactions) {
    next = simClearWaOutbox(next, false);
  }
  if (resolved.clearActivityLogs) {
    next = simClearActivityLogs(next, false);
  }
  if (resolved.clearStockImports) {
    next = simClearStockImports(next, false);
  }
  if (resolved.clearWaJidCache) {
    next = simClearWaJidCache(next, false);
  }
  if (resolved.clearProducts) {
    next = simClearCatalogAndTransactions(next, nowMs, false);
  } else {
    if (resolved.clearTransactions) {
      next = simClearTransactionsOnly(next, nowMs, false);
    }
    if (resolved.clearPriceDrops) {
      next = simClearPriceDrops(next, nowMs, false);
    }
    if (resolved.clearProductPhotos) {
      next = simClearProductPhotos(next, nowMs, false);
    }
  }

  saveSimState(next);
  return next;
}

export function simVerifyUserPassword(
  state: SimulationState,
  userId: string,
  password: string,
): boolean {
  if (!password) return false;
  const found = state.users.find((u) => u.id === userId && u.is_active);
  return Boolean(found && found.password === password);
}

export function stripPassword(u: SimUserRecord): AppUser {
  const { password: _pwd, ...rest } = u;
  return rest;
}

export function simExpireOverdueOrders(
  state: SimulationState,
  nowMs = Date.now(),
): {
  state: SimulationState;
  expiredCount: number;
} {
  let expiredCount = 0;
  const products = state.products.map((p) => ({ ...p }));
  const prodMap = new Map(products.map((p) => [p.kode_barang, p]));

  const expiredOrderIds = new Set<string>();
  const nowIso = new Date(nowMs).toISOString();

  const orders = state.orders.map((order) => {
    if (
      (order.status === 'PENDING' || order.status === 'SIAP_DIAMBIL') &&
      new Date(order.expires_at).getTime() <= nowMs
    ) {
      expiredCount += 1;
      expiredOrderIds.add(order.id);
      for (const item of order.items) {
        const prod = prodMap.get(item.kode_barang);
        if (prod) {
          prod.stok_tersedia += item.qty;
          prod.updated_at = nowIso;
        }
      }
      return { ...order, status: 'KADALUARSA' as OrderStatus };
    }
    return order;
  });

  if (expiredCount === 0) return { state, expiredCount: 0 };
  let waOutbox = skipPendingOutboxForOrder(
    state.waOutbox ?? [],
    expiredOrderIds,
    'Pesanan otomatis kadaluarsa.',
    nowIso,
  );
  if (state.settings.wa_auto_expired_member) {
    for (const order of orders) {
      if (!expiredOrderIds.has(order.id)) continue;
      const member = state.users.find((u) => u.id === order.user_id);
      const phone = order.member_wa ?? member?.no_wa ?? '';
      waOutbox = appendSimOutboxIfAbsent(waOutbox, {
        order,
        storeName: state.settings.store_name,
        pickupLocation: state.settings.pickup_location_note,
        eventType: 'EXPIRED_NOTIFY_MEMBER',
        targetUserId: order.user_id,
        targetPhone: phone,
        emptyPhoneError: 'Nomor WA anggota belum diisi di Data Anggota.',
        nowIso,
      });
    }
  }
  const next = { ...state, products, orders, waOutbox };
  saveSimState(next);
  return { state: next, expiredCount };
}

export function simCheckoutOrder(
  state: SimulationState,
  user: AppUser,
  cartItems: CartItem[],
  notes: string,
  nowMs = Date.now(),
): { state: SimulationState; order: Order } {
  if (!user.is_active) {
    throw new Error('Akun Anda sudah dinonaktifkan oleh Admin.');
  }
  const windowCheck = validateCheckoutWindow(state.settings, nowMs);
  if (!windowCheck.allowed) {
    throw new Error(windowCheck.message || 'Pemesanan pre-order koperasi sedang ditutup.');
  }
  if (cartItems.length === 0) {
    throw new Error('Keranjang belanja masih kosong.');
  }

  const activeMemberOrdersCount = state.orders.filter(
    (o) => o.user_id === user.id && (o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL'),
  ).length;
  const activeLimitCheck = validateCheckoutEligibility(
    {
      max_active_orders_per_member: state.settings.max_active_orders_per_member,
      min_order_amount: 0,
    },
    activeMemberOrdersCount,
    0,
  );
  if (!activeLimitCheck.allowed) {
    throw new Error(activeLimitCheck.message);
  }

  const products = state.products.map((p) => ({ ...p }));
  const prodMap = new Map(products.map((p) => [p.kode_barang, p]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));

  let totalHarga = 0;
  const currentPeriodYm = getWitaDateParts(nowMs).periodYm;
  const nextSeq = state.orderPeriodYm === currentPeriodYm ? state.orderSeq : 1;
  const orderId = `ord-${nowMs}-${nextSeq}`;
  const orderCode = formatMonthlyOrderCode(nextSeq, nowMs);
  const builtItems: OrderItem[] = [];

  for (let i = 0; i < cartItems.length; i++) {
    const req = cartItems[i];
    if (!Number.isInteger(req.qty) || req.qty <= 0) {
      throw new Error('Jumlah item harus berupa bilangan bulat lebih dari 0.');
    }
    const prod = prodMap.get(req.kode_barang);
    if (!prod || !prod.is_active) {
      throw new Error(`Produk ${req.kode_barang} tidak tersedia.`);
    }
    if (prod.stok_tersedia < req.qty) {
      throw new Error(
        `Maaf, stok "${prod.nama_barang}" baru saja habis/tersisa ${prod.stok_tersedia} pcs.`,
      );
    }
    prod.stok_tersedia -= req.qty;
    prod.updated_at = new Date(nowMs).toISOString();
    totalHarga += prod.harga_satuan * req.qty;

    builtItems.push({
      id: `oi-${nowMs}-${i}`,
      order_id: orderId,
      kode_barang: prod.kode_barang,
      nama_barang_snapshot: prod.nama_barang,
      kategori_snapshot: catMap.get(prod.category_id)?.nama_kategori ?? 'Lainnya',
      qty: req.qty,
      harga_saat_pesan: prod.harga_satuan,
    });
  }

  const minAmountCheck = validateCheckoutEligibility(
    {
      max_active_orders_per_member: 0,
      min_order_amount: state.settings.min_order_amount,
    },
    0,
    totalHarga,
  );
  if (!minAmountCheck.allowed) {
    throw new Error(minAmountCheck.message);
  }

  const expiresAtIso = computePickupExpiryIso(
    nowMs,
    state.settings.pickup_expiry_minutes,
    state.settings.closing_time,
    state.settings.opening_time,
  );
  const newOrder: Order = {
    id: orderId,
    order_code: orderCode,
    user_id: user.id,
    member_name: user.nama_lengkap,
    member_nik: user.nik,
    member_wa: user.no_wa,
    total_harga: totalHarga,
    status: 'PENDING',
    notes: notes.trim(),
    expires_at: expiresAtIso,
    wa_sent_at: null,
    created_at: new Date(nowMs).toISOString(),
    items: builtItems,
  };

  const nowIso = new Date(nowMs).toISOString();
  const nextWaOutbox =
    state.settings.wa_auto_checkout_kasir !== false
      ? appendSimOutboxIfAbsent(state.waOutbox ?? [], {
          order: newOrder,
          storeName: state.settings.store_name,
          pickupLocation: state.settings.pickup_location_note,
          eventType: 'CHECKOUT_NOTIFY_ADMIN',
          targetUserId: null,
          targetPhone: state.settings.admin_wa_number,
          emptyPhoneError: 'Nomor WA kasir belum diatur di Pengaturan Toko.',
          nowIso,
        })
      : (state.waOutbox ?? []);

  const next: SimulationState = {
    ...state,
    products,
    orders: [newOrder, ...state.orders],
    waOutbox: nextWaOutbox,
    orderPeriodYm: currentPeriodYm,
    orderSeq: nextSeq + 1,
  };
  saveSimState(next);
  return { state: next, order: newOrder };
}

export function simUpdateOrderStatus(
  state: SimulationState,
  orderId: string,
  newStatus: OrderStatus,
  actor: AppUser,
  nowMs = Date.now(),
): { state: SimulationState; order: Order } {
  const existing = state.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error('Pesanan tidak ditemukan.');

  if (!isStaffRole(actor.role)) {
    if (existing.user_id !== actor.id) throw new Error('Akses ditolak.');
    if (newStatus !== 'DIBATALKAN' || existing.status !== 'PENDING') {
      throw new Error('Anggota hanya bisa membatalkan pesanan yang masih Menunggu Disiapkan.');
    }
  }

  if (['SELESAI', 'DIBATALKAN', 'KADALUARSA'].includes(existing.status)) {
    throw new Error('Pesanan sudah berstatus final.');
  }

  const products = state.products.map((p) => ({ ...p }));
  const prodMap = new Map(products.map((p) => [p.kode_barang, p]));

  if (newStatus === 'DIBATALKAN' || newStatus === 'KADALUARSA') {
    for (const item of existing.items) {
      const prod = prodMap.get(item.kode_barang);
      if (prod) {
        prod.stok_tersedia += item.qty;
        prod.updated_at = new Date(nowMs).toISOString();
      }
    }
  }

  const nowIso = new Date(nowMs).toISOString();
  const updatedOrder: Order = {
    ...existing,
    status: newStatus,
    ready_at: newStatus === 'SIAP_DIAMBIL' ? (existing.ready_at ?? nowIso) : existing.ready_at,
    completed_at: newStatus === 'SELESAI' ? nowIso : existing.completed_at,
    cancelled_by: newStatus === 'DIBATALKAN' ? actor.role : existing.cancelled_by,
  };

  const orders = state.orders.map((o) => (o.id === orderId ? updatedOrder : o));
  let waOutbox = state.waOutbox ?? [];
  if (newStatus === 'SELESAI' || newStatus === 'DIBATALKAN' || newStatus === 'KADALUARSA') {
    waOutbox = skipPendingOutboxForOrder(
      waOutbox,
      new Set([updatedOrder.id]),
      `Pesanan sudah berstatus final (${newStatus}).`,
      nowIso,
    );
  }
  if (newStatus === 'SIAP_DIAMBIL' && state.settings.wa_auto_ready_member !== false) {
    const member = state.users.find((u) => u.id === updatedOrder.user_id);
    const phone = updatedOrder.member_wa ?? member?.no_wa ?? '';
    waOutbox = appendSimOutboxIfAbsent(waOutbox, {
      order: updatedOrder,
      storeName: state.settings.store_name,
      pickupLocation: state.settings.pickup_location_note,
      eventType: 'READY_NOTIFY_MEMBER',
      targetUserId: updatedOrder.user_id,
      targetPhone: phone,
      emptyPhoneError: 'Nomor WA anggota belum diisi di Data Anggota.',
      nowIso,
    });
  }
  if (
    newStatus === 'DIBATALKAN' &&
    isStaffRole(actor.role) &&
    state.settings.wa_auto_cancelled_member
  ) {
    const member = state.users.find((u) => u.id === updatedOrder.user_id);
    const phone = updatedOrder.member_wa ?? member?.no_wa ?? '';
    waOutbox = appendSimOutboxIfAbsent(waOutbox, {
      order: updatedOrder,
      storeName: state.settings.store_name,
      pickupLocation: state.settings.pickup_location_note,
      eventType: 'CANCELLED_NOTIFY_MEMBER',
      targetUserId: updatedOrder.user_id,
      targetPhone: phone,
      emptyPhoneError: 'Nomor WA anggota belum diisi di Data Anggota.',
      nowIso,
    });
  }

  const next = { ...state, products, orders, waOutbox };
  saveSimState(next);
  return { state: next, order: updatedOrder };
}

export function simRetryWaOutboxItem(
  state: SimulationState,
  outboxId: string,
  actor: AppUser,
  nowMs = Date.now(),
): { state: SimulationState; item: WaOutboxItem } {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat mengirim ulang antrean WA.');
  }
  const existing = (state.waOutbox ?? []).find((q) => q.id === outboxId);
  if (!existing) throw new Error('Data antrean WhatsApp tidak ditemukan.');

  const order = state.orders.find((o) => o.id === existing.order_id);
  if (
    order &&
    (existing.event_type === 'CHECKOUT_NOTIFY_ADMIN' ||
      existing.event_type === 'READY_NOTIFY_MEMBER') &&
    ['SELESAI', 'DIBATALKAN', 'KADALUARSA'].includes(order.status)
  ) {
    throw new Error(`Pesanan sudah berstatus final (${order.status}). Tidak dapat dikirim ulang.`);
  }
  if (order && existing.event_type === 'CANCELLED_NOTIFY_MEMBER' && order.status !== 'DIBATALKAN') {
    throw new Error(`Status pesanan tidak lagi Dibatalkan (${order.status}).`);
  }
  if (order && existing.event_type === 'EXPIRED_NOTIFY_MEMBER' && order.status !== 'KADALUARSA') {
    throw new Error(`Status pesanan tidak lagi Kadaluarsa (${order.status}).`);
  }

  const freshPhone =
    existing.event_type === 'CHECKOUT_NOTIFY_ADMIN'
      ? (state.settings.admin_wa_number ?? '').trim()
      : (
          state.users.find((u) => u.id === existing.target_user_id)?.no_wa ??
          order?.member_wa ??
          ''
        ).trim();

  if (!freshPhone) {
    throw new Error(
      'Nomor WhatsApp tujuan masih kosong. Perbarui nomor di Pengaturan/Data Anggota terlebih dahulu.',
    );
  }

  const nowIso = new Date(nowMs).toISOString();
  const updated: WaOutboxItem = {
    ...existing,
    target_phone: freshPhone,
    status: 'PENDING',
    attempts: 0,
    last_error: null,
    scheduled_at: nowIso,
    updated_at: nowIso,
  };
  const waOutbox = (state.waOutbox ?? []).map((q) => (q.id === outboxId ? updated : q));
  const next = { ...state, waOutbox };
  saveSimState(next);
  return { state: next, item: updated };
}

export function simRequestWaBridgeLogout(
  state: SimulationState,
  actor: AppUser,
  nowMs = Date.now(),
): { state: SimulationState; bridgeStatus: WaBridgeStatus } {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat mengatur sesi WhatsApp Bridge.');
  }
  const nowIso = new Date(nowMs).toISOString();
  const bridgeStatus: WaBridgeStatus = {
    ...(state.waBridgeStatus ?? createDefaultWaBridgeStatus(nowIso)),
    command: 'LOGOUT',
    updated_at: nowIso,
  };
  const next = { ...state, waBridgeStatus: bridgeStatus };
  saveSimState(next);
  return { state: next, bridgeStatus };
}

export function simUpsertPosStock(
  state: SimulationState,
  rows: PosRawRow[],
  fileName: string,
  actor: AppUser,
  nowMs = Date.now(),
): { state: SimulationState; updated: number; inserted: number } {
  const categories = state.categories.map((c) => ({ ...c }));
  let defaultCat = categories.find((c) => c.nama_kategori.toLowerCase() === 'lainnya');
  if (!defaultCat) {
    defaultCat = {
      id: `cat-lainnya-${nowMs}`,
      nama_kategori: 'Lainnya',
      icon_name: 'Layers',
      accent_color: '#bd4be5',
      urutan: 99,
    };
    categories.push(defaultCat);
  }

  const products = state.products.map((p) => ({ ...p }));
  const prodIndex = new Map(products.map((p, idx) => [p.kode_barang.toUpperCase(), idx]));
  let updated = 0;
  let inserted = 0;
  const nowIso = new Date(nowMs).toISOString();

  for (const row of rows) {
    const kode = row.kode_barang.trim();
    const nama = row.nama_barang.trim();
    const katName = row.kategori?.trim();
    if (!kode || !nama) continue;

    let cat: Category | undefined;
    if (katName) {
      cat = categories.find((c) => c.nama_kategori.toLowerCase() === katName.toLowerCase());
      if (!cat) {
        const official = getOfficialCategoryMeta(katName);
        cat = {
          id: official?.id ?? `cat-${Date.now()}-${categories.length}`,
          nama_kategori: official?.nama_kategori ?? katName,
          icon_name: official?.icon_name ?? 'Package',
          accent_color: official?.accent_color ?? '#00a9dd',
          urutan: official?.urutan ?? categories.length + 1,
        };
        categories.push(cat);
      }
    }

    const existingIdx = prodIndex.get(kode.toUpperCase());
    if (existingIdx !== undefined) {
      const prev = products[existingIdx];
      products[existingIdx] = {
        ...prev,
        nama_barang: nama,
        category_id: cat ? cat.id : prev.category_id,
        harga_sebelumnya: resolveNextPreviousPrice(prev, row.harga_satuan),
        harga_satuan: row.harga_satuan,
        stok_tersedia: row.stok_akhir,
        is_active: true,
        updated_at: nowIso,
      };
      updated += 1;
    } else {
      const resolvedCat = cat ?? defaultCat;
      const newProd: Product = {
        kode_barang: kode,
        category_id: resolvedCat.id,
        nama_barang: nama,
        deskripsi: '',
        harga_satuan: row.harga_satuan,
        harga_sebelumnya: null,
        stok_tersedia: row.stok_akhir,
        image_url: createProductIllustration(kode, nama, resolvedCat.accent_color),
        is_active: true,
        updated_at: nowIso,
      };
      products.push(newProd);
      prodIndex.set(kode.toUpperCase(), products.length - 1);
      inserted += 1;
    }
  }

  const log: StockImportLog = {
    id: `imp-${nowMs}`,
    imported_by: actor.id,
    file_name: fileName,
    total_rows: updated + inserted,
    updated_count: updated,
    inserted_count: inserted,
    created_at: nowIso,
  };

  const next: SimulationState = {
    ...state,
    categories,
    products,
    stockImports: [log, ...state.stockImports],
  };
  saveSimState(next);
  return { state: next, updated, inserted };
}

export function simAppendActivityLog(
  state: SimulationState,
  entry: Omit<ActivityLog, 'id' | 'created_at'>,
  nowMs = Date.now(),
): SimulationState {
  const newLog: ActivityLog = {
    ...entry,
    id: `log-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    created_at: new Date(nowMs).toISOString(),
  };
  const next: SimulationState = {
    ...state,
    activityLogs: [newLog, ...(state.activityLogs ?? [])].slice(0, 500),
  };
  saveSimState(next);
  return next;
}

export function assertUniqueActiveSimWa(
  state: SimulationState,
  normalizedWa: string,
  excludeUserId?: string,
): void {
  if (!normalizedWa) return;
  const duplicate = state.users.some(
    (u) => u.id !== excludeUserId && u.is_active && normalizeIndoPhone(u.no_wa) === normalizedWa,
  );
  if (duplicate) {
    throw new Error(`Nomor WhatsApp ${normalizedWa} sudah digunakan oleh akun anggota aktif lain.`);
  }
}

function getActiveSimUser(state: SimulationState, userId: string): SimUserRecord {
  const target = state.users.find((u) => u.id === userId);
  if (!target || !target.is_active) {
    throw new Error('Profil akun tidak ditemukan atau sedang dinonaktifkan.');
  }
  return target;
}

function applySimUserWhatsappChange(
  state: SimulationState,
  userId: string,
  normalizedWa: string,
  waUpdatedAtIso: string | null,
  persist: boolean,
): { state: SimulationState; user: AppUser } {
  let updatedRecord: SimUserRecord | null = null;
  const users = state.users.map((u) => {
    if (u.id !== userId) return u;
    updatedRecord = {
      ...u,
      no_wa: normalizedWa,
      wa_jid: null,
      ...(waUpdatedAtIso ? { wa_updated_at: waUpdatedAtIso } : {}),
    };
    return updatedRecord;
  });
  if (!updatedRecord) {
    throw new Error('Profil akun tidak ditemukan.');
  }
  const orders = state.orders.map((o) =>
    o.user_id === userId ? { ...o, member_wa: normalizedWa } : o,
  );
  const next: SimulationState = { ...state, users, orders };
  if (persist) saveSimState(next);
  return { state: next, user: stripPassword(updatedRecord) };
}

/** Mengisi nomor WhatsApp perdana pada onboarding login (tidak membakar jatah cooldown). */
export function simCompleteOwnWhatsapp(
  state: SimulationState,
  userId: string,
  waNumber: string,
  persist = true,
): { state: SimulationState; user: AppUser } {
  const waCheck = validateIndoWaNumber(waNumber, 'Nomor WhatsApp');
  if (!waCheck.valid) {
    throw new Error(waCheck.error ?? 'Nomor WhatsApp tidak valid.');
  }

  const target = getActiveSimUser(state, userId);
  if (validateIndoWaNumber(target.no_wa).valid) {
    throw new Error('Nomor WhatsApp Anda sudah terdaftar. Silakan ubah melalui menu Profil.');
  }
  assertUniqueActiveSimWa(state, waCheck.normalized, userId);

  return applySimUserWhatsappChange(state, userId, waCheck.normalized, null, persist);
}

/** Mengubah nomor WhatsApp mandiri dari menu Profil dengan batasan pesanan aktif & cooldown 30 hari. */
export function simUpdateOwnWhatsapp(
  state: SimulationState,
  userId: string,
  newWaNumber: string,
  nowMs = Date.now(),
  persist = true,
): { state: SimulationState; user: AppUser } {
  const waCheck = validateIndoWaNumber(newWaNumber, 'Nomor WhatsApp Baru');
  if (!waCheck.valid) {
    throw new Error(waCheck.error ?? 'Nomor WhatsApp Baru tidak valid.');
  }

  const target = getActiveSimUser(state, userId);
  if (normalizeIndoPhone(target.no_wa) === waCheck.normalized) {
    throw new Error('Nomor WhatsApp baru tidak boleh sama dengan nomor yang sedang terdaftar.');
  }

  const activeOrderCount = state.orders.filter(
    (o) => o.user_id === userId && getOrderStatusMeta(o.status).isActive,
  ).length;
  const eligibility = getWaChangeEligibility({
    waUpdatedAt: target.wa_updated_at ?? null,
    activeOrderCount,
    nowMs,
  });
  if (!eligibility.allowed) {
    throw new Error(eligibility.reason ?? 'Perubahan nomor WhatsApp belum diizinkan saat ini.');
  }

  assertUniqueActiveSimWa(state, waCheck.normalized, userId);

  return applySimUserWhatsappChange(
    state,
    userId,
    waCheck.normalized,
    new Date(nowMs).toISOString(),
    persist,
  );
}
