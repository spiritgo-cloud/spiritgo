import { AppUser, UserRole } from '../types/spiritgo';

/** Admin dan Kasir berhak masuk panel pengelolaan koperasi (Antrean, POS, Katalog, Anggota, Log, Toko). */
export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'kasir';
}

/** Hak istimewa penuh (Pengaturan Database, lihat semua user, buat Admin/Kasir) hanya milik Admin. */
export function isAdminOnlyRole(role?: UserRole | null): boolean {
  return role === 'admin';
}

/** Kasir wajib memasukkan password akunnya sendiri saat menghapus foto produk di mode edit atau menghapus kategori. */
export function requiresCatalogPassword(role?: UserRole | null): boolean {
  return role === 'kasir';
}

/** Visibilitas tabel Data Anggota: Admin melihat semua; Kasir melihat dirinya sendiri + Anggota; Anggota hanya dirinya sendiri. */
export function canActorViewUser(
  actor: Pick<AppUser, 'id' | 'role'>,
  target: Pick<AppUser, 'id' | 'role'>,
): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'kasir') {
    return target.id === actor.id || target.role === 'anggota';
  }
  return target.id === actor.id;
}

/** Izin peran akun baru: Admin boleh buat semua peran; Kasir hanya boleh buat Anggota. */
export function canActorCreateRole(actorRole: UserRole, newRole: UserRole): boolean {
  if (actorRole === 'admin') return true;
  if (actorRole === 'kasir') return newRole === 'anggota';
  return false;
}

/** Kasir hanya boleh mengelola akun Anggota (atau mengedit data dirinya sendiri tanpa mengubah peran). */
export function canActorManageTargetUser(
  actorRole: UserRole,
  targetRole: UserRole,
  nextRole: UserRole = targetRole,
  options?: { actorId?: string; targetId?: string },
): boolean {
  if (actorRole === 'admin') return true;
  if (actorRole !== 'kasir') return false;
  if (options?.actorId && options?.targetId && options.actorId === options.targetId) {
    return nextRole === targetRole;
  }
  return targetRole === 'anggota' && nextRole === 'anggota';
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'kasir') return 'Kasir';
  return 'Anggota';
}
