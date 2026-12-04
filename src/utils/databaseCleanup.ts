import { DatabaseCleanupSelection } from '../types/spiritgo';

export type DatabaseCleanupKey = keyof DatabaseCleanupSelection;

export const EMPTY_DATABASE_CLEANUP_SELECTION: DatabaseCleanupSelection = {
  clearWaOutbox: false,
  clearActivityLogs: false,
  clearStockImports: false,
  clearWaJidCache: false,
  clearPriceDrops: false,
  clearProductPhotos: false,
  clearTransactions: false,
  clearProducts: false,
};

/**
 * Menormalkan pilihan penghapusan dengan aturan ketergantungan FK:
 * - Menghapus Katalog Produk otomatis menghapus Transaksi Pesanan (+ Reset Antrian),
 *   Log Antrean WA, Foto Produk, dan Label Promo Hemat X%.
 * - Menghapus Transaksi Pesanan otomatis menghapus Log Antrean WA (`on delete cascade`).
 */
export function resolveDatabaseCleanupSelection(
  selection: DatabaseCleanupSelection,
): DatabaseCleanupSelection {
  const clearProducts = Boolean(selection.clearProducts);
  const clearTransactions = Boolean(selection.clearTransactions) || clearProducts;
  const clearWaOutbox = Boolean(selection.clearWaOutbox) || clearTransactions;
  const clearProductPhotos = Boolean(selection.clearProductPhotos) || clearProducts;
  const clearPriceDrops = Boolean(selection.clearPriceDrops) || clearProducts;

  return {
    clearWaOutbox,
    clearActivityLogs: Boolean(selection.clearActivityLogs),
    clearStockImports: Boolean(selection.clearStockImports),
    clearWaJidCache: Boolean(selection.clearWaJidCache),
    clearPriceDrops,
    clearProductPhotos,
    clearTransactions,
    clearProducts,
  };
}

export function getLockedCleanupReason(
  key: DatabaseCleanupKey,
  selection: DatabaseCleanupSelection,
): string | null {
  if (selection.clearProducts) {
    if (key === 'clearTransactions') {
      return 'Otomatis ikut dihapus & antrian direset ke 00001 karena pesanan terikat ke katalog produk.';
    }
    if (key === 'clearWaOutbox') {
      return 'Otomatis ikut terhapus bersama data pesanan.';
    }
    if (key === 'clearProductPhotos' || key === 'clearPriceDrops') {
      return 'Otomatis ikut terhapus karena seluruh produk dikosongkan.';
    }
  }
  if (selection.clearTransactions && key === 'clearWaOutbox') {
    return 'Otomatis ikut terhapus bersama transaksi pesanan.';
  }
  return null;
}

export function countSelectedCleanupTargets(selection: DatabaseCleanupSelection): number {
  const resolved = resolveDatabaseCleanupSelection(selection);
  return Object.values(resolved).filter(Boolean).length;
}

/** Menilai apakah `image_url` merupakan foto unggahan kustom (bukan gambar/ilustrasi bawaan). */
export function isCustomProductImageUrl(imageUrl?: string | null): boolean {
  const trimmed = imageUrl?.trim() ?? '';
  if (!trimmed) return false;
  return !trimmed.startsWith('/images/') && !trimmed.startsWith('data:image/svg+xml');
}

export interface DatabaseCleanupConfirmationSpec {
  riskLevel: 'standard' | 'high' | 'critical';
  requiresPassword: true;
  requiredPhrase: 'HAPUS TRANSAKSI' | 'HAPUS SEMUA PRODUK' | null;
  selectedLabels: string[];
}

const CLEANUP_LABELS: Record<DatabaseCleanupKey, string> = {
  clearWaOutbox: 'Log Antrean WhatsApp',
  clearActivityLogs: 'Log Aktivitas Staff',
  clearStockImports: 'Riwayat Import Stok POS',
  clearWaJidCache: 'Cache Alamat WA Anggota',
  clearPriceDrops: 'Label Promo Hemat X%',
  clearProductPhotos: 'Foto Produk di Storage',
  clearTransactions: 'Transaksi Pesanan & Reset Nomor Antrian',
  clearProducts: 'Katalog Produk Total',
};

/** Menentukan level pengamanan & frasa verifikasi ganda berdasarkan pilihan checklist. */
export function getDatabaseCleanupConfirmationSpec(
  selection: DatabaseCleanupSelection,
): DatabaseCleanupConfirmationSpec {
  const resolved = resolveDatabaseCleanupSelection(selection);
  const selectedLabels = (Object.keys(CLEANUP_LABELS) as DatabaseCleanupKey[])
    .filter((key) => resolved[key])
    .map((key) => CLEANUP_LABELS[key]);

  if (resolved.clearProducts) {
    return {
      riskLevel: 'critical',
      requiresPassword: true,
      requiredPhrase: 'HAPUS SEMUA PRODUK',
      selectedLabels,
    };
  }
  if (resolved.clearTransactions) {
    return {
      riskLevel: 'high',
      requiresPassword: true,
      requiredPhrase: 'HAPUS TRANSAKSI',
      selectedLabels,
    };
  }
  return {
    riskLevel: 'standard',
    requiresPassword: true,
    requiredPhrase: null,
    selectedLabels,
  };
}
