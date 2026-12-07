import React, { useState } from 'react';
import { KeyRound, LogOut, PackageX, Phone, Shield, User } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { getRoleLabel } from '../../utils/permissions';
import { ALLOWED_PASSWORD_SYMBOLS_LABEL, validatePasswordPolicy } from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';

export function ProfileView() {
  const { user, updateOwnPin, logout, notify, showOutOfStockProducts, setShowOutOfStockProducts } =
    useSpiritGo();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPin) {
      notify('error', 'Masukkan password / PIN saat ini untuk konfirmasi.');
      return;
    }
    const pwCheck = validatePasswordPolicy(newPin);
    if (!pwCheck.valid) {
      notify('error', pwCheck.error ?? 'Password/PIN baru tidak memenuhi syarat.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      notify('error', 'Konfirmasi password/PIN tidak cocok.');
      return;
    }
    setSaving(true);
    try {
      await updateOwnPin(newPin, currentPin);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengganti PIN.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <TwoToneHeading
        accent="Profil"
        rest="Anggota Koperasi"
        accentTone="orange"
        as="h1"
        className="text-[26px]"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl bg-fog p-6 lg:col-span-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-ember-orange text-xl font-semibold text-paper-white">
              {user.nama_lengkap
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join('')
                .toUpperCase()}
            </div>
            <div>
              <h2 className="text-xl font-semibold text-graphite">{user.nama_lengkap}</h2>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-paper-white px-3 py-1 text-xs font-semibold text-verdant-green">
                <Shield className="h-3.5 w-3.5" />
                {user.role === 'anggota' ? 'Anggota Aktif' : `${getRoleLabel(user.role)} Koperasi`}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl bg-paper-white p-4 text-sm">
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#595959]">
                <User className="h-4 w-4" /> NIK Karyawan
              </span>
              <strong className="font-semibold text-graphite tabular-nums">{user.nik}</strong>
            </div>
            <div className="flex items-center justify-between border-t border-hairline py-2">
              <span className="flex items-center gap-2 text-[#595959]">
                <Phone className="h-4 w-4" /> WhatsApp Terdaftar
              </span>
              <strong className="font-semibold text-graphite tabular-nums">
                {user.no_wa || '-'}
              </strong>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => void logout()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-white px-5 py-3 text-sm font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-paper-white p-6 lg:col-span-6">
          <div className="mb-4 flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-ember-orange" />
            <h2 className="text-lg font-semibold text-graphite">Ubah Password / PIN</h2>
          </div>

          <form onSubmit={handleChangePin} className="space-y-4">
            <div>
              <label
                htmlFor="current-pin"
                className="mb-1.5 block text-sm font-semibold text-graphite"
              >
                Password / PIN Saat Ini
              </label>
              <input
                id="current-pin"
                type="password"
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                placeholder="Masukkan password / PIN saat ini"
                className="min-h-[44px] w-full rounded-lg border border-transparent bg-fog px-4 py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white"
              />
            </div>

            <div>
              <label htmlFor="new-pin" className="mb-1.5 block text-sm font-semibold text-graphite">
                Password / PIN Baru
              </label>
              <input
                id="new-pin"
                type="password"
                required
                minLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Minimal 8 karakter (huruf, angka, simbol)"
                className="min-h-[44px] w-full rounded-lg border border-transparent bg-fog px-4 py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white"
              />
              <p className="mt-1 text-xs text-[#595959]">
                Wajib huruf, angka, dan simbol ({ALLOWED_PASSWORD_SYMBOLS_LABEL}). Tanpa spasi.
              </p>
            </div>

            <div>
              <label
                htmlFor="confirm-pin"
                className="mb-1.5 block text-sm font-semibold text-graphite"
              >
                Ulangi Password / PIN Baru
              </label>
              <input
                id="confirm-pin"
                type="password"
                required
                minLength={8}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="min-h-[44px] w-full rounded-lg border border-transparent bg-fog px-4 py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] w-full rounded-lg bg-graphite px-6 py-3 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Password Baru'}
            </button>
          </form>
        </section>

        <div className="lg:col-span-12">
          <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <PackageX className="mt-0.5 h-4 w-4 shrink-0 text-[#595959]" />
                <div>
                  <h2 className="text-base font-semibold text-graphite">
                    Tampilan Barang Stok 0 di Katalog
                  </h2>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    Atur apakah barang dengan stok habis (0) ikut ditampilkan di katalog atau
                    disembunyikan agar tampilan belanja lebih ringkas.
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  showOutOfStockProducts
                    ? 'bg-[#fff1eb] text-ember-orange'
                    : 'border border-hairline bg-fog text-[#737373]'
                }`}
              >
                {showOutOfStockProducts ? 'Tampil' : 'Disembunyikan'}
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={showOutOfStockProducts}
              aria-label="Tampilkan barang stok 0 di katalog"
              onClick={() => {
                const next = !showOutOfStockProducts;
                setShowOutOfStockProducts(next);
                notify(
                  'info',
                  next
                    ? 'Barang stok 0 sekarang ditampilkan di katalog.'
                    : 'Barang stok 0 disembunyikan dari katalog.',
                );
              }}
              className={`flex min-h-[52px] w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors ${
                showOutOfStockProducts
                  ? 'border-ember-orange bg-paper-white'
                  : 'border-hairline bg-fog'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-graphite">Munculkan Barang Stok 0</div>
                <div className="text-xs text-[#595959]">
                  {showOutOfStockProducts
                    ? 'Aktif: barang stok 0 tampil di bagian bawah katalog dan filter Stok Habis tersedia.'
                    : 'Nonaktif: hanya barang dengan stok tersedia yang ditampilkan di katalog.'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    showOutOfStockProducts ? 'text-ember-orange' : 'text-[#737373]'
                  }`}
                >
                  {showOutOfStockProducts ? 'ON' : 'OFF'}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    showOutOfStockProducts ? 'bg-ember-orange' : 'bg-[#cccccc]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-paper-white transition-transform ${
                      showOutOfStockProducts ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </div>
            </button>
          </section>
        </div>

        <div className="lg:col-span-12">
          <NotificationVolumeControl
            title="Volume Suara Notifikasi Pesanan"
            subtitle="Atur volume bunyi notifikasi saat pesanan Anda siap diambil atau selesai diproses kasir di perangkat ini."
            surface="white"
          />
        </div>
      </div>
    </div>
  );
}
