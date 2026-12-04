import { describe, expect, it } from 'vitest';
import {
  EMPTY_DATABASE_CLEANUP_SELECTION,
  countSelectedCleanupTargets,
  getDatabaseCleanupConfirmationSpec,
  getLockedCleanupReason,
  resolveDatabaseCleanupSelection,
} from './databaseCleanup';

describe('databaseCleanup helpers', () => {
  it('resolves FK dependency auto-ticks and locking reasons across light, transaction, and product tiers', () => {
    // Light item alone requires standard password only
    const light = resolveDatabaseCleanupSelection({
      ...EMPTY_DATABASE_CLEANUP_SELECTION,
      clearStockImports: true,
      clearPriceDrops: true,
    });
    expect(light.clearTransactions).toBe(false);
    expect(light.clearProducts).toBe(false);
    expect(countSelectedCleanupTargets(light)).toBe(2);
    expect(getDatabaseCleanupConfirmationSpec(light)).toMatchObject({
      riskLevel: 'standard',
      requiresPassword: true,
      requiredPhrase: null,
    });

    // Transaction cleanup auto-locks WA outbox and requires HAPUS TRANSAKSI
    const txOnly = resolveDatabaseCleanupSelection({
      ...EMPTY_DATABASE_CLEANUP_SELECTION,
      clearTransactions: true,
    });
    expect(txOnly.clearWaOutbox).toBe(true);
    expect(txOnly.clearProducts).toBe(false);
    expect(getLockedCleanupReason('clearWaOutbox', txOnly)).toMatch(/pesanan/i);
    expect(getDatabaseCleanupConfirmationSpec(txOnly)).toMatchObject({
      riskLevel: 'high',
      requiresPassword: true,
      requiredPhrase: 'HAPUS TRANSAKSI',
    });

    // Product cleanup auto-locks transactions, WA outbox, photos, and price drops + requires HAPUS SEMUA PRODUK
    const productsAll = resolveDatabaseCleanupSelection({
      ...EMPTY_DATABASE_CLEANUP_SELECTION,
      clearProducts: true,
    });
    expect(productsAll.clearTransactions).toBe(true);
    expect(productsAll.clearWaOutbox).toBe(true);
    expect(productsAll.clearProductPhotos).toBe(true);
    expect(productsAll.clearPriceDrops).toBe(true);
    expect(productsAll.clearStockImports).toBe(false);
    expect(productsAll.clearActivityLogs).toBe(false);
    expect(getLockedCleanupReason('clearTransactions', productsAll)).toMatch(/00001/);
    expect(getDatabaseCleanupConfirmationSpec(productsAll)).toMatchObject({
      riskLevel: 'critical',
      requiresPassword: true,
      requiredPhrase: 'HAPUS SEMUA PRODUK',
    });
  });
});
