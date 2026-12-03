import { UserRole } from '../types/spiritgo';

/** Admin dan Kasir berhak masuk panel pengelolaan koperasi (Antrean, POS, Katalog, Anggota, Toko, Log). */
export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'kasir';
}

/** Hak istimewa penuh (mis. Pengaturan Database & aksi katalog tanpa konfirmasi password) hanya milik Admin. */
export function isAdminOnlyRole(role?: UserRole | null): boolean {
  return role === 'admin';
}

/** Kasir wajib memasukkan password akunnya sendiri saat menghapus foto produk di mode edit atau menghapus kategori. */
export function requiresCatalogPassword(role?: UserRole | null): boolean {
  return role === 'kasir';
}

/** Kasir boleh mengelola Anggota & Kasir lain, tetapi dilarang membuat/mengubah/menghapus akses akun Admin. */
export function canActorManageTargetUser(
  actorRole: UserRole,
  targetRole: UserRole,
  nextRole: UserRole = targetRole,
): boolean {
  if (actorRole === 'admin') return true;
  if (actorRole !== 'kasir') return false;
  return targetRole !== 'admin' && nextRole !== 'admin';
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'kasir') return 'Kasir';
  return 'Anggota';
}
