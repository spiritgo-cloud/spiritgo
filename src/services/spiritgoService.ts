import {
  ActivityLog,
  ActivityLogCategory,
  AppUser,
  CartItem,
  Category,
  DataBackendMode,
  DatabaseCleanupSelection,
  Order,
  OrderStatus,
  PosRawRow,
  Product,
  StockImportLog,
  StoreSettings,
  UserRole,
  WaBridgeStatus,
  WaOutboxItem,
} from '../types/spiritgo';
import {
  countSelectedCleanupTargets,
  getDatabaseCleanupConfirmationSpec,
  resolveDatabaseCleanupSelection,
} from '../utils/databaseCleanup';
import {
  canActorCreateRole,
  canActorManageTargetUser,
  canActorViewUser,
  isAdminOnlyRole,
  isStaffRole,
} from '../utils/permissions';
import {
  ArchivePeriodOptions,
  WA_OUTBOX_PAGE_SIZE,
  WaOutboxFilterTab,
  WaOutboxStatusSummary,
  filterWaOutboxItems,
  getOrderWitaPeriodYm,
  getWitaDateParts,
  getWitaPeriodOptions,
  getWitaPeriodRangeIso,
  nikToInternalEmail,
  normalizeIndoPhone,
  normalizeLowStockThreshold,
  normalizeMinPromoDiscountPercent,
  normalizeOperatingDays,
  normalizeStoreSettings,
  paginateWaOutboxItems,
  resolveNextPreviousPrice,
  summarizeWaOutbox,
  validateAdminWaNumber,
  validateIndoWaNumber,
  validateOptionalIndoWaNumber,
  validatePasswordPolicy,
} from '../utils/formatters';
import {
  blobToDataUrl,
  buildFixedProductImagePath,
  compressProductImage,
  CompressedImageResult,
} from '../utils/imageOptimizer';
import { upgradeLegacyCategoryOrder } from '../utils/officialCategories';
import { createProductIllustration } from '../utils/productArt';
import {
  createEphemeralSupabaseClient,
  getSupabaseClient,
  isSupabaseConfigured,
} from './supabaseClient';
import {
  SIM_STORAGE_KEY,
  assertUniqueActiveSimWa,
  loadSimState,
  resetSimState,
  saveSimState,
  simAppendActivityLog,
  simCheckoutOrder,
  simClearSelectedData,
  simCompleteOwnWhatsapp,
  simExpireOverdueOrders,
  simRequestWaBridgeLogout,
  simRetryWaOutboxItem,
  simUpdateOrderStatus,
  simUpdateOwnWhatsapp,
  simUpsertPosStock,
  simVerifyUserPassword,
  stripPassword,
} from './localSimulationAdapter';

export interface BootstrapPayload {
  categories: Category[];
  products: Product[];
  orders: Order[];
  users: AppUser[];
  settings: StoreSettings;
  stockImports: StockImportLog[];
  activityLogs: ActivityLog[];
  waOutbox: WaOutboxItem[];
  waBridgeStatus: WaBridgeStatus | null;
}

export function getBackendMode(): DataBackendMode {
  return isSupabaseConfigured ? 'supabase' : 'simulation';
}

export async function loginWithNik(nik: string, password: string): Promise<AppUser> {
  const cleanNik = nik.trim();
  if (!cleanNik || !password) {
    throw new Error('Nomor Anggota dan password wajib diisi.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const found = state.users.find(
      (u) => u.nik.toLowerCase() === cleanNik.toLowerCase() && u.password === password,
    );
    if (!found) {
      throw new Error('Nomor Anggota atau password salah.');
    }
    if (!found.is_active) {
      throw new Error('Akun anggota ini sedang dinonaktifkan oleh Admin.');
    }
    state.currentUserId = found.id;
    saveSimState(state);
    return stripPassword(found);
  }

  const email = nikToInternalEmail(cleanNik);
  const { data: authData, error: authErr } = await sb.auth.signInWithPassword({
    email,
    password,
  });
  if (authErr || !authData.user) {
    throw new Error('Nomor Anggota atau password tidak valid.');
  }

  const { data: profile, error: profErr } = await sb
    .from('users')
    .select('*')
    .eq('id', authData.user.id)
    .single();

  if (profErr || !profile) {
    await sb.auth.signOut();
    throw new Error('Profil anggota koperasi belum terdaftar.');
  }
  if (!profile.is_active) {
    await sb.auth.signOut();
    throw new Error('Akses akun dinonaktifkan. Hubungi Admin Koperasi.');
  }
  return profile as AppUser;
}

export async function getCurrentSessionUser(): Promise<AppUser | null> {
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    if (!state.currentUserId) return null;
    const found = state.users.find((u) => u.id === state.currentUserId && u.is_active);
    return found ? stripPassword(found) : null;
  }

  const { data: sessionData } = await sb.auth.getSession();
  const uid = sessionData.session?.user?.id;
  if (!uid) return null;

  const { data: profile } = await sb.from('users').select('*').eq('id', uid).single();
  if (!profile || !profile.is_active) {
    await sb.auth.signOut().catch(() => {});
    return null;
  }
  return profile as AppUser;
}

export async function logoutUser(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    state.currentUserId = null;
    saveSimState(state);
    return;
  }
  await sb.auth.signOut();
}

export async function changeOwnPassword(
  newPassword: string,
  userId: string,
  currentPassword: string,
): Promise<void> {
  const pwCheck = validatePasswordPolicy(newPassword);
  if (!pwCheck.valid) {
    throw new Error(pwCheck.error ?? 'Password baru tidak memenuhi syarat.');
  }
  const cleanNew = pwCheck.password;
  if (!currentPassword) {
    throw new Error('Masukkan password / PIN saat ini untuk konfirmasi.');
  }
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    if (!simVerifyUserPassword(state, userId, currentPassword)) {
      throw new Error('Password / PIN saat ini salah.');
    }
    state.users = state.users.map((u) => (u.id === userId ? { ...u, password: cleanNew } : u));
    saveSimState(state);
    return;
  }

  const { data: profile } = await sb.from('users').select('*').eq('id', userId).single();
  if (!profile || !profile.is_active) {
    await sb.auth.signOut().catch(() => {});
    throw new Error('Sesi akun tidak aktif.');
  }
  await verifyCurrentUserPassword(profile as AppUser, currentPassword);

  const { error } = await sb.auth.updateUser({ password: cleanNew });
  if (error) throw new Error(error.message);
  await sb.auth.signOut({ scope: 'others' }).catch(() => {});
}

export async function completeOwnWhatsapp(userId: string, waNumber: string): Promise<AppUser> {
  const waCheck = validateIndoWaNumber(waNumber, 'Nomor WhatsApp');
  if (!waCheck.valid) {
    throw new Error(waCheck.error ?? 'Nomor WhatsApp tidak valid.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const res = simCompleteOwnWhatsapp(loadSimState(), userId, waCheck.normalized, true);
    return res.user;
  }

  const { data, error } = await sb.rpc('complete_own_whatsapp', {
    p_wa: waCheck.normalized,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Gagal menyimpan nomor WhatsApp.');
  return data as AppUser;
}

export async function updateOwnWhatsapp(
  actor: AppUser,
  newWaNumber: string,
  currentPassword: string,
): Promise<AppUser> {
  const waCheck = validateIndoWaNumber(newWaNumber, 'Nomor WhatsApp Baru');
  if (!waCheck.valid) {
    throw new Error(waCheck.error ?? 'Nomor WhatsApp Baru tidak valid.');
  }
  if (normalizeIndoPhone(actor.no_wa) === waCheck.normalized) {
    throw new Error('Nomor WhatsApp baru tidak boleh sama dengan nomor yang sedang terdaftar.');
  }
  await verifyCurrentUserPassword(actor, currentPassword);

  const sb = getSupabaseClient();
  if (!sb) {
    const res = simUpdateOwnWhatsapp(
      loadSimState(),
      actor.id,
      waCheck.normalized,
      Date.now(),
      true,
    );
    return res.user;
  }

  const { data, error } = await sb.rpc('update_own_whatsapp', {
    p_new_wa: waCheck.normalized,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Gagal memperbarui nomor WhatsApp.');
  return data as AppUser;
}

export async function fetchBootstrapData(user: AppUser): Promise<BootstrapPayload> {
  const sb = getSupabaseClient();
  if (!sb) {
    const { state } = simExpireOverdueOrders(loadSimState());
    const isStaff = isStaffRole(user.role);
    const orders = isStaff ? state.orders : state.orders.filter((o) => o.user_id === user.id);

    return {
      categories: [...state.categories].sort((a, b) => a.urutan - b.urutan),
      products: [...state.products],
      orders: [...orders],
      users: isStaff
        ? state.users.filter((u) => canActorViewUser(user, u)).map(stripPassword)
        : [user],
      settings: state.settings,
      stockImports: isStaff ? state.stockImports : [],
      activityLogs: isStaff ? [...(state.activityLogs ?? [])] : [],
      waOutbox: isStaff ? [...(state.waOutbox ?? [])] : [],
      waBridgeStatus: isStaff ? (state.waBridgeStatus ?? null) : null,
    };
  }

  // Jalankan pengecekan auto-expire fallback sebelum memuat pesanan
  await sb.rpc('expire_overdue_orders');

  const [catRes, prodRes, orderRes, settingsRes] = await Promise.all([
    sb.from('categories').select('*').order('urutan', { ascending: true }),
    sb.from('products').select('*').order('nama_barang', { ascending: true }),
    sb
      .from('orders')
      .select('*, order_items(*), users(nama_lengkap, nik, no_wa)')
      .order('created_at', { ascending: false }),
    sb.from('store_settings').select('*').eq('id', 1).single(),
  ]);

  if (catRes.error) throw new Error(catRes.error.message);
  if (prodRes.error) throw new Error(prodRes.error.message);
  if (orderRes.error) throw new Error(orderRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);

  let users: AppUser[] = [user];
  let stockImports: StockImportLog[] = [];
  let activityLogs: ActivityLog[] = [];
  let waOutbox: WaOutboxItem[] = [];
  let waBridgeStatus: WaBridgeStatus | null = null;
  if (isStaffRole(user.role)) {
    const [uRes, impRes, logRes, outboxRes, bridgeRes] = await Promise.all([
      sb.from('users').select('*').order('created_at', { ascending: false }),
      sb.from('stock_imports').select('*').order('created_at', { ascending: false }).limit(20),
      sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('wa_outbox').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('wa_bridge_status').select('*').eq('id', 1).maybeSingle(),
    ]);
    if (uRes.error) throw new Error(uRes.error.message);
    if (impRes.error) throw new Error(impRes.error.message);
    if (uRes.data) {
      users = (uRes.data as AppUser[]).filter((u) => canActorViewUser(user, u));
    }
    if (impRes.data) stockImports = impRes.data as StockImportLog[];
    if (!logRes.error && logRes.data) activityLogs = logRes.data as ActivityLog[];
    if (!outboxRes.error && outboxRes.data) waOutbox = outboxRes.data as WaOutboxItem[];
    if (!bridgeRes.error && bridgeRes.data) waBridgeStatus = bridgeRes.data as WaBridgeStatus;
  }

  const orders: Order[] = (orderRes.data ?? []).map((row: Record<string, unknown>) => {
    const memberInfo = row.users as { nama_lengkap?: string; nik?: string; no_wa?: string } | null;
    return {
      id: row.id as string,
      order_code: row.order_code as string,
      user_id: row.user_id as string,
      member_name: memberInfo?.nama_lengkap,
      member_nik: memberInfo?.nik,
      member_wa: memberInfo?.no_wa,
      total_harga: row.total_harga as number,
      status: row.status as OrderStatus,
      notes: (row.notes as string) ?? '',
      expires_at: row.expires_at as string,
      ready_at: (row.ready_at as string | null) ?? null,
      wa_sent_at: (row.wa_sent_at as string | null) ?? null,
      completed_at: (row.completed_at as string | null) ?? null,
      cancelled_by: (row.cancelled_by as string | null) ?? null,
      created_at: row.created_at as string,
      items: (row.order_items as Order['items']) ?? [],
    };
  });

  const rawSettings = settingsRes.data as Partial<StoreSettings> | null;
  const normalizedSettings = normalizeStoreSettings(rawSettings);

  return {
    categories: upgradeLegacyCategoryOrder((catRes.data ?? []) as Category[]).categories,
    products: (prodRes.data ?? []) as Product[],
    orders,
    users,
    settings: normalizedSettings,
    stockImports,
    activityLogs,
    waOutbox,
    waBridgeStatus,
  };
}

export async function checkoutOrder(
  user: AppUser,
  items: CartItem[],
  notes: string,
): Promise<Order> {
  const sb = getSupabaseClient();
  if (!sb) {
    const { order } = simCheckoutOrder(loadSimState(), user, items, notes);
    return order;
  }

  const { data, error } = await sb.rpc('checkout_order', {
    p_items: items,
    p_notes: notes,
  });
  if (error) throw new Error(error.message);

  const created = data as Order;
  const { data: fullOrder, error: fetchErr } = await sb
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', created.id)
    .single();
  if (fetchErr || !fullOrder) return { ...created, items: [] };

  return {
    ...(fullOrder as Order),
    items: (fullOrder as { order_items: Order['items'] }).order_items ?? [],
    member_name: user.nama_lengkap,
    member_nik: user.nik,
    member_wa: user.no_wa,
  };
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  actor: AppUser,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    simUpdateOrderStatus(loadSimState(), orderId, newStatus, actor);
    return;
  }
  const { error } = await sb.rpc('update_order_status', {
    p_order_id: orderId,
    p_new_status: newStatus,
  });
  if (error) throw new Error(error.message);
}

export async function retryWaOutboxItem(outboxId: string, actor: AppUser): Promise<WaOutboxItem> {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat mengirim ulang antrean WA.');
  }
  const sb = getSupabaseClient();
  if (!sb) {
    const { item } = simRetryWaOutboxItem(loadSimState(), outboxId, actor);
    return item;
  }
  const { data, error } = await sb.rpc('retry_wa_outbox_item', {
    p_outbox_id: outboxId,
  });
  if (error) throw new Error(error.message);
  return data as WaOutboxItem;
}

export interface WaOutboxLogsPageResult {
  items: WaOutboxItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: WaOutboxStatusSummary;
}

/** Membangun daftar periode Tahun & Bulan WITA lengkap untuk tab Log WA (termasuk > 200 baris di Supabase). */
export async function fetchWaOutboxPeriodOptions(
  actor: AppUser,
  fallbackItems: ReadonlyArray<WaOutboxItem> = [],
): Promise<ArchivePeriodOptions> {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat mengakses periode antrean WA.');
  }
  const sb = getSupabaseClient();
  if (!sb) {
    return getWitaPeriodOptions(loadSimState().waOutbox ?? fallbackItems);
  }

  const [oldestRes, newestRes] = await Promise.all([
    sb.from('wa_outbox').select('created_at').order('created_at', { ascending: true }).limit(1),
    sb.from('wa_outbox').select('created_at').order('created_at', { ascending: false }).limit(1),
  ]);

  if (oldestRes.error || newestRes.error) {
    return getWitaPeriodOptions(fallbackItems);
  }

  const oldestIso = (oldestRes.data?.[0] as { created_at?: string } | undefined)?.created_at;
  const newestIso = (newestRes.data?.[0] as { created_at?: string } | undefined)?.created_at;
  if (!oldestIso || !newestIso) {
    return getWitaPeriodOptions(fallbackItems);
  }

  const oldestYm = getOrderWitaPeriodYm(oldestIso);
  const newestYm = getOrderWitaPeriodYm(newestIso);
  const currentYm = getWitaDateParts().periodYm;
  const maxYm = newestYm && newestYm > currentYm ? newestYm : currentYm;

  const [startYearStr, startMonthStr] = oldestYm.split('-');
  const [endYearStr, endMonthStr] = maxYm.split('-');
  const syntheticPoints: Array<{ created_at: string }> = [];
  if (
    /^\d{4}$/.test(startYearStr) &&
    /^\d{2}$/.test(startMonthStr) &&
    /^\d{4}$/.test(endYearStr) &&
    /^\d{2}$/.test(endMonthStr)
  ) {
    let y = Number(startYearStr);
    let m = Number(startMonthStr);
    const endY = Number(endYearStr);
    const endM = Number(endMonthStr);
    let guard = 0;
    while ((y < endY || (y === endY && m <= endM)) && guard < 240) {
      syntheticPoints.push({
        created_at: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-15T04:00:00Z`,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
  }

  const opts = getWitaPeriodOptions([...syntheticPoints, ...fallbackItems]);
  if (newestYm) {
    const [ny, nm] = newestYm.split('-');
    if (ny && nm) {
      return { ...opts, defaultYear: ny, defaultMonth: nm };
    }
  }
  return opts;
}

/** Mengambil log antrean WhatsApp terpaginasi (bawaan 30/halaman) per periode WITA & status tab. */
export async function fetchWaOutboxLogs(
  actor: AppUser,
  options: {
    year: string;
    month: string;
    statusTab: WaOutboxFilterTab;
    page: number;
    pageSize?: number;
  },
): Promise<WaOutboxLogsPageResult> {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat melihat log antrean WA.');
  }
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? WA_OUTBOX_PAGE_SIZE));
  const sb = getSupabaseClient();
  if (!sb) {
    const allInPeriod = filterWaOutboxItems(loadSimState().waOutbox ?? [], {
      year: options.year,
      month: options.month,
      statusTab: 'ALL',
    });
    const summary = summarizeWaOutbox(allInPeriod);
    const filteredForTab =
      options.statusTab === 'ALL'
        ? allInPeriod
        : filterWaOutboxItems(allInPeriod, {
            year: options.year,
            month: options.month,
            statusTab: options.statusTab,
          });
    const paged = paginateWaOutboxItems(filteredForTab, options.page, pageSize);
    return {
      ...paged,
      summary,
    };
  }

  const range =
    options.year && options.year !== 'ALL'
      ? getWitaPeriodRangeIso(options.year, options.month)
      : null;

  const statusValuesByTab: Record<Exclude<WaOutboxFilterTab, 'ALL'>, WaOutboxItem['status'][]> = {
    QUEUED: ['PENDING', 'PROCESSING'],
    SENT: ['SENT'],
    FAILED: ['FAILED'],
    SKIPPED: ['SKIPPED'],
  };

  const countFor = async (statuses: WaOutboxItem['status'][]): Promise<number> => {
    let q = sb
      .from('wa_outbox')
      .select('id', { count: 'exact', head: true })
      .in('status', statuses);
    if (range) {
      q = q.gte('created_at', range.startIso).lt('created_at', range.endIso);
    }
    const res = await q;
    if (res.error) throw new Error(res.error.message);
    return res.count ?? 0;
  };

  const requestedPage = Math.max(1, Math.floor(options.page || 1));
  const runPageQuery = async (targetPage: number) => {
    const from = (targetPage - 1) * pageSize;
    const to = from + pageSize - 1;
    let q = sb.from('wa_outbox').select('*', { count: 'exact' });
    if (range) {
      q = q.gte('created_at', range.startIso).lt('created_at', range.endIso);
    }
    if (options.statusTab !== 'ALL') {
      q = q.in('status', statusValuesByTab[options.statusTab]);
    }
    const res = await q.order('created_at', { ascending: false }).range(from, to);
    if (res.error) throw new Error(res.error.message);
    return {
      rows: (res.data ?? []) as WaOutboxItem[],
      totalCount: res.count ?? 0,
    };
  };

  const [queued, sent, failed, skipped, firstQuery] = await Promise.all([
    countFor(['PENDING', 'PROCESSING']),
    countFor(['SENT']),
    countFor(['FAILED']),
    countFor(['SKIPPED']),
    runPageQuery(requestedPage),
  ]);

  const totalCount = firstQuery.totalCount;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  let finalPage = Math.min(requestedPage, totalPages);
  let finalRows = firstQuery.rows;

  if (requestedPage > totalPages && totalCount > 0) {
    const fallbackQuery = await runPageQuery(totalPages);
    finalRows = fallbackQuery.rows;
    finalPage = totalPages;
  }

  return {
    items: finalRows,
    totalCount,
    page: finalPage,
    pageSize,
    totalPages,
    summary: {
      all: queued + sent + failed + skipped,
      queued,
      sent,
      failed,
      skipped,
    },
  };
}

export async function requestWaBridgeLogout(actor: AppUser): Promise<WaBridgeStatus> {
  if (!isStaffRole(actor.role)) {
    throw new Error('Hanya Admin atau Kasir yang dapat mengatur sesi WhatsApp Bridge.');
  }
  const sb = getSupabaseClient();
  if (!sb) {
    const { bridgeStatus } = simRequestWaBridgeLogout(loadSimState(), actor);
    return bridgeStatus;
  }
  const { data, error } = await sb.rpc('request_wa_bridge_logout');
  if (error) throw new Error(error.message);
  return data as WaBridgeStatus;
}

export async function upsertPosStock(
  rows: PosRawRow[],
  fileName: string,
  actor: AppUser,
): Promise<{ updated: number; inserted: number }> {
  const sb = getSupabaseClient();
  if (!sb) {
    const { updated, inserted } = simUpsertPosStock(loadSimState(), rows, fileName, actor);
    return { updated, inserted };
  }
  const { data, error } = await sb.rpc('upsert_pos_stock', {
    p_rows: rows,
    p_file_name: fileName,
  });
  if (error) throw new Error(error.message);
  return data as { updated: number; inserted: number };
}

export async function saveCategory(input: {
  id?: string;
  nama_kategori: string;
  icon_name: string;
  accent_color: string;
  urutan: number;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    if (input.id) {
      state.categories = state.categories.map((c) => (c.id === input.id ? { ...c, ...input } : c));
    } else {
      const uid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `cat-${crypto.randomUUID()}`
          : `cat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      state.categories.push({
        id: uid,
        nama_kategori: input.nama_kategori.trim(),
        icon_name: input.icon_name,
        accent_color: input.accent_color,
        urutan: input.urutan,
      });
    }
    saveSimState(state);
    return;
  }

  if (input.id) {
    const { error } = await sb
      .from('categories')
      .update({
        nama_kategori: input.nama_kategori,
        icon_name: input.icon_name,
        accent_color: input.accent_color,
        urutan: input.urutan,
      })
      .eq('id', input.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('categories').insert({
      nama_kategori: input.nama_kategori,
      icon_name: input.icon_name,
      accent_color: input.accent_color,
      urutan: input.urutan,
    });
    if (error) throw new Error(error.message);
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const used = state.products.some((p) => p.category_id === categoryId);
    if (used) {
      throw new Error('Kategori masih dipakai produk. Pindahkan produknya dulu.');
    }
    state.categories = state.categories.filter((c) => c.id !== categoryId);
    saveSimState(state);
    return;
  }
  const { error } = await sb.from('categories').delete().eq('id', categoryId);
  if (error) throw new Error(error.message);
}

function buildReorderedCategories(
  categories: Category[],
  categoryId: string,
  resolveTargetIdx: (currentIdx: number, total: number) => number,
): Category[] | null {
  const sorted = [...categories].sort((a, b) => a.urutan - b.urutan);
  const idx = sorted.findIndex((c) => c.id === categoryId);
  if (idx < 0 || sorted.length === 0) return null;
  const targetIdx = resolveTargetIdx(idx, sorted.length);
  if (targetIdx < 0 || targetIdx >= sorted.length) return null;
  const [moved] = sorted.splice(idx, 1);
  sorted.splice(targetIdx, 0, moved);
  return sorted.map((c, i) => ({ ...c, urutan: i + 1 }));
}

async function persistCategoryOrder(
  categoryId: string,
  resolveTargetIdx: (currentIdx: number, total: number) => number,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const next = buildReorderedCategories(state.categories, categoryId, resolveTargetIdx);
    if (!next) return;
    state.categories = next;
    saveSimState(state);
    return;
  }

  const { data, error } = await sb
    .from('categories')
    .select('*')
    .order('urutan', { ascending: true });
  if (error) throw new Error(error.message);
  const next = buildReorderedCategories((data ?? []) as Category[], categoryId, resolveTargetIdx);
  if (!next) return;

  const updates = await Promise.all(
    next.map((c) => sb.from('categories').update({ urutan: c.urutan }).eq('id', c.id)),
  );
  const failed = updates.find((res) => res.error);
  if (failed?.error) throw new Error(failed.error.message);
}

export async function reorderCategory(categoryId: string, direction: 'up' | 'down'): Promise<void> {
  await persistCategoryOrder(categoryId, (idx) => (direction === 'up' ? idx - 1 : idx + 1));
}

export async function moveCategoryPosition(
  categoryId: string,
  targetPosition: number,
): Promise<void> {
  if (!Number.isFinite(targetPosition)) return;
  await persistCategoryOrder(categoryId, (_idx, total) =>
    Math.max(0, Math.min(total - 1, Math.floor(targetPosition) - 1)),
  );
}

export async function saveProduct(
  input: {
    kode_barang: string;
    category_id: string;
    nama_barang: string;
    deskripsi: string;
    harga_satuan: number;
    stok_tersedia: number;
    image_url?: string;
    is_active?: boolean;
  },
  imageFile?: File | null,
  options?: {
    removeBackground?: boolean;
    precompressed?: CompressedImageResult;
    clearPriceDrop?: boolean;
  },
): Promise<void> {
  const sb = getSupabaseClient();
  let imageUrl = (input.image_url ?? '').trim();
  if (imageFile || options?.precompressed) {
    const compressed =
      options?.precompressed ??
      (await compressProductImage(imageFile!, {
        removeBackground: options?.removeBackground,
      }));
    if (!sb) {
      imageUrl = await blobToDataUrl(compressed.blob);
    } else {
      const path = buildFixedProductImagePath(input.kode_barang, compressed.ext);
      const { error: upErr } = await sb.storage
        .from('product-images')
        .upload(path, compressed.blob, {
          upsert: true,
          contentType: compressed.mimeType,
          cacheControl: '31536000',
        });
      if (upErr) throw new Error(upErr.message);
      const { data: pub } = sb.storage.from('product-images').getPublicUrl(path);
      imageUrl = `${pub.publicUrl}?v=${Date.now()}`;
    }
  } else if (sb && !imageUrl) {
    // Jika admin menghapus foto ke default, bersihkan file lama di Storage agar kuota Free Plan tetap hemat.
    const candidatePaths = (['webp', 'jpg', 'png'] as const).map((ext) =>
      buildFixedProductImagePath(input.kode_barang, ext),
    );
    await sb.storage
      .from('product-images')
      .remove(candidatePaths)
      .catch(() => undefined);
  }

  if (!sb) {
    const state = loadSimState();
    const cat = state.categories.find((c) => c.id === input.category_id);
    if (!imageUrl) {
      imageUrl = createProductIllustration(
        input.kode_barang,
        input.nama_barang,
        cat?.accent_color ?? '#ff5406',
      );
    }

    const existingProd = state.products.find((p) => p.kode_barang === input.kode_barang.trim());
    const nextPreviousPrice = resolveNextPreviousPrice(
      existingProd,
      input.harga_satuan,
      options?.clearPriceDrop,
    );
    const nowIso = new Date().toISOString();
    if (existingProd) {
      state.products = state.products.map((p) =>
        p.kode_barang === existingProd.kode_barang
          ? {
              ...p,
              ...input,
              harga_sebelumnya: nextPreviousPrice,
              image_url: imageUrl,
              is_active: input.is_active ?? p.is_active,
              updated_at: nowIso,
            }
          : p,
      );
    } else {
      state.products.push({
        kode_barang: input.kode_barang.trim(),
        category_id: input.category_id,
        nama_barang: input.nama_barang.trim(),
        deskripsi: input.deskripsi.trim(),
        harga_satuan: input.harga_satuan,
        harga_sebelumnya: null,
        stok_tersedia: input.stok_tersedia,
        image_url: imageUrl,
        is_active: input.is_active ?? true,
        updated_at: nowIso,
      });
    }
    saveSimState(state);
    return;
  }

  const cleanCode = input.kode_barang.trim();
  const { data: existingDbProd } = await sb
    .from('products')
    .select('harga_satuan, harga_sebelumnya')
    .eq('kode_barang', cleanCode)
    .maybeSingle();

  const nextPreviousPrice = resolveNextPreviousPrice(
    (existingDbProd as Pick<Product, 'harga_satuan' | 'harga_sebelumnya'> | null) ?? undefined,
    input.harga_satuan,
    options?.clearPriceDrop,
  );

  const { error } = await sb.from('products').upsert({
    kode_barang: cleanCode,
    category_id: input.category_id,
    nama_barang: input.nama_barang.trim(),
    deskripsi: input.deskripsi.trim(),
    harga_satuan: input.harga_satuan,
    harga_sebelumnya: nextPreviousPrice,
    stok_tersedia: input.stok_tersedia,
    image_url: imageUrl,
    is_active: input.is_active ?? true,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

/** Upload banyak foto produk sekaligus dalam batch kecil agar ramah kuota Free Plan. */
export async function bulkUploadProductPhotos(
  items: Array<{ kodeBarang: string; file: File }>,
  options?: { removeBackground?: boolean },
): Promise<{ success: number; failed: Array<{ kodeBarang: string; error: string }> }> {
  const sb = getSupabaseClient();
  let success = 0;
  const failed: Array<{ kodeBarang: string; error: string }> = [];

  // Jika pakai AI hapus background di browser, proses 1-per-1 agar RAM browser tetap ringan
  const BATCH_SIZE = options?.removeBackground ? 1 : 4;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ kodeBarang, file }) => {
        try {
          const compressed = await compressProductImage(file, {
            removeBackground: options?.removeBackground,
          });
          if (!sb) {
            const dataUrl = await blobToDataUrl(compressed.blob);
            const state = loadSimState();
            const nowIso = new Date().toISOString();
            state.products = state.products.map((p) =>
              p.kode_barang === kodeBarang ? { ...p, image_url: dataUrl, updated_at: nowIso } : p,
            );
            saveSimState(state);
          } else {
            const path = buildFixedProductImagePath(kodeBarang, compressed.ext);
            const { error: upErr } = await sb.storage
              .from('product-images')
              .upload(path, compressed.blob, {
                upsert: true,
                contentType: compressed.mimeType,
                cacheControl: '31536000',
              });
            if (upErr) throw new Error(upErr.message);
            const { data: pub } = sb.storage.from('product-images').getPublicUrl(path);
            const photoUrl = `${pub.publicUrl}?v=${Date.now()}`;
            const { error: dbErr } = await sb
              .from('products')
              .update({ image_url: photoUrl, updated_at: new Date().toISOString() })
              .eq('kode_barang', kodeBarang);
            if (dbErr) throw new Error(dbErr.message);
          }
          success += 1;
        } catch (err) {
          failed.push({ kodeBarang, error: (err as Error).message || 'Gagal upload.' });
        }
      }),
    );
  }

  return { success, failed };
}

export async function bulkAssignCategory(
  productCodes: string[],
  categoryId: string,
): Promise<void> {
  if (productCodes.length === 0) return;
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const set = new Set(productCodes);
    state.products = state.products.map((p) =>
      set.has(p.kode_barang)
        ? { ...p, category_id: categoryId, updated_at: new Date().toISOString() }
        : p,
    );
    saveSimState(state);
    return;
  }
  const { error } = await sb
    .from('products')
    .update({ category_id: categoryId, updated_at: new Date().toISOString() })
    .in('kode_barang', productCodes);
  if (error) throw new Error(error.message);
}

async function invokeAdminMemberFunction(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>,
  body: Record<string, unknown>,
  fallbackMessage: string,
): Promise<void> {
  const { data, error } = await sb.functions.invoke('admin-manage-member', { body });
  if (!error && !data?.error) {
    const valid =
      body.action === 'reset_password'
        ? Boolean(data && typeof data === 'object' && 'ok' in data && data.ok)
        : Boolean(data && typeof data === 'object' && 'user' in data && data.user);
    if (valid) return;
    throw new Error(
      'Isi kode Edge Function "admin-manage-member" di Supabase masih memakai template default. Tempel isi supabase/functions/admin-manage-member/index.ts lalu klik Deploy updates.',
    );
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error));
  }

  const errCtx = (error as { context?: Response } | null)?.context;
  if (errCtx) {
    if (errCtx.status === 404) {
      throw new Error(
        'Edge Function "admin-manage-member" belum aktif di Supabase. Pastikan nama fungsi persis admin-manage-member dan sudah dideploy.',
      );
    }
    try {
      const parsed = (await errCtx.json()) as { error?: string; message?: string };
      if (parsed?.error || parsed?.message) {
        throw new Error(parsed.error || parsed.message);
      }
    } catch (inner) {
      if (inner instanceof Error && inner.message && !/JSON/i.test(inner.message)) {
        throw inner;
      }
    }
  }

  throw new Error(error?.message || fallbackMessage);
}

export async function createMember(
  input: {
    nik: string;
    nama_lengkap: string;
    no_wa: string;
    role: UserRole;
    password: string;
  },
  actor?: AppUser,
): Promise<void> {
  const cleanNik = input.nik.trim();
  const cleanName = input.nama_lengkap.trim();
  const pwCheck = validatePasswordPolicy(input.password);
  if (!cleanNik) throw new Error('Nomor Anggota wajib diisi.');
  if (!cleanName) throw new Error('Nama lengkap anggota wajib diisi.');
  if (!pwCheck.valid) throw new Error(pwCheck.error ?? 'Password tidak memenuhi syarat.');
  const cleanPass = pwCheck.password;
  if (actor && !canActorCreateRole(actor.role, input.role)) {
    throw new Error('Kasir hanya dapat membuat akun dengan peran Anggota.');
  }

  const normalizedWa = validateOptionalIndoWaNumber(input.no_wa, 'Nomor WhatsApp');

  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    if (state.users.some((u) => u.nik.toLowerCase() === cleanNik.toLowerCase())) {
      throw new Error(`Nomor Anggota ${cleanNik} sudah terdaftar.`);
    }
    assertUniqueActiveSimWa(state, normalizedWa);
    const uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `user-${crypto.randomUUID()}`
        : `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    state.users.unshift({
      id: uid,
      nik: cleanNik,
      nama_lengkap: cleanName,
      no_wa: normalizedWa,
      role: input.role,
      is_active: true,
      password: cleanPass,
      created_at: new Date().toISOString(),
    });
    saveSimState(state);
    return;
  }

  await invokeAdminMemberFunction(
    sb,
    {
      action: 'create_member',
      ...input,
      nik: cleanNik,
      nama_lengkap: cleanName,
      no_wa: normalizedWa,
      password: cleanPass,
    },
    'Gagal menambah anggota.',
  );
}

export async function updateMember(
  input: {
    userId: string;
    nik: string;
    nama_lengkap: string;
    no_wa: string;
    role: UserRole;
  },
  actor?: AppUser,
): Promise<void> {
  const cleanNik = input.nik.trim();
  const cleanName = input.nama_lengkap.trim();
  if (!cleanNik) throw new Error('Nomor Anggota wajib diisi.');
  if (!cleanName) throw new Error('Nama lengkap anggota wajib diisi.');
  if (actor && input.userId === actor.id && input.role !== actor.role) {
    throw new Error('Tidak dapat mengubah peran akun sendiri.');
  }

  const cleanWa = validateOptionalIndoWaNumber(input.no_wa, 'Nomor WhatsApp');

  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const target = state.users.find((u) => u.id === input.userId);
    if (!target) throw new Error('Data anggota tidak ditemukan.');
    if (
      actor &&
      !canActorManageTargetUser(actor.role, target.role, input.role, {
        actorId: actor.id,
        targetId: target.id,
      })
    ) {
      throw new Error('Kasir hanya dapat mengedit data Anggota (bukan Admin atau Kasir lain).');
    }
    if (
      state.users.some(
        (u) => u.id !== input.userId && u.nik.toLowerCase() === cleanNik.toLowerCase(),
      )
    ) {
      throw new Error(`Nomor Anggota ${cleanNik} sudah dipakai anggota lain.`);
    }
    assertUniqueActiveSimWa(state, cleanWa, input.userId);

    state.users = state.users.map((u) =>
      u.id === input.userId
        ? {
            ...u,
            nik: cleanNik,
            nama_lengkap: cleanName,
            no_wa: cleanWa,
            role: input.role,
            wa_jid: u.no_wa.trim() !== cleanWa ? null : u.wa_jid,
          }
        : u,
    );
    state.orders = state.orders.map((o) =>
      o.user_id === input.userId
        ? { ...o, member_name: cleanName, member_nik: cleanNik, member_wa: cleanWa }
        : o,
    );
    saveSimState(state);
    return;
  }

  await invokeAdminMemberFunction(
    sb,
    {
      action: 'update_member',
      user_id: input.userId,
      nik: cleanNik,
      nama_lengkap: cleanName,
      no_wa: cleanWa,
      role: input.role,
    },
    'Gagal memperbarui data anggota.',
  );
}

export async function resetMemberPassword(
  userId: string,
  newPassword: string,
  actor?: AppUser,
): Promise<void> {
  const pwCheck = validatePasswordPolicy(newPassword);
  if (!pwCheck.valid) {
    throw new Error(pwCheck.error ?? 'Password baru tidak memenuhi syarat.');
  }
  const cleanPass = pwCheck.password;
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const target = state.users.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Data anggota tidak ditemukan.');
    }
    if (
      actor &&
      !canActorManageTargetUser(actor.role, target.role, target.role, {
        actorId: actor.id,
        targetId: target.id,
      })
    ) {
      throw new Error('Kasir hanya dapat mereset PIN akun Anggota atau akun miliknya sendiri.');
    }
    state.users = state.users.map((u) => (u.id === userId ? { ...u, password: cleanPass } : u));
    saveSimState(state);
    return;
  }
  await invokeAdminMemberFunction(
    sb,
    { action: 'reset_password', user_id: userId, new_password: cleanPass },
    'Gagal mereset password.',
  );
}

export async function toggleMemberActive(
  userId: string,
  isActive: boolean,
  actor?: AppUser,
): Promise<void> {
  if (actor && userId === actor.id && !isActive) {
    throw new Error('Tidak dapat menonaktifkan akun sendiri yang sedang login.');
  }
  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    const target = state.users.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Data anggota tidak ditemukan.');
    }
    if (
      actor &&
      !canActorManageTargetUser(actor.role, target.role, target.role, {
        actorId: actor.id,
        targetId: target.id,
      })
    ) {
      throw new Error('Kasir hanya dapat mengubah status aktif akun Anggota.');
    }
    state.users = state.users.map((u) => (u.id === userId ? { ...u, is_active: isActive } : u));
    saveSimState(state);
    return;
  }
  await invokeAdminMemberFunction(
    sb,
    { action: 'toggle_active', user_id: userId, is_active: isActive },
    'Gagal mengubah status anggota.',
  );
}

export async function updateStoreSettings(
  patch: Partial<StoreSettings>,
  actorRole?: UserRole,
): Promise<void> {
  if (actorRole !== undefined && !isAdminOnlyRole(actorRole)) {
    if (
      patch.store_name !== undefined ||
      patch.admin_wa_number !== undefined ||
      patch.webapp_origin_url !== undefined
    ) {
      throw new Error(
        'Hanya Admin yang dapat mengubah nama toko, nomor WA kasir, atau domain aplikasi.',
      );
    }
  }

  const sanitizedPatch: Partial<StoreSettings> = { ...patch };
  if (sanitizedPatch.store_name !== undefined) {
    const cleanName = sanitizedPatch.store_name.trim();
    if (cleanName.length < 2) {
      throw new Error('Nama koperasi / toko minimal 2 karakter dan tidak boleh kosong.');
    }
    sanitizedPatch.store_name = cleanName;
  }
  if (sanitizedPatch.admin_wa_number !== undefined) {
    const waCheck = validateAdminWaNumber(sanitizedPatch.admin_wa_number);
    if (!waCheck.valid) {
      throw new Error(waCheck.error);
    }
    sanitizedPatch.admin_wa_number = waCheck.normalized;
  }
  if (sanitizedPatch.webapp_origin_url !== undefined) {
    const rawOrigin = sanitizedPatch.webapp_origin_url.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawOrigin)) {
      throw new Error('URL Domain WebApp harus diawali http:// atau https:// dan valid.');
    }
    sanitizedPatch.webapp_origin_url = rawOrigin;
  }
  if (sanitizedPatch.operating_days !== undefined) {
    if (
      !Array.isArray(sanitizedPatch.operating_days) ||
      sanitizedPatch.operating_days.length === 0
    ) {
      throw new Error('Pilih minimal 1 hari operasional dalam seminggu.');
    }
    sanitizedPatch.operating_days = normalizeOperatingDays(sanitizedPatch.operating_days);
  }
  if (sanitizedPatch.low_stock_threshold !== undefined) {
    sanitizedPatch.low_stock_threshold = normalizeLowStockThreshold(
      sanitizedPatch.low_stock_threshold,
    );
  }
  if (sanitizedPatch.min_promo_discount_percent !== undefined) {
    sanitizedPatch.min_promo_discount_percent = normalizeMinPromoDiscountPercent(
      sanitizedPatch.min_promo_discount_percent,
    );
  }
  if (sanitizedPatch.pickup_expiry_minutes !== undefined) {
    const mins = Math.round(Number(sanitizedPatch.pickup_expiry_minutes));
    if (!Number.isFinite(mins) || mins < 5 || mins > 720) {
      throw new Error('Batas waktu pengambilan harus antara 5 menit sampai 720 menit (12 jam).');
    }
    sanitizedPatch.pickup_expiry_minutes = mins;
  }
  if (sanitizedPatch.pickup_location_note !== undefined) {
    sanitizedPatch.pickup_location_note =
      sanitizedPatch.pickup_location_note.trim() || 'Loket Koperasi';
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const state = loadSimState();
    state.settings = normalizeStoreSettings({
      ...state.settings,
      ...sanitizedPatch,
      updated_at: new Date().toISOString(),
    });
    saveSimState(state);
    return;
  }
  const { error } = await sb
    .from('store_settings')
    .update({ ...sanitizedPatch, updated_at: new Date().toISOString() })
    .eq('id', 1);
  if (error) throw new Error(error.message);
}

export function resetDemoDatabase(includeDemoData = false): void {
  resetSimState(includeDemoData);
}

async function clearProductImagesStorageBucket(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>,
): Promise<void> {
  const pathsToRemove: string[] = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await sb.storage
      .from('product-images')
      .list('', { limit: pageSize, offset });
    if (error) throw new Error(`Gagal membaca file bucket foto produk: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const item of data) {
      if (item.name && item.id !== null) {
        pathsToRemove.push(item.name);
      }
    }
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  for (let i = 0; i < pathsToRemove.length; i += 100) {
    const chunk = pathsToRemove.slice(i, i + 100);
    const { error: rmError } = await sb.storage.from('product-images').remove(chunk);
    if (rmError) throw new Error(`Gagal menghapus foto produk di Storage: ${rmError.message}`);
  }
}

export async function clearSelectedDatabaseData(
  actor: AppUser,
  adminPassword: string,
  rawSelection: DatabaseCleanupSelection,
  confirmationPhrase?: string,
): Promise<DatabaseCleanupSelection> {
  if (!isAdminOnlyRole(actor.role)) {
    throw new Error('Hanya Admin yang dapat mengakses Pengaturan Database.');
  }
  const resolved = resolveDatabaseCleanupSelection(rawSelection);
  if (countSelectedCleanupTargets(resolved) === 0) {
    throw new Error('Pilih minimal satu data yang akan dibersihkan.');
  }

  await verifyCurrentUserPassword(actor, adminPassword);

  const spec = getDatabaseCleanupConfirmationSpec(resolved);
  if (spec.requiredPhrase) {
    if ((confirmationPhrase ?? '').trim().toUpperCase() !== spec.requiredPhrase) {
      throw new Error(`Ketik "${spec.requiredPhrase}" dengan benar untuk konfirmasi ganda.`);
    }
  }

  const sb = getSupabaseClient();
  if (!sb) {
    simClearSelectedData(loadSimState(), resolved);
    return resolved;
  }

  const { error } = await sb.rpc('admin_clear_selected_data', {
    p_clear_wa_outbox: resolved.clearWaOutbox,
    p_clear_activity_logs: resolved.clearActivityLogs,
    p_clear_stock_imports: resolved.clearStockImports,
    p_clear_wa_jid_cache: resolved.clearWaJidCache,
    p_clear_price_drops: resolved.clearPriceDrops,
    p_clear_product_photos: resolved.clearProductPhotos,
    p_clear_transactions: resolved.clearTransactions,
    p_clear_products: resolved.clearProducts,
  });
  if (error) throw new Error(error.message);

  if (resolved.clearProductPhotos || resolved.clearProducts) {
    await clearProductImagesStorageBucket(sb);
  }

  return resolved;
}

export async function clearCatalogAndTransactions(
  actor: AppUser,
  adminPassword: string,
  confirmationPhrase: string,
): Promise<void> {
  await clearSelectedDatabaseData(
    actor,
    adminPassword,
    {
      clearWaOutbox: true,
      clearActivityLogs: false,
      clearStockImports: false,
      clearWaJidCache: false,
      clearPriceDrops: true,
      clearProductPhotos: true,
      clearTransactions: true,
      clearProducts: true,
    },
    confirmationPhrase,
  );
}

export async function verifyCurrentUserPassword(actor: AppUser, password: string): Promise<void> {
  const wrongMsg =
    actor.role === 'admin'
      ? 'Password admin salah.'
      : actor.role === 'kasir'
        ? 'Password kasir salah.'
        : 'Password / PIN saat ini salah.';
  if (!password) {
    throw new Error(
      actor.role === 'admin'
        ? 'Masukkan password admin untuk konfirmasi.'
        : actor.role === 'kasir'
          ? 'Masukkan password kasir untuk konfirmasi.'
          : 'Masukkan password / PIN saat ini untuk konfirmasi.',
    );
  }
  const verifySb = createEphemeralSupabaseClient();
  if (!verifySb) {
    const ok = simVerifyUserPassword(loadSimState(), actor.id, password);
    if (!ok) throw new Error(wrongMsg);
    return;
  }

  const email = nikToInternalEmail(actor.nik);
  const { data, error } = await verifySb.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user || data.user.id !== actor.id) {
    throw new Error(wrongMsg);
  }
}

export async function clearTransactionsOnly(
  actor: AppUser,
  adminPassword: string,
  confirmationPhrase: string,
): Promise<void> {
  await clearSelectedDatabaseData(
    actor,
    adminPassword,
    {
      clearWaOutbox: true,
      clearActivityLogs: false,
      clearStockImports: false,
      clearWaJidCache: false,
      clearPriceDrops: false,
      clearProductPhotos: false,
      clearTransactions: true,
      clearProducts: false,
    },
    confirmationPhrase,
  );
}

export async function recordActivityLog(
  actor: AppUser,
  input: {
    category: ActivityLogCategory;
    action: string;
    targetId?: string;
    summary: string;
  },
): Promise<void> {
  if (actor.role !== 'admin' && actor.role !== 'kasir') return;

  const entry = {
    actor_id: actor.id,
    actor_nik: actor.nik,
    actor_name: actor.nama_lengkap,
    actor_role: actor.role,
    category: input.category,
    action: input.action,
    target_id: input.targetId ?? '',
    summary: input.summary,
  };

  const sb = getSupabaseClient();
  if (!sb) {
    simAppendActivityLog(loadSimState(), entry);
    return;
  }

  try {
    await sb.from('activity_logs').insert(entry);
  } catch {
    // Abaikan error bila tabel activity_logs belum dimigrasi agar mutasi utama tetap aman
  }
}

export function subscribeRealtime(onChange: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) {
    const handler = (e: StorageEvent) => {
      if (e.key === SIM_STORAGE_KEY) onChange();
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }

  const channel = sb
    .channel('spiritgo-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_settings' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_imports' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_logs' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'wa_outbox' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'wa_bridge_status' }, onChange)
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}
