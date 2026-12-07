import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityLog,
  AppUser,
  CartItem,
  Category,
  DataBackendMode,
  DatabaseCleanupSelection,
  MemberBulkImportResult,
  MemberImportPreviewRow,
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
import { requiresCatalogPassword, isStaffRole } from '../utils/permissions';
import * as svc from '../services/spiritgoService';
import { CompressedImageResult } from '../utils/imageOptimizer';
import {
  detectAdminOrderTransitions,
  detectMemberOrderTransitions,
  formatPickupDurationLabel,
  normalizeStoreSettings,
  resolveUpdatedCartQty,
  validateOptionalIndoWaNumber,
} from '../utils/formatters';
import { extractCreatableMembers } from '../utils/memberParser';
import {
  clampSoundVolume,
  isNotificationAudioUnlocked,
  loadStoredSoundVolume,
  playNotificationSound,
  primeNotificationAudio,
  setStoredSoundVolume,
} from '../utils/sound';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface MemberClosedOrderAlert {
  id: string;
  orderCode: string;
  status: 'DIBATALKAN' | 'KADALUARSA';
  reason?: string;
}

interface SpiritGoContextValue {
  user: AppUser | null;
  backendMode: DataBackendMode;
  initializing: boolean;
  loadingData: boolean;
  categories: Category[];
  products: Product[];
  orders: Order[];
  users: AppUser[];
  settings: StoreSettings;
  stockImports: StockImportLog[];
  activityLogs: ActivityLog[];
  waOutbox: WaOutboxItem[];
  waBridgeStatus: WaBridgeStatus | null;
  cart: CartItem[];
  cartCount: number;
  cartTotal: number;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  soundVolume: number;
  setSoundVolume: (v: number) => void;
  showOutOfStockProducts: boolean;
  setShowOutOfStockProducts: (v: boolean) => void;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: number) => void;
  memberClosedAlerts: MemberClosedOrderAlert[];
  dismissMemberClosedAlert: (orderId: string) => void;
  login: (nik: string, password: string) => Promise<AppUser>;
  logout: () => Promise<void>;
  refreshData: () => Promise<void>;
  addToCart: (kodeBarang: string, qty?: number) => void;
  updateCartQty: (kodeBarang: string, qty: number) => void;
  removeFromCart: (kodeBarang: string) => void;
  clearCart: () => void;
  repeatOrderToCart: (order: Order) => void;
  checkout: (notes: string) => Promise<Order>;
  changeOrderStatus: (orderId: string, newStatus: OrderStatus) => Promise<void>;
  retryWaOutbox: (outboxId: string) => Promise<void>;
  requestWaBridgeLogout: () => Promise<void>;
  importPosRows: (
    rows: PosRawRow[],
    fileName: string,
  ) => Promise<{ updated: number; inserted: number }>;
  saveCategoryItem: (input: {
    id?: string;
    nama_kategori: string;
    icon_name: string;
    accent_color: string;
    urutan: number;
  }) => Promise<void>;
  removeCategoryItem: (categoryId: string, confirmPassword?: string) => Promise<void>;
  verifyOwnPassword: (password: string) => Promise<void>;
  moveCategoryOrder: (categoryId: string, dir: 'up' | 'down') => Promise<void>;
  moveCategoryPosition: (categoryId: string, targetPosition: number) => Promise<void>;
  saveProductItem: (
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
  ) => Promise<void>;
  bulkUploadPhotos: (
    items: Array<{ kodeBarang: string; file: File }>,
    options?: { removeBackground?: boolean },
  ) => Promise<{ success: number; failed: Array<{ kodeBarang: string; error: string }> }>;
  bulkAssignProducts: (codes: string[], categoryId: string) => Promise<void>;
  addMember: (input: {
    nik: string;
    nama_lengkap: string;
    no_wa: string;
    role: UserRole;
    password: string;
  }) => Promise<void>;
  bulkImportMembers: (
    rows: MemberImportPreviewRow[],
    options?: {
      onProgress?: (progress: { processed: number; total: number }) => void;
    },
  ) => Promise<MemberBulkImportResult>;
  editMember: (input: {
    userId: string;
    nik: string;
    nama_lengkap: string;
    no_wa: string;
    role: UserRole;
  }) => Promise<void>;
  resetPassword: (userId: string, newPassword: string) => Promise<void>;
  setMemberActive: (userId: string, isActive: boolean) => Promise<void>;
  saveSettings: (patch: Partial<StoreSettings>) => Promise<void>;
  updateOwnPin: (newPassword: string, currentPassword: string) => Promise<void>;
  completeOwnWhatsapp: (waNumber: string) => Promise<void>;
  updateOwnWhatsapp: (newWaNumber: string, currentPassword: string) => Promise<void>;
  clearSelectedDatabaseData: (
    selection: DatabaseCleanupSelection,
    adminPassword: string,
    confirmationPhrase?: string,
  ) => Promise<void>;
  resetDemo: (includeDemoData?: boolean) => Promise<void>;
}

const DEFAULT_SETTINGS: StoreSettings = normalizeStoreSettings({
  id: 1,
});

const SpiritGoContext = createContext<SpiritGoContextValue | null>(null);

function cartStorageKey(userId: string): string {
  return `spiritgo_cart_${userId}`;
}

const SHOW_OUT_OF_STOCK_STORAGE_PREFIX = 'spiritgo_show_out_of_stock_v1';

function showOutOfStockStorageKey(userId?: string | null): string {
  return userId
    ? `${SHOW_OUT_OF_STOCK_STORAGE_PREFIX}_${userId}`
    : SHOW_OUT_OF_STOCK_STORAGE_PREFIX;
}

function loadStoredShowOutOfStock(userId?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(showOutOfStockStorageKey(userId));
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
    return true;
  } catch {
    return true;
  }
}

function saveStoredShowOutOfStock(value: boolean, userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(showOutOfStockStorageKey(userId), value ? '1' : '0');
  } catch {
    // Abaikan bila storage penuh/terkunci
  }
}

export function SpiritGoProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [stockImports, setStockImports] = useState<StockImportLog[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [waOutbox, setWaOutbox] = useState<WaOutboxItem[]>([]);
  const [waBridgeStatus, setWaBridgeStatus] = useState<WaBridgeStatus | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [soundVolume, setSoundVolumeState] = useState<number>(() => loadStoredSoundVolume());
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => loadStoredSoundVolume() > 0);
  const [showOutOfStockProducts, setShowOutOfStockProductsState] = useState<boolean>(() =>
    loadStoredShowOutOfStock(null),
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [memberClosedAlerts, setMemberClosedAlerts] = useState<MemberClosedOrderAlert[]>([]);

  const knownAdminOrderStatusesRef = useRef<Map<string, OrderStatus> | null>(null);
  const knownMemberOrderStatusesRef = useRef<Map<string, OrderStatus> | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(loadStoredSoundVolume() || 100);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const soundVolumeRef = useRef(soundVolume);
  soundVolumeRef.current = soundVolume;
  const toastSeqRef = useRef(0);
  const backendMode = svc.getBackendMode();

  const setSoundVolume = useCallback((nextValue: number) => {
    const saved = setStoredSoundVolume(clampSoundVolume(nextValue));
    setSoundVolumeState(saved);
    if (saved > 0) {
      lastNonZeroVolumeRef.current = saved;
      setSoundEnabledState(true);
    } else {
      setSoundEnabledState(false);
    }
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setSoundEnabledState(enabled);
    if (enabled && soundVolumeRef.current <= 0) {
      const restored = setStoredSoundVolume(lastNonZeroVolumeRef.current || 100);
      setSoundVolumeState(restored);
    }
  }, []);

  const setShowOutOfStockProducts = useCallback(
    (next: boolean) => {
      setShowOutOfStockProductsState(next);
      saveStoredShowOutOfStock(next, user?.id);
    },
    [user?.id],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissMemberClosedAlert = useCallback((orderId: string) => {
    setMemberClosedAlerts((prev) => prev.filter((item) => item.id !== orderId));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], text: string) => {
      toastSeqRef.current += 1;
      const id = Date.now() * 1000 + toastSeqRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      if (type !== 'error') {
        window.setTimeout(() => dismissToast(id), 4500);
      }
    },
    [dismissToast],
  );

  const loadDataForUser = useCallback(
    async (activeUser: AppUser) => {
      setLoadingData(true);
      try {
        const liveUser = await svc.getCurrentSessionUser();
        if (!liveUser || !liveUser.is_active) {
          setUser(null);
          setOrders([]);
          setActivityLogs([]);
          setWaOutbox([]);
          setWaBridgeStatus(null);
          notify('error', 'Sesi Anda telah berakhir atau dinonaktifkan.');
          return;
        }
        if (
          liveUser.no_wa !== activeUser.no_wa ||
          liveUser.wa_updated_at !== activeUser.wa_updated_at ||
          liveUser.nama_lengkap !== activeUser.nama_lengkap ||
          liveUser.nik !== activeUser.nik ||
          liveUser.role !== activeUser.role
        ) {
          setUser(liveUser);
        }
        const data = await svc.fetchBootstrapData(liveUser);
        setCategories(data.categories);
        setProducts(data.products);
        setOrders(data.orders);
        setUsers(data.users);
        setSettings(data.settings);
        setStockImports(data.stockImports);
        setActivityLogs(data.activityLogs);
        setWaOutbox(data.waOutbox);
        setWaBridgeStatus(data.waBridgeStatus);

        if (isStaffRole(activeUser.role)) {
          const adminTransitions = detectAdminOrderTransitions(
            data.orders,
            knownAdminOrderStatusesRef.current,
          );
          if (adminTransitions.newPending.length > 0) {
            if (soundEnabledRef.current && soundVolumeRef.current > 0) {
              playNotificationSound(Date.now(), soundVolumeRef.current);
            }
            notify('info', 'Pesanan pre-order baru masuk');
          }
          if (adminTransitions.newlyExpired.length > 0) {
            if (soundEnabledRef.current && soundVolumeRef.current > 0) {
              playNotificationSound(Date.now(), soundVolumeRef.current);
            }
            const codes = adminTransitions.newlyExpired.map((o) => o.order_code).join(', ');
            notify('info', `Pesanan ${codes} otomatis kadaluarsa (stok dikembalikan).`);
          }
          knownAdminOrderStatusesRef.current = adminTransitions.nextStatuses;
        }

        if (activeUser.role === 'anggota') {
          const myOrders = data.orders.filter((o) => o.user_id === activeUser.id);
          const memberTransitions = detectMemberOrderTransitions(
            myOrders,
            knownMemberOrderStatusesRef.current,
          );
          const hasAnyTransition =
            memberTransitions.newlyReady.length > 0 ||
            memberTransitions.newlyDone.length > 0 ||
            memberTransitions.newlyCancelled.length > 0 ||
            memberTransitions.newlyExpired.length > 0;

          if (hasAnyTransition && soundEnabledRef.current && soundVolumeRef.current > 0) {
            playNotificationSound(Date.now(), soundVolumeRef.current);
          }

          for (const order of memberTransitions.newlyCancelled) {
            notify('error', `Pesanan ${order.order_code} dibatalkan oleh kasir.`);
          }
          for (const order of memberTransitions.newlyExpired) {
            notify(
              'info',
              `Pesanan ${order.order_code} otomatis kadaluarsa karena melewati batas waktu pengambilan.`,
            );
          }

          const closedTransitions: MemberClosedOrderAlert[] = [
            ...memberTransitions.newlyCancelled.map((order) => ({
              id: order.id,
              orderCode: order.order_code,
              status: 'DIBATALKAN' as const,
            })),
            ...memberTransitions.newlyExpired.map((order) => ({
              id: order.id,
              orderCode: order.order_code,
              status: 'KADALUARSA' as const,
            })),
          ];
          if (closedTransitions.length > 0) {
            setMemberClosedAlerts((prev) => {
              const incomingIds = new Set(closedTransitions.map((item) => item.id));
              return [...closedTransitions, ...prev.filter((item) => !incomingIds.has(item.id))];
            });
          }

          knownMemberOrderStatusesRef.current = memberTransitions.nextStatuses;
        }
      } catch (err) {
        notify('error', (err as Error).message || 'Gagal memuat data koperasi.');
      } finally {
        setLoadingData(false);
      }
    },
    [notify],
  );

  // Prime notification MP3 cleanly on valid user activation (click/touchend/keydown)
  // and keep listeners active until browser actually unlocks playback.
  useEffect(() => {
    if (typeof window === 'undefined' || isNotificationAudioUnlocked()) return;
    const cleanup = () => {
      window.removeEventListener('click', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('keydown', unlock);
    };
    const unlock = () => {
      void primeNotificationAudio().then((ok) => {
        if (ok) cleanup();
      });
    };
    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return cleanup;
  }, []);

  // Restore session on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const sessionUser = await svc.getCurrentSessionUser();
        if (!active) return;
        setUser(sessionUser);
        if (sessionUser) {
          setShowOutOfStockProductsState(loadStoredShowOutOfStock(sessionUser.id));
          const rawCart = window.localStorage.getItem(cartStorageKey(sessionUser.id));
          if (rawCart) {
            try {
              setCart(JSON.parse(rawCart) as CartItem[]);
            } catch {
              setCart([]);
            }
          }
          await loadDataForUser(sessionUser);
        }
      } finally {
        if (active) setInitializing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadDataForUser]);

  // Persist cart
  useEffect(() => {
    if (!user) return;
    window.localStorage.setItem(cartStorageKey(user.id), JSON.stringify(cart));
  }, [cart, user]);

  // Realtime subscription
  useEffect(() => {
    if (!user) return;
    const unsub = svc.subscribeRealtime(() => {
      void loadDataForUser(user);
    });
    return unsub;
  }, [user, loadDataForUser]);

  const refreshData = useCallback(async () => {
    if (!user) return;
    await loadDataForUser(user);
  }, [user, loadDataForUser]);

  const login = useCallback(
    async (nik: string, password: string): Promise<AppUser> => {
      const logged = await svc.loginWithNik(nik, password);
      knownAdminOrderStatusesRef.current = null;
      knownMemberOrderStatusesRef.current = null;
      setMemberClosedAlerts([]);
      setShowOutOfStockProductsState(loadStoredShowOutOfStock(logged.id));
      setUser(logged);
      const rawCart = window.localStorage.getItem(cartStorageKey(logged.id));
      setCart(rawCart ? (JSON.parse(rawCart) as CartItem[]) : []);
      await loadDataForUser(logged);
      return logged;
    },
    [loadDataForUser],
  );

  const logout = useCallback(async () => {
    await svc.logoutUser();
    knownAdminOrderStatusesRef.current = null;
    knownMemberOrderStatusesRef.current = null;
    setMemberClosedAlerts([]);
    setShowOutOfStockProductsState(true);
    setUser(null);
    setCart([]);
    setOrders([]);
    setActivityLogs([]);
    setWaOutbox([]);
    setWaBridgeStatus(null);
  }, []);

  const addToCart = useCallback(
    (kodeBarang: string, qty: number = 1) => {
      const prod = products.find((p) => p.kode_barang === kodeBarang);
      if (!prod || !prod.is_active) {
        notify('error', 'Produk tidak ditemukan atau nonaktif.');
        return;
      }
      if (prod.stok_tersedia <= 0) {
        notify('error', `Stok "${prod.nama_barang}" sedang habis.`);
        return;
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.kode_barang === kodeBarang);
        const currentQty = existing?.qty ?? 0;
        const nextQty = currentQty + qty;
        if (nextQty > prod.stok_tersedia) {
          notify(
            'error',
            `Maksimal stok tersedia untuk "${prod.nama_barang}" adalah ${prod.stok_tersedia} pcs.`,
          );
          return prev;
        }
        if (existing) {
          return prev.map((i) => (i.kode_barang === kodeBarang ? { ...i, qty: nextQty } : i));
        }
        return [...prev, { kode_barang: kodeBarang, qty }];
      });
    },
    [notify, products],
  );

  const updateCartQty = useCallback(
    (kodeBarang: string, qty: number) => {
      if (qty <= 0) {
        setCart((prev) => prev.filter((i) => i.kode_barang !== kodeBarang));
        return;
      }
      const prod = products.find((p) => p.kode_barang === kodeBarang);
      if (!prod) {
        setCart((prev) => prev.filter((i) => i.kode_barang !== kodeBarang));
        return;
      }
      const currentQty = cart.find((i) => i.kode_barang === kodeBarang)?.qty ?? 0;
      const available = prod.is_active ? prod.stok_tersedia : 0;
      const decision = resolveUpdatedCartQty(currentQty, qty, available);
      if (decision.rejected) {
        notify('error', `Stok "${prod.nama_barang}" hanya tersisa ${available} pcs.`);
        return;
      }
      if (decision.clampedToStock) {
        notify(
          'info',
          decision.nextQty > 0
            ? `Jumlah "${prod.nama_barang}" disesuaikan ke sisa stok ${decision.nextQty} pcs.`
            : `"${prod.nama_barang}" dihapus dari keranjang karena stok habis.`,
        );
      }
      setCart((prev) =>
        decision.nextQty <= 0
          ? prev.filter((i) => i.kode_barang !== kodeBarang)
          : prev.map((i) => (i.kode_barang === kodeBarang ? { ...i, qty: decision.nextQty } : i)),
      );
    },
    [cart, notify, products],
  );

  const removeFromCart = useCallback((kodeBarang: string) => {
    setCart((prev) => prev.filter((i) => i.kode_barang !== kodeBarang));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const repeatOrderToCart = useCallback(
    (order: Order) => {
      let addedCount = 0;
      const nextCart = [...cart];
      for (const item of order.items) {
        const prod = products.find((p) => p.kode_barang === item.kode_barang && p.is_active);
        if (!prod || prod.stok_tersedia <= 0) continue;
        const existing = nextCart.find((c) => c.kode_barang === item.kode_barang);
        const desired = Math.min(prod.stok_tersedia, (existing?.qty ?? 0) + item.qty);
        if (existing) existing.qty = desired;
        else nextCart.push({ kode_barang: item.kode_barang, qty: desired });
        addedCount += 1;
      }
      setCart(nextCart);
      if (addedCount === 0) {
        notify('error', 'Stok semua produk di pesanan ini sedang habis.');
      }
    },
    [cart, notify, products],
  );

  const checkout = useCallback(
    async (notes: string): Promise<Order> => {
      if (!user) throw new Error('Silakan login terlebih dahulu.');
      const order = await svc.checkoutOrder(user, cart, notes);
      setCart([]);
      await loadDataForUser(user);
      return order;
    },
    [cart, loadDataForUser, user],
  );

  const changeOrderStatus = useCallback(
    async (orderId: string, newStatus: OrderStatus) => {
      if (!user) return;
      await svc.updateOrderStatus(orderId, newStatus, user);
      await loadDataForUser(user);
      const labelMap: Record<OrderStatus, string> = {
        PENDING: 'Menunggu Disiapkan',
        SIAP_DIAMBIL: 'Siap Diambil',
        SELESAI: 'Selesai',
        DIBATALKAN: 'Dibatalkan (stok dikembalikan)',
        KADALUARSA: 'Kadaluarsa',
      };
      notify('success', `Status pesanan diubah menjadi: ${labelMap[newStatus]}.`);
    },
    [loadDataForUser, notify, user],
  );

  const retryWaOutbox = useCallback(
    async (outboxId: string) => {
      if (!user) return;
      await svc.retryWaOutboxItem(outboxId, user);
      await loadDataForUser(user);
      notify('info', 'Pesan WhatsApp dimasukkan kembali ke antrean kirim.');
    },
    [loadDataForUser, notify, user],
  );

  const requestWaBridgeLogout = useCallback(async () => {
    if (!user) return;
    await svc.requestWaBridgeLogout(user);
    await svc.recordActivityLog(user, {
      category: 'SETTINGS',
      action: 'WA_BRIDGE_LOGOUT',
      targetId: 'wa_bridge_status',
      summary: 'Meminta reset sesi & QR baru untuk WhatsApp Bridge PC Kasir.',
    });
    await loadDataForUser(user);
    notify('info', 'Permintaan putus sesi / QR baru dikirim ke PC Kasir.');
  }, [loadDataForUser, notify, user]);

  const verifyOwnPassword = useCallback(
    async (password: string) => {
      if (!user) throw new Error('Silakan login terlebih dahulu.');
      await svc.verifyCurrentUserPassword(user, password);
    },
    [user],
  );

  const importPosRows = useCallback(
    async (rows: PosRawRow[], fileName: string) => {
      if (!user) throw new Error('Silakan login sebagai Admin atau Kasir.');
      const result = await svc.upsertPosStock(rows, fileName, user);
      await svc.recordActivityLog(user, {
        category: 'PRODUCT',
        action: 'IMPORT_POS_STOCK',
        targetId: fileName,
        summary: `Import stok POS "${fileName}": ${result.updated} diperbarui, ${result.inserted} baru.`,
      });
      await loadDataForUser(user);
      notify(
        'success',
        `Sinkronisasi POS selesai: ${result.updated} diperbarui, ${result.inserted} produk baru.`,
      );
      return result;
    },
    [loadDataForUser, notify, user],
  );

  const saveCategoryItem = useCallback(
    async (input: {
      id?: string;
      nama_kategori: string;
      icon_name: string;
      accent_color: string;
      urutan: number;
    }) => {
      await svc.saveCategory(input);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'CATEGORY',
          action: input.id ? 'UPDATE_CATEGORY' : 'CREATE_CATEGORY',
          targetId: input.id ?? input.nama_kategori,
          summary: input.id
            ? `Mengedit kategori "${input.nama_kategori}".`
            : `Menambah kategori baru "${input.nama_kategori}".`,
        });
        await loadDataForUser(user);
      }
      notify('success', `Kategori "${input.nama_kategori}" disimpan.`);
    },
    [loadDataForUser, notify, user],
  );

  const removeCategoryItem = useCallback(
    async (categoryId: string, confirmPassword?: string) => {
      if (user && requiresCatalogPassword(user.role)) {
        await svc.verifyCurrentUserPassword(user, confirmPassword ?? '');
      }
      const targetName = categories.find((c) => c.id === categoryId)?.nama_kategori ?? categoryId;
      await svc.deleteCategory(categoryId);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'CATEGORY',
          action: 'DELETE_CATEGORY',
          targetId: categoryId,
          summary: `Menghapus kategori "${targetName}".`,
        });
        await loadDataForUser(user);
      }
      notify('success', 'Kategori berhasil dihapus.');
    },
    [categories, loadDataForUser, notify, user],
  );

  const moveCategoryOrder = useCallback(
    async (categoryId: string, dir: 'up' | 'down') => {
      const targetName = categories.find((c) => c.id === categoryId)?.nama_kategori ?? categoryId;
      await svc.reorderCategory(categoryId, dir);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'CATEGORY',
          action: 'UPDATE_CATEGORY',
          targetId: categoryId,
          summary: `Menggeser urutan kategori "${targetName}" (${dir === 'up' ? 'naik' : 'turun'}).`,
        });
        await loadDataForUser(user);
      }
    },
    [categories, loadDataForUser, user],
  );

  const moveCategoryPosition = useCallback(
    async (categoryId: string, targetPosition: number) => {
      const targetName = categories.find((c) => c.id === categoryId)?.nama_kategori ?? categoryId;
      await svc.moveCategoryPosition(categoryId, targetPosition);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'CATEGORY',
          action: 'UPDATE_CATEGORY',
          targetId: categoryId,
          summary: `Memindahkan posisi kategori "${targetName}" ke urutan ${targetPosition}.`,
        });
        await loadDataForUser(user);
      }
    },
    [categories, loadDataForUser, user],
  );

  const saveProductItem = useCallback(
    async (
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
    ) => {
      const prev = products.find((p) => p.kode_barang === input.kode_barang.trim());
      const removedPhoto =
        Boolean(prev?.image_url?.trim()) && !input.image_url?.trim() && !imageFile;
      await svc.saveProduct(input, imageFile, options);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'PRODUCT',
          action: !prev
            ? 'CREATE_PRODUCT'
            : removedPhoto
              ? 'DELETE_PRODUCT_PHOTO'
              : 'UPDATE_PRODUCT',
          targetId: input.kode_barang.trim(),
          summary: !prev
            ? `Menambah produk baru "${input.nama_barang}" (${input.kode_barang.trim()}).`
            : removedPhoto
              ? `Menghapus foto produk "${input.nama_barang}" (${input.kode_barang.trim()}).`
              : `Mengedit produk "${input.nama_barang}" (${input.kode_barang.trim()}).`,
        });
        await loadDataForUser(user);
      }
      notify('success', `Produk "${input.nama_barang}" disimpan.`);
    },
    [loadDataForUser, notify, products, user],
  );

  const bulkAssignProducts = useCallback(
    async (codes: string[], categoryId: string) => {
      const catName = categories.find((c) => c.id === categoryId)?.nama_kategori ?? categoryId;
      await svc.bulkAssignCategory(codes, categoryId);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'PRODUCT',
          action: 'BULK_ASSIGN_CATEGORY',
          targetId: categoryId,
          summary: `Memindahkan ${codes.length} produk ke kategori "${catName}".`,
        });
        await loadDataForUser(user);
      }
      notify('success', `${codes.length} produk dipindahkan ke kategori baru.`);
    },
    [categories, loadDataForUser, notify, user],
  );

  const bulkUploadPhotos = useCallback(
    async (
      items: Array<{ kodeBarang: string; file: File }>,
      options?: { removeBackground?: boolean },
    ) => {
      const result = await svc.bulkUploadProductPhotos(items, options);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'PRODUCT',
          action: 'BULK_UPLOAD_PHOTOS',
          targetId: String(items.length),
          summary: `Upload banyak foto produk: ${result.success} berhasil, ${result.failed.length} gagal.`,
        });
        await loadDataForUser(user);
      }
      if (result.failed.length > 0) {
        notify(
          'error',
          `Upload foto selesai: ${result.success} berhasil, ${result.failed.length} gagal.`,
        );
      } else {
        notify('success', `${result.success} foto produk berhasil dikompres & disimpan.`);
      }
      return result;
    },
    [loadDataForUser, notify, user],
  );

  const addMember = useCallback(
    async (input: {
      nik: string;
      nama_lengkap: string;
      no_wa: string;
      role: UserRole;
      password: string;
    }) => {
      await svc.createMember(input, user ?? undefined);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'MEMBER',
          action: 'CREATE_MEMBER',
          targetId: input.nik.trim(),
          summary: `Menambah akun ${input.nama_lengkap.trim()} (No. Anggota ${input.nik.trim()}, peran ${input.role}).`,
        });
        await loadDataForUser(user);
      }
      notify('success', `Anggota ${input.nama_lengkap} (No. Anggota ${input.nik}) ditambahkan.`);
    },
    [loadDataForUser, notify, user],
  );

  const bulkImportMembers = useCallback(
    async (
      rows: MemberImportPreviewRow[],
      options?: {
        onProgress?: (progress: { processed: number; total: number }) => void;
      },
    ): Promise<MemberBulkImportResult> => {
      const creatableMembers = extractCreatableMembers(rows);
      const skipped = rows.filter((r) => r.action === 'skip').length;
      const total = creatableMembers.length;

      let created = 0;
      let processed = 0;
      const failed: MemberBulkImportResult['failed'] = [];

      options?.onProgress?.({ processed: 0, total });

      for (const [idx, member] of creatableMembers.entries()) {
        try {
          await svc.createMember(member, user ?? undefined);
          created += 1;
        } catch (err) {
          const matchedRow = rows.find((r) => r.nik === member.nik && r.action === 'create');
          failed.push({
            rowIndex: matchedRow?.rowIndex ?? idx + 1,
            nik: member.nik,
            nama_lengkap: member.nama_lengkap,
            error: (err as Error).message || 'Gagal menambah anggota.',
          });
        } finally {
          processed += 1;
          options?.onProgress?.({ processed, total });
        }
      }

      if (created > 0 && user) {
        await svc.recordActivityLog(user, {
          category: 'MEMBER',
          action: 'BULK_IMPORT_MEMBERS',
          targetId: String(created),
          summary: `Upload massal akun: ${created} ditambahkan, ${skipped} dilewati, ${failed.length} gagal.`,
        });
        await loadDataForUser(user);
      }

      if (failed.length > 0 && created === 0) {
        notify('error', `Import anggota gagal: ${failed.length} baris gagal diproses.`);
      } else if (failed.length > 0) {
        notify(
          'info',
          `Import anggota selesai: ${created} ditambahkan, ${skipped} dilewati, ${failed.length} gagal.`,
        );
      } else {
        notify('success', `Import anggota selesai: ${created} ditambahkan, ${skipped} dilewati.`);
      }

      return { created, skipped, failed };
    },
    [loadDataForUser, notify, user],
  );

  const editMember = useCallback(
    async (input: {
      userId: string;
      nik: string;
      nama_lengkap: string;
      no_wa: string;
      role: UserRole;
    }) => {
      await svc.updateMember(input, user ?? undefined);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'MEMBER',
          action: 'UPDATE_MEMBER',
          targetId: input.nik.trim(),
          summary: `Mengedit akun ${input.nama_lengkap.trim()} (No. Anggota ${input.nik.trim()}, peran ${input.role}).`,
        });
        const normalizedWa = validateOptionalIndoWaNumber(input.no_wa, 'Nomor WhatsApp');
        const updatedUser =
          user.id === input.userId
            ? {
                ...user,
                nik: input.nik.trim(),
                nama_lengkap: input.nama_lengkap.trim(),
                no_wa: normalizedWa,
                role: input.role,
              }
            : user;
        if (user.id === input.userId) setUser(updatedUser);
        await loadDataForUser(updatedUser);
      }
      notify('success', `Data anggota ${input.nama_lengkap.trim()} berhasil diperbarui.`);
    },
    [loadDataForUser, notify, user],
  );

  const resetPassword = useCallback(
    async (userId: string, newPassword: string) => {
      await svc.resetMemberPassword(userId, newPassword, user ?? undefined);
      const target = users.find((u) => u.id === userId);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'MEMBER',
          action: 'RESET_MEMBER_PASSWORD',
          targetId: target?.nik ?? userId,
          summary: `Mereset PIN/password akun ${target?.nama_lengkap ?? userId} (No. Anggota ${target?.nik ?? '-'}).`,
        });
        await loadDataForUser(user);
      }
      notify('success', 'Password/PIN anggota berhasil direset.');
    },
    [loadDataForUser, notify, user, users],
  );

  const setMemberActive = useCallback(
    async (userId: string, isActive: boolean) => {
      await svc.toggleMemberActive(userId, isActive, user ?? undefined);
      const target = users.find((u) => u.id === userId);
      if (user) {
        await svc.recordActivityLog(user, {
          category: 'MEMBER',
          action: 'TOGGLE_MEMBER_ACTIVE',
          targetId: target?.nik ?? userId,
          summary: `${isActive ? 'Mengaktifkan' : 'Menonaktifkan'} akun ${target?.nama_lengkap ?? userId} (No. Anggota ${target?.nik ?? '-'}).`,
        });
        await loadDataForUser(user);
      }
      notify('success', isActive ? 'Akun anggota diaktifkan.' : 'Akun anggota dinonaktifkan.');
    },
    [loadDataForUser, notify, user, users],
  );

  const saveSettings = useCallback(
    async (patch: Partial<StoreSettings>) => {
      await svc.updateStoreSettings(patch, user?.role);
      if (user) {
        const changes: string[] = [];
        if (patch.store_name && patch.store_name !== settings.store_name) {
          changes.push(`nama toko -> "${patch.store_name}"`);
        }
        if (patch.admin_wa_number && patch.admin_wa_number !== settings.admin_wa_number) {
          changes.push(`WA kasir -> ${patch.admin_wa_number}`);
        }
        if (patch.webapp_origin_url && patch.webapp_origin_url !== settings.webapp_origin_url) {
          changes.push(`domain webapp -> ${patch.webapp_origin_url}`);
        }
        if (
          patch.pickup_location_note !== undefined &&
          patch.pickup_location_note !== settings.pickup_location_note
        ) {
          changes.push(`lokasi loket -> "${patch.pickup_location_note}"`);
        }
        if (
          patch.operating_days !== undefined &&
          JSON.stringify(patch.operating_days) !== JSON.stringify(settings.operating_days)
        ) {
          changes.push(`hari buka diperbarui (${patch.operating_days.length} hari)`);
        }
        if (patch.opening_time !== undefined && patch.opening_time !== settings.opening_time) {
          changes.push(`jam buka -> ${patch.opening_time}`);
        }
        if (patch.closing_time !== undefined && patch.closing_time !== settings.closing_time) {
          changes.push(`jam tutup -> ${patch.closing_time}`);
        }
        if (
          patch.checkout_start_time !== undefined &&
          patch.checkout_start_time !== settings.checkout_start_time
        ) {
          changes.push(`jam mulai checkout -> ${patch.checkout_start_time}`);
        }
        if (
          patch.checkout_end_time !== undefined &&
          patch.checkout_end_time !== settings.checkout_end_time
        ) {
          changes.push(`jam akhir checkout -> ${patch.checkout_end_time}`);
        }
        if (
          patch.pickup_expiry_minutes !== undefined &&
          patch.pickup_expiry_minutes !== settings.pickup_expiry_minutes
        ) {
          changes.push(`batas ambil -> ${formatPickupDurationLabel(patch.pickup_expiry_minutes)}`);
        }
        if (
          patch.is_preorder_open !== undefined &&
          patch.is_preorder_open !== settings.is_preorder_open
        ) {
          changes.push(patch.is_preorder_open ? 'Pre-Order dibuka' : 'Pre-Order ditutup');
        }
        if (
          patch.max_active_orders_per_member !== undefined &&
          patch.max_active_orders_per_member !== settings.max_active_orders_per_member
        ) {
          changes.push(`kuota order aktif -> ${patch.max_active_orders_per_member}`);
        }
        if (
          patch.min_order_amount !== undefined &&
          patch.min_order_amount !== settings.min_order_amount
        ) {
          changes.push(`min checkout -> Rp ${patch.min_order_amount}`);
        }
        if (
          patch.low_stock_threshold !== undefined &&
          patch.low_stock_threshold !== settings.low_stock_threshold
        ) {
          changes.push(`ambang stok menipis -> ${patch.low_stock_threshold}`);
        }
        if (
          patch.stock_display_mode !== undefined &&
          patch.stock_display_mode !== settings.stock_display_mode
        ) {
          changes.push(`mode tampil stok -> ${patch.stock_display_mode}`);
        }
        if (
          patch.min_promo_discount_percent !== undefined &&
          patch.min_promo_discount_percent !== settings.min_promo_discount_percent
        ) {
          changes.push(`min diskon promo -> ${patch.min_promo_discount_percent}%`);
        }
        if (
          patch.pos_default_cost_margin_percent !== undefined &&
          patch.pos_default_cost_margin_percent !== settings.pos_default_cost_margin_percent
        ) {
          changes.push(`margin HPP POS -> ${patch.pos_default_cost_margin_percent}%`);
        }
        if (
          patch.wa_auto_checkout_kasir !== undefined &&
          patch.wa_auto_checkout_kasir !== settings.wa_auto_checkout_kasir
        ) {
          changes.push(`WA checkout kasir -> ${patch.wa_auto_checkout_kasir ? 'ON' : 'OFF'}`);
        }
        if (
          patch.wa_auto_ready_member !== undefined &&
          patch.wa_auto_ready_member !== settings.wa_auto_ready_member
        ) {
          changes.push(`WA siap diambil -> ${patch.wa_auto_ready_member ? 'ON' : 'OFF'}`);
        }
        if (
          patch.wa_auto_cancelled_member !== undefined &&
          patch.wa_auto_cancelled_member !== settings.wa_auto_cancelled_member
        ) {
          changes.push(`WA dibatalkan -> ${patch.wa_auto_cancelled_member ? 'ON' : 'OFF'}`);
        }
        if (
          patch.wa_auto_expired_member !== undefined &&
          patch.wa_auto_expired_member !== settings.wa_auto_expired_member
        ) {
          changes.push(`WA kadaluarsa -> ${patch.wa_auto_expired_member ? 'ON' : 'OFF'}`);
        }
        if (
          patch.wa_inbound_autoreply_enabled !== undefined &&
          patch.wa_inbound_autoreply_enabled !== settings.wa_inbound_autoreply_enabled
        ) {
          changes.push(
            `auto-reply WA masuk -> ${patch.wa_inbound_autoreply_enabled ? 'ON' : 'OFF'}`,
          );
        }
        if (
          patch.wa_inbound_cooldown_hours !== undefined &&
          patch.wa_inbound_cooldown_hours !== settings.wa_inbound_cooldown_hours
        ) {
          changes.push(`cooldown WA masuk -> ${patch.wa_inbound_cooldown_hours} jam`);
        }
        if (
          patch.wa_speed_preset !== undefined &&
          patch.wa_speed_preset !== settings.wa_speed_preset
        ) {
          changes.push(`kecepatan WA -> ${patch.wa_speed_preset}`);
        }
        await svc.recordActivityLog(user, {
          category: 'SETTINGS',
          action: 'UPDATE_STORE_SETTINGS',
          targetId: 'store_settings',
          summary:
            changes.length > 0
              ? `Memperbarui Pengaturan Toko (${changes.join(', ')}).`
              : 'Menyimpan Pengaturan Toko.',
        });
        await loadDataForUser(user);
      }
      notify('success', 'Pengaturan toko disimpan.');
    },
    [loadDataForUser, notify, settings, user],
  );

  const updateOwnPin = useCallback(
    async (newPassword: string, currentPassword: string) => {
      if (!user) return;
      await svc.changeOwnPassword(newPassword, user.id, currentPassword);
      notify('success', 'Password / PIN Anda berhasil diperbarui.');
    },
    [notify, user],
  );

  const completeOwnWhatsapp = useCallback(
    async (waNumber: string) => {
      if (!user) return;
      const updatedUser = await svc.completeOwnWhatsapp(user.id, waNumber);
      setUser(updatedUser);
      await loadDataForUser(updatedUser);
      notify('success', `Nomor WhatsApp ${updatedUser.no_wa} berhasil disimpan.`);
    },
    [loadDataForUser, notify, user],
  );

  const updateOwnWhatsapp = useCallback(
    async (newWaNumber: string, currentPassword: string) => {
      if (!user) return;
      const updatedUser = await svc.updateOwnWhatsapp(user, newWaNumber, currentPassword);
      setUser(updatedUser);
      await loadDataForUser(updatedUser);
      notify('success', `Nomor WhatsApp berhasil diperbarui menjadi ${updatedUser.no_wa}.`);
    },
    [loadDataForUser, notify, user],
  );

  const clearSelectedDatabaseData = useCallback(
    async (
      selection: DatabaseCleanupSelection,
      adminPassword: string,
      confirmationPhrase?: string,
    ) => {
      if (!user) return;
      const resolved = await svc.clearSelectedDatabaseData(
        user,
        adminPassword,
        selection,
        confirmationPhrase,
      );
      if (resolved.clearTransactions) {
        knownAdminOrderStatusesRef.current = null;
        knownMemberOrderStatusesRef.current = null;
        setMemberClosedAlerts([]);
      }
      if (resolved.clearProducts) {
        setCart([]);
      }
      if (!resolved.clearActivityLogs) {
        const parts: string[] = [];
        if (resolved.clearWaOutbox) parts.push('Log WA');
        if (resolved.clearStockImports) parts.push('Riwayat Import POS');
        if (resolved.clearWaJidCache) parts.push('Cache WA JID');
        if (resolved.clearPriceDrops) parts.push('Label Hemat X%');
        if (resolved.clearProductPhotos) parts.push('Foto Produk');
        if (resolved.clearTransactions) parts.push('Transaksi & Reset Antrian');
        if (resolved.clearProducts) parts.push('Katalog Produk');
        await svc.recordActivityLog(user, {
          category: 'SETTINGS',
          action: 'SELECTIVE_DATABASE_CLEANUP',
          targetId: 'database',
          summary: `Membersihkan data terpilih di Pengaturan Database: ${parts.join(', ')}.`,
        });
      }
      await loadDataForUser(user);
      notify('success', 'Data terpilih berhasil dibersihkan sesuai pilihan Anda.');
    },
    [loadDataForUser, notify, user],
  );

  const resetDemo = useCallback(
    async (includeDemoData = false) => {
      svc.resetDemoDatabase(includeDemoData);
      knownAdminOrderStatusesRef.current = null;
      knownMemberOrderStatusesRef.current = null;
      setMemberClosedAlerts([]);
      setUser(null);
      setCart([]);
      setOrders([]);
      notify(
        'info',
        includeDemoData
          ? 'Contoh data barang & transaksi simulasi berhasil dimuat.'
          : 'Data simulasi lokal dikosongkan (akun & kategori tetap tersimpan).',
      );
    },
    [notify],
  );

  const productMap = useMemo(() => new Map(products.map((p) => [p.kode_barang, p])), [products]);

  const cartCount = useMemo(() => cart.reduce((acc, item) => acc + item.qty, 0), [cart]);

  const cartTotal = useMemo(
    () =>
      cart.reduce((acc, item) => {
        const prod = productMap.get(item.kode_barang);
        return acc + (prod ? prod.harga_satuan * item.qty : 0);
      }, 0),
    [cart, productMap],
  );

  const value: SpiritGoContextValue = {
    user,
    backendMode,
    initializing,
    loadingData,
    categories,
    products,
    orders,
    users,
    settings,
    stockImports,
    activityLogs,
    waOutbox,
    waBridgeStatus,
    cart,
    cartCount,
    cartTotal,
    soundEnabled,
    setSoundEnabled,
    soundVolume,
    setSoundVolume,
    showOutOfStockProducts,
    setShowOutOfStockProducts,
    toasts,
    notify,
    dismissToast,
    memberClosedAlerts,
    dismissMemberClosedAlert,
    login,
    logout,
    refreshData,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    repeatOrderToCart,
    checkout,
    changeOrderStatus,
    retryWaOutbox,
    requestWaBridgeLogout,
    importPosRows,
    saveCategoryItem,
    removeCategoryItem,
    verifyOwnPassword,
    moveCategoryOrder,
    moveCategoryPosition,
    saveProductItem,
    bulkUploadPhotos,
    bulkAssignProducts,
    addMember,
    bulkImportMembers,
    editMember,
    resetPassword,
    setMemberActive,
    saveSettings,
    updateOwnPin,
    completeOwnWhatsapp,
    updateOwnWhatsapp,
    clearSelectedDatabaseData,
    resetDemo,
  };

  return <SpiritGoContext.Provider value={value}>{children}</SpiritGoContext.Provider>;
}

export function useSpiritGo(): SpiritGoContextValue {
  const ctx = useContext(SpiritGoContext);
  if (!ctx) throw new Error('useSpiritGo must be used inside SpiritGoProvider');
  return ctx;
}
