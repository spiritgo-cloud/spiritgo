export type UserRole = 'anggota' | 'kasir' | 'admin';

export type ActivityLogCategory = 'SETTINGS' | 'PRODUCT' | 'CATEGORY' | 'MEMBER';

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  actor_nik: string;
  actor_name: string;
  actor_role: 'admin' | 'kasir';
  category: ActivityLogCategory;
  action: string;
  target_id: string;
  summary: string;
  created_at: string;
}

export type OrderStatus = 'PENDING' | 'SIAP_DIAMBIL' | 'SELESAI' | 'DIBATALKAN' | 'KADALUARSA';

export type DataBackendMode = 'supabase' | 'simulation';

export interface AppUser {
  id: string;
  nik: string;
  nama_lengkap: string;
  no_wa: string;
  wa_jid?: string | null;
  wa_updated_at?: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  nama_kategori: string;
  icon_name: string;
  accent_color: string;
  urutan: number;
}

export interface Product {
  kode_barang: string;
  category_id: string;
  nama_barang: string;
  deskripsi: string;
  harga_satuan: number;
  harga_sebelumnya?: number | null;
  stok_tersedia: number;
  image_url: string;
  is_active: boolean;
  updated_at: string;
}

export interface CartItem {
  kode_barang: string;
  qty: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  kode_barang: string;
  nama_barang_snapshot: string;
  kategori_snapshot: string;
  qty: number;
  harga_saat_pesan: number;
}

export interface Order {
  id: string;
  order_code: string;
  user_id: string;
  member_name?: string;
  member_nik?: string;
  member_wa?: string;
  total_harga: number;
  status: OrderStatus;
  notes: string;
  expires_at: string;
  ready_at?: string | null;
  wa_sent_at?: string | null;
  completed_at?: string | null;
  cancelled_by?: string | null;
  created_at: string;
  items: OrderItem[];
}

export type WaEventType =
  | 'CHECKOUT_NOTIFY_ADMIN'
  | 'READY_NOTIFY_MEMBER'
  | 'CANCELLED_NOTIFY_MEMBER'
  | 'EXPIRED_NOTIFY_MEMBER';

export type WaOutboxStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'SKIPPED';

export type WaSpeedPreset = 'NORMAL' | 'SANTAI';

export type StockDisplayMode = 'exact' | 'safe_status';

export type PosPriceRoundingStep = 0 | 100 | 500 | 1000;

export type WaBridgeConnectionState = 'CONNECTED' | 'WAITING_QR' | 'DISCONNECTED';

export interface OrderOutboxPayload {
  order_code?: string;
  store_name?: string;
  pickup_location?: string;
  member_name?: string;
  member_nik?: string;
  total_harga?: number;
  notes?: string;
  expires_at?: string;
  cancelled_by?: string;
  item_count?: number;
  items?: Array<{ nama: string; kategori?: string; qty: number; harga?: number }>;
}

export interface WaOutboxItem {
  id: string;
  order_id: string;
  event_type: WaEventType;
  target_user_id: string | null;
  target_phone: string;
  payload: OrderOutboxPayload;
  message_body?: string | null;
  status: WaOutboxStatus;
  attempts: number;
  max_attempts: number;
  last_error?: string | null;
  scheduled_at: string;
  sent_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface WaBridgeStatus {
  id: number;
  connection_state: WaBridgeConnectionState;
  connected_phone: string;
  qr_string: string;
  qr_updated_at?: string | null;
  last_heartbeat_at?: string | null;
  command: 'NONE' | 'LOGOUT';
  updated_at: string;
}

export interface StoreSettings {
  id: number;
  store_name: string;
  admin_wa_number: string;
  pickup_expiry_minutes: number;
  opening_time: string;
  closing_time: string;
  checkout_start_time?: string;
  checkout_end_time?: string;
  is_preorder_open: boolean;
  operating_days?: number[];
  holiday_message?: string;
  preorder_closed_message?: string;
  store_announcement?: string;
  max_active_orders_per_member?: number;
  min_order_amount?: number;
  low_stock_threshold?: number;
  pos_default_cost_margin_percent?: number;
  pos_preserve_existing_price?: boolean;
  pos_price_rounding_step?: PosPriceRoundingStep;
  min_promo_discount_percent?: number;
  stock_display_mode?: StockDisplayMode;
  wa_auto_checkout_kasir?: boolean;
  wa_auto_ready_member?: boolean;
  wa_auto_cancelled_member?: boolean;
  wa_auto_expired_member?: boolean;
  wa_inbound_autoreply_enabled?: boolean;
  wa_inbound_cooldown_hours?: number;
  wa_speed_preset?: WaSpeedPreset;
  pickup_location_note?: string;
  webapp_origin_url?: string;
  updated_at: string;
}

export interface StockImportLog {
  id: string;
  imported_by: string | null;
  file_name: string;
  total_rows: number;
  updated_count: number;
  inserted_count: number;
  created_at: string;
}

export interface PosRawRow {
  kode_barang: string;
  nama_barang: string;
  kategori?: string;
  harga_satuan: number;
  stok_akhir: number;
}

export type PosPriceSource = 'selling' | 'cost';

export interface PosImportPreviewRow extends PosRawRow {
  rowIndex: number;
  action: 'update' | 'insert' | 'unchanged' | 'invalid';
  prevNama?: string;
  prevKategori?: string;
  prevStok?: number;
  prevHarga?: number;
  rawHargaFile?: number;
  priceSource?: PosPriceSource;
  fractionalStockFrom?: number;
  error?: string;
}

export interface MemberBulkRow {
  nik: string;
  nama_lengkap: string;
  no_wa: string;
  role: UserRole;
  password: string;
}

export interface MemberImportPreviewRow extends MemberBulkRow {
  rowIndex: number;
  rawRole: string;
  action: 'create' | 'skip' | 'invalid';
  error?: string;
}

export interface MemberBulkImportResult {
  created: number;
  skipped: number;
  failed: Array<{
    rowIndex: number;
    nik: string;
    nama_lengkap: string;
    error: string;
  }>;
}

export interface DatabaseCleanupSelection {
  clearWaOutbox: boolean;
  clearActivityLogs: boolean;
  clearStockImports: boolean;
  clearWaJidCache: boolean;
  clearPriceDrops: boolean;
  clearProductPhotos: boolean;
  clearTransactions: boolean;
  clearProducts: boolean;
}
