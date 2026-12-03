import { describe, expect, it } from 'vitest';
import {
  canActorCreateRole,
  canActorManageTargetUser,
  canActorViewUser,
  getRoleLabel,
  isAdminOnlyRole,
  isStaffRole,
  requiresCatalogPassword,
} from './permissions';

describe('permissions helpers', () => {
  it('distinguishes staff, admin-only, and kasir password rules', () => {
    expect(isStaffRole('admin')).toBe(true);
    expect(isStaffRole('kasir')).toBe(true);
    expect(isStaffRole('anggota')).toBe(false);
    expect(isStaffRole(null)).toBe(false);

    expect(isAdminOnlyRole('admin')).toBe(true);
    expect(isAdminOnlyRole('kasir')).toBe(false);
    expect(isAdminOnlyRole('anggota')).toBe(false);

    expect(requiresCatalogPassword('kasir')).toBe(true);
    expect(requiresCatalogPassword('admin')).toBe(false);
    expect(requiresCatalogPassword('anggota')).toBe(false);

    expect(getRoleLabel('admin')).toBe('Admin');
    expect(getRoleLabel('kasir')).toBe('Kasir');
    expect(getRoleLabel('anggota')).toBe('Anggota');
  });

  it('restricts kasir to viewing only self + anggota and creating/managing only anggota', () => {
    const admin = { id: 'u-adm', role: 'admin' as const };
    const kasirSelf = { id: 'u-kasir-1', role: 'kasir' as const };
    const otherKasir = { id: 'u-kasir-2', role: 'kasir' as const };
    const anggota = { id: 'u-ang', role: 'anggota' as const };

    expect(canActorViewUser(admin, kasirSelf)).toBe(true);
    expect(canActorViewUser(admin, anggota)).toBe(true);

    expect(canActorViewUser(kasirSelf, kasirSelf)).toBe(true);
    expect(canActorViewUser(kasirSelf, anggota)).toBe(true);
    expect(canActorViewUser(kasirSelf, admin)).toBe(false);
    expect(canActorViewUser(kasirSelf, otherKasir)).toBe(false);

    expect(canActorCreateRole('admin', 'admin')).toBe(true);
    expect(canActorCreateRole('admin', 'kasir')).toBe(true);
    expect(canActorCreateRole('kasir', 'anggota')).toBe(true);
    expect(canActorCreateRole('kasir', 'kasir')).toBe(false);
    expect(canActorCreateRole('kasir', 'admin')).toBe(false);

    expect(canActorManageTargetUser('admin', 'admin', 'kasir')).toBe(true);
    expect(canActorManageTargetUser('kasir', 'anggota', 'anggota')).toBe(true);
    expect(canActorManageTargetUser('kasir', 'anggota', 'kasir')).toBe(false);
    expect(canActorManageTargetUser('kasir', 'anggota', 'admin')).toBe(false);
    expect(canActorManageTargetUser('kasir', 'kasir', 'anggota')).toBe(false);
    expect(canActorManageTargetUser('kasir', 'admin', 'admin')).toBe(false);
    expect(
      canActorManageTargetUser('kasir', 'kasir', 'kasir', {
        actorId: 'u-kasir-1',
        targetId: 'u-kasir-1',
      }),
    ).toBe(true);
    expect(canActorManageTargetUser('anggota', 'anggota')).toBe(false);
  });
});
