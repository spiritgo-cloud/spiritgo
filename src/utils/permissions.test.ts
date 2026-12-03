import { describe, expect, it } from 'vitest';
import {
  canActorManageTargetUser,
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

  it('prevents kasir from managing or escalating to admin accounts', () => {
    expect(canActorManageTargetUser('admin', 'admin', 'kasir')).toBe(true);
    expect(canActorManageTargetUser('admin', 'anggota', 'admin')).toBe(true);

    expect(canActorManageTargetUser('kasir', 'anggota', 'anggota')).toBe(true);
    expect(canActorManageTargetUser('kasir', 'anggota', 'kasir')).toBe(true);
    expect(canActorManageTargetUser('kasir', 'kasir', 'anggota')).toBe(true);
    expect(canActorManageTargetUser('kasir', 'anggota', 'admin')).toBe(false);
    expect(canActorManageTargetUser('kasir', 'admin', 'admin')).toBe(false);
    expect(canActorManageTargetUser('kasir', 'admin', 'kasir')).toBe(false);
    expect(canActorManageTargetUser('anggota', 'anggota')).toBe(false);
  });
});
