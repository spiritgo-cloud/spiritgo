import React, { useMemo, useState } from 'react';
import { Database, Eye, EyeOff, Lock, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { DatabaseCleanupSelection } from '../../types/spiritgo';
import {
  DatabaseCleanupKey,
  EMPTY_DATABASE_CLEANUP_SELECTION,
  countSelectedCleanupTargets,
  getDatabaseCleanupConfirmationSpec,
  getLockedCleanupReason,
  isCustomProductImageUrl,
  resolveDatabaseCleanupSelection,
} from '../../utils/databaseCleanup';

interface CleanupOptionItem {
  key: DatabaseCleanupKey;
  label: string;
  description: string;
  count: number;
  tier: 'standard' | 'critical';
}

export function DatabaseCleanupPanel() {
  const {
    products,
    orders,
    users,
    stockImports,
    activityLogs,
    waOutbox,
    backendMode,
    clearSelectedDatabaseData,
    resetDemo,
    notify,
  } = useSpiritGo();

  const [rawSelection, setRawSelection] = useState<DatabaseCleanupSelection>(
    EMPTY_DATABASE_CLEANUP_SELECTION,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [executing, setExecuting] = useState(false);

  const resolvedSelection = useMemo(
    () => resolveDatabaseCleanupSelection(rawSelection),
    [rawSelection],
  );
  const selectedCount = useMemo(
    () => countSelectedCleanupTargets(resolvedSelection),
    [resolvedSelection],
  );
  const confirmationSpec = useMemo(
    () => getDatabaseCleanupConfirmationSpec(resolvedSelection),
    [resolvedSelection],
  );

  const options = useMemo<CleanupOptionItem[]>(() => {
    const waJidCount = users.filter((u) => Boolean(u.wa_jid?.trim())).length;
    const promoCount = products.filter(
      (p) => p.harga_sebelumnya != null && p.harga_sebelumnya > p.harga_satuan,
    ).length;
    const photoCount = products.filter((p) => isCustomProductImageUrl(p.image_url)).length;

    return [
      {
        key: 'clearWaOutbox',
        label: 'Log Antrean WhatsApp',
        description:
          'Menghapus seluruh riwayat antrean & log pengiriman WA tanpa memengaruhi pesanan maupun pairing QR.',
        count: waOutbox.length,
        tier: 'standard',
      },
      {
        key: 'clearActivityLogs',
        label: 'Log Aktivitas Staff',
        description: 'Menghapus catatan audit aktivitas Admin dan Kasir.',
        count: activityLogs.length,
        tier: 'standard',
      },
      {
        key: 'clearStockImports',
        label: 'Riwayat Import Stok POS',
        description:
          'Menghapus histori unggahan Excel import stok tanpa mengubah daftar produk dan stok saat ini.',
        count: stockImports.length,
        tier: 'standard',
      },
      {
        key: 'clearWaJidCache',
        label: 'Cache Alamat WA Anggota',
        description:
          'Mengosongkan cache wa_jid agar bridge memverifikasi ulang nomor WA anggota tanpa mengubah no_wa atau akun.',
        count: waJidCount,
        tier: 'standard',
      },
      {
        key: 'clearPriceDrops',
        label: 'Label Promo Hemat X%',
        description:
          'Menghapus badge promo penurunan harga pada seluruh produk tanpa mengubah harga jual maupun stok.',
        count: promoCount,
        tier: 'standard',
      },
      {
        key: 'clearProductPhotos',
        label: 'Foto Produk di Storage Saja',
        description:
          'Menghapus file foto unggahan pada bucket storage dan mengembalikan gambar produk ke ilustrasi bawaan.',
        count: photoCount,
        tier: 'standard',
      },
      {
        key: 'clearTransactions',
        label: 'Transaksi Pesanan & Reset Nomor Antrian',
        description:
          'Mengembalikan stok pesanan aktif ke katalog, menghapus semua pesanan, dan mereset nomor antrian kembali ke 00001.',
        count: orders.length,
        tier: 'critical',
      },
      {
        key: 'clearProducts',
        label: 'Katalog Produk Total',
        description:
          'Menghapus seluruh daftar barang, foto storage, promo, sekaligus mengosongkan transaksi pesanan dan mereset nomor antrian.',
        count: products.length,
        tier: 'critical',
      },
    ];
  }, [activityLogs.length, orders.length, products, stockImports.length, users, waOutbox.length]);

  const standardOptions = options.filter((item) => item.tier === 'standard');
  const criticalOptions = options.filter((item) => item.tier === 'critical');

  function toggleTarget(key: DatabaseCleanupKey, checked: boolean) {
    setRawSelection((prev) => {
      const next = { ...prev, [key]: checked };
      if (key === 'clearProducts' && checked) {
        next.clearTransactions = true;
        next.clearWaOutbox = true;
        next.clearProductPhotos = true;
        next.clearPriceDrops = true;
      } else if (key === 'clearTransactions' && checked) {
        next.clearWaOutbox = true;
      }
      return next;
    });
    setConfirmationPhrase('');
  }

  function resetAllCheckboxes() {
    setRawSelection(EMPTY_DATABASE_CLEANUP_SELECTION);
    setConfirmOpen(false);
    setAdminPassword('');
    setShowPassword(false);
    setConfirmationPhrase('');
  }

  const phraseSatisfied =
    !confirmationSpec.requiredPhrase ||
    confirmationPhrase.trim().toUpperCase() === confirmationSpec.requiredPhrase;

  async function handleConfirmSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedCount === 0) return;
    if (!adminPassword) {
      notify('error', 'Masukkan password admin terlebih dahulu.');
      return;
    }
    if (!phraseSatisfied && confirmationSpec.requiredPhrase) {
      notify(
        'error',
        `Ketik "${confirmationSpec.requiredPhrase}" dengan benar untuk konfirmasi ganda.`,
      );
      return;
    }

    setExecuting(true);
    try {
      await clearSelectedDatabaseData(resolvedSelection, adminPassword, confirmationPhrase);
      resetAllCheckboxes();
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal membersihkan data terpilih.');
    } finally {
      setExecuting(false);
    }
  }

  function renderOptionRow(item: CleanupOptionItem) {
    const isChecked = resolvedSelection[item.key];
    const lockedReason = getLockedCleanupReason(item.key, resolvedSelection);
    const isCritical = item.tier === 'critical';

    return (
      <label
        key={item.key}
        htmlFor={`cleanup-${item.key}`}
        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs transition-colors ${
          isChecked
            ? isCritical
              ? 'border-[#f5c2c7] bg-[#fff5f6]'
              : 'border-[#f5dca8] bg-[#fffaf0]'
            : 'border-hairline bg-paper-white hover:bg-fog'
        } ${lockedReason ? 'cursor-not-allowed' : ''}`}
      >
        <input
          id={`cleanup-${item.key}`}
          type="checkbox"
          checked={isChecked}
          disabled={Boolean(lockedReason) || executing}
          onChange={(e) => toggleTarget(item.key, e.target.checked)}
          className={`mt-0.5 h-4 w-4 shrink-0 rounded ${
            isCritical ? 'accent-alert-red' : 'accent-ember-orange'
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-graphite">{item.label}</span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                isCritical
                  ? 'border-[#f5c2c7] bg-paper-white text-alert-red'
                  : 'border-hairline bg-fog text-[#595959]'
              }`}
            >
              {item.count} entri
            </span>
          </div>
          <p className="mt-1 leading-relaxed text-[#595959]">{item.description}</p>
          {lockedReason && (
            <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#f5dca8] bg-paper-white px-2 py-0.5 text-[11px] font-semibold text-[#945300]">
              <Lock className="h-3 w-3 shrink-0" />
              <span>{lockedReason}</span>
            </p>
          )}
        </div>
      </label>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl bg-fog p-6 lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Database className="h-5 w-5 text-ember-orange" />
          <div>
            <h2 className="text-base font-semibold text-graphite">Pemeliharaan Data Toko</h2>
            <p className="text-xs text-[#595959]">
              Centang data yang ingin dibersihkan secara selektif. Setiap aksi wajib konfirmasi
              password Admin.
            </p>
          </div>
        </div>
        {selectedCount > 0 && (
          <button
            type="button"
            disabled={executing}
            onClick={resetAllCheckboxes}
            className="rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-semibold text-[#595959] transition-colors hover:text-graphite disabled:opacity-50"
          >
            Reset Pilihan
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#595959]">
          Pembersihan Log, Cache &amp; Atribut (Konfirmasi Password Admin)
        </p>
        <div className="space-y-2">{standardOptions.map(renderOptionRow)}</div>
      </div>

      <div className="space-y-2.5 pt-1">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-alert-red">
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>Data Kritis (Wajib Verifikasi Ganda: Password Admin + Frasa Konfirmasi)</span>
        </p>
        <div className="space-y-2">{criticalOptions.map(renderOptionRow)}</div>
      </div>

      {confirmOpen && selectedCount > 0 ? (
        <form
          onSubmit={handleConfirmSubmit}
          aria-label="Konfirmasi Penghapusan Data"
          className={`space-y-3 rounded-xl border bg-paper-white p-4 text-xs ${
            confirmationSpec.riskLevel === 'critical'
              ? 'border-alert-red'
              : confirmationSpec.riskLevel === 'high'
                ? 'border-[#f5c2c7]'
                : 'border-[#f5dca8]'
          }`}
        >
          <div className="space-y-1">
            <p
              className={`font-semibold ${
                confirmationSpec.riskLevel === 'standard' ? 'text-[#945300]' : 'text-alert-red'
              }`}
            >
              Anda akan membersihkan {selectedCount} jenis data berikut:
            </p>
            <ul className="list-disc space-y-0.5 pl-4 text-[#595959]">
              {confirmationSpec.selectedLabels.map((label) => (
                <li key={label} className="font-medium text-graphite">
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label
              htmlFor="db-cleanup-password"
              className="mb-1.5 block font-semibold text-graphite"
            >
              Masukkan Password Admin untuk Konfirmasi:
            </label>
            <div className="relative">
              <input
                id="db-cleanup-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Masukkan password admin Anda"
                className="min-h-[40px] w-full rounded-lg border border-hairline bg-fog px-3.5 py-2 pr-10 text-xs font-semibold text-graphite focus:border-ember-orange focus:bg-paper-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#595959] hover:bg-paper-white"
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {confirmationSpec.requiredPhrase && (
            <div>
              <label
                htmlFor="db-cleanup-phrase"
                className="mb-1.5 block font-semibold text-alert-red"
              >
                Verifikasi Ganda: Ketik{' '}
                <code className="rounded bg-fog px-1.5 py-0.5 font-mono">
                  {confirmationSpec.requiredPhrase}
                </code>{' '}
                untuk melanjutkan:
              </label>
              <input
                id="db-cleanup-phrase"
                type="text"
                required
                value={confirmationPhrase}
                onChange={(e) => setConfirmationPhrase(e.target.value)}
                placeholder={`Ketik ${confirmationSpec.requiredPhrase}`}
                className="min-h-[40px] w-full rounded-lg border border-[#f5c2c7] bg-fog px-3.5 py-2 text-xs font-semibold text-graphite uppercase focus:border-alert-red focus:bg-paper-white focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={executing || !adminPassword || !phraseSatisfied}
              className={`min-h-[40px] rounded-lg px-4 py-2 font-semibold text-paper-white transition-colors disabled:opacity-50 ${
                confirmationSpec.riskLevel === 'standard'
                  ? 'bg-ember-orange hover:bg-signal-red-orange'
                  : 'bg-alert-red hover:opacity-95'
              }`}
            >
              {executing ? 'Membersihkan...' : `Ya, Bersihkan ${selectedCount} Data Terpilih`}
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={() => {
                setConfirmOpen(false);
                setAdminPassword('');
                setShowPassword(false);
                setConfirmationPhrase('');
              }}
              className="min-h-[40px] rounded-lg border border-hairline bg-paper-white px-4 py-2 font-semibold text-graphite transition-colors hover:bg-fog disabled:opacity-50"
            >
              Batal
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => {
            setAdminPassword('');
            setShowPassword(false);
            setConfirmationPhrase('');
            setConfirmOpen(true);
          }}
          className={`inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            confirmationSpec.riskLevel === 'standard'
              ? 'border-[#f5dca8] bg-paper-white text-[#945300] hover:bg-[#fff6e5]'
              : 'border-[#f5c2c7] bg-paper-white text-alert-red hover:bg-[#ffecef]'
          }`}
        >
          <Trash2 className="h-4 w-4" />
          <span>
            {selectedCount > 0
              ? `Hapus Data Terpilih (${selectedCount} item)`
              : 'Pilih Minimal 1 Data di Atas untuk Dihapus'}
          </span>
        </button>
      )}

      {backendMode === 'simulation' && (
        <button
          type="button"
          disabled={executing}
          onClick={() => void resetDemo(true)}
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-white px-4 py-2 text-xs font-semibold text-[#595959] transition-colors hover:text-graphite disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Muat Contoh Data Simulasi (Demo)</span>
        </button>
      )}
    </section>
  );
}
