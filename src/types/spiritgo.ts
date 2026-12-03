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

export interface StoreSettings {
  id: number;
  store_name: string;
  admin_wa_number: string;
  pickup_expiry_minutes: number;
  opening_time: string;
  closing_time: string;
  is_preorder_open: boolean;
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
