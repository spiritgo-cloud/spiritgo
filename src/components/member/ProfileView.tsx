import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Edit3,
  KeyRound,
  LogOut,
  PackageX,
  Phone,
  Shield,
  SlidersHorizontal,
  User,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import {
  ALLOWED_PASSWORD_SYMBOLS_LABEL,
  WA_CHANGE_COOLDOWN_DAYS,
  getOrderStatusMeta,
  getWaChangeEligibility,
  normalizeIndoPhone,
  validateIndoWaNumber,
  validatePasswordPolicy,
} from '../../utils/formatters';
import { getRoleLabel } from '../../utils/permissions';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';
import { PasswordInput } from '../common/PasswordInput';
import { WaPhoneInput } from '../common/WaPhoneInput';

export function ProfileView() {
  const {
    user,
    orders,
    updateOwnPin,
    updateOwnWhatsapp,
    logout,
    notify,
    showOutOfStockProducts,
    setShowOutOfStockProducts,
  } = useSpiritGo();

  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const [waModalOpen, setWaModalOpen] = useState(false);
  const [newWa, setNewWa] = useState('62');
  const [waConfirmPass, setWaConfirmPass] = useState('');
  const [savingWa, setSavingWa] = useState(false);

  useEffect(() => {
    if (!waModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !savingWa) {
        setWaModalOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [savingWa, waModalOpen]);

  const activeOrderCount = useMemo(() => {
    if (!user) return 0;
    return orders.filter((o) => o.user_id === user.id && getOrderStatusMeta(o.status).isActive)
      .length;
  }, [orders, user]);

  const waEligibility = useMemo(
    () =>
      getWaChangeEligibility({
        waUpdatedAt: user?.wa_updated_at ?? null,
        activeOrderCount,
      }),
    [activeOrderCount, user?.wa_updated_at],
  );

  if (!user) return null;

  function openWaModal() {
    setNewWa('62');
    setWaConfirmPass('');
    setWaModalOpen(true);
  }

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
    setSavingPin(true);
    try {
      await updateOwnPin(newPin, currentPin);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengganti PIN.');
    } finally {
      setSavingPin(false);
    }
  }

  async function handleChangeWa(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const waCheck = validateIndoWaNumber(newWa, 'Nomor WhatsApp Baru');
    if (!waCheck.valid) {
      notify('error', waCheck.error ?? 'Nomor WhatsApp Baru tidak valid.');
      return;
    }
    if (normalizeIndoPhone(user.no_wa) === waCheck.normalized) {
      notify('error', 'Nomor WhatsApp baru tidak boleh sama dengan nomor yang sedang terdaftar.');
      return;
    }
    if (!waConfirmPass) {
      notify('error', 'Masukkan password saat ini untuk konfirmasi perubahan nomor.');
      return;
    }

    setSavingWa(true);
    try {
      await updateOwnWhatsapp(waCheck.normalized, waConfirmPass);
      setWaModalOpen(false);
      setWaConfirmPass('');
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal memperbarui nomor WhatsApp.');
    } finally {
      setSavingWa(false);
    }
  }

  return (
    <div className="space-y-6">
      <TwoToneHeading
        accent="Profil"
        rest="Akun Koperasi"
        accentTone="orange"
        as="h1"
        className="text-[26px]"
      />

      {/* Mobile: 1 kolom berurutan (1. Identitas+WA -> 2. Preferensi -> 3. Keamanan -> 4. Keluar paling bawah).
          Desktop (lg+): 2 kolom proporsional (Kiri col-span-5: Identitas+WA + Keluar, Kanan col-span-7: Preferensi + Keamanan). */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-5">
          {/* 1. Identitas & Kontak WhatsApp */}
          <section className="order-1 space-y-5 rounded-2xl border border-hairline bg-fog p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-ember-orange text-xl font-semibold text-paper-white">
                {user.nama_lengkap
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s[0])
                  .join('')
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-xl font-semibold text-graphite">
                  {user.nama_lengkap}
                </h2>
                <span className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-paper-white px-3 py-1 text-xs font-semibold text-verdant-green">
                  <Shield className="h-3.5 w-3.5" />
                  {user.role === 'anggota'
                    ? 'Anggota Aktif'
                    : `${getRoleLabel(user.role)} Koperasi`}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-hairline bg-paper-white p-4 text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="flex items-center gap-2 text-[#595959]">
                  <User className="h-4 w-4 shrink-0" /> Nomor Anggota Koperasi
                </span>
                <strong className="font-semibold text-graphite tabular-nums">{user.nik}</strong>
              </div>

              <div className="border-t border-hairline pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[#595959]">
                    <Phone className="h-4 w-4 shrink-0" /> WhatsApp Terdaftar
                  </span>
                  <strong className="font-semibold text-graphite tabular-nums">
                    {user.no_wa || '-'}
                  </strong>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#595959]">
                    {waEligibility.hasActiveOrders
                      ? 'Menunggu pesanan aktif selesai'
                      : waEligibility.cooldownRemainingDays > 0
                        ? `Bisa ubah mandiri ${waEligibility.cooldownRemainingDays} hari lagi`
                        : `Batas ubah mandiri 1x / ${WA_CHANGE_COOLDOWN_DAYS} hari`}
                  </span>
                  <button
                    type="button"
                    onClick={openWaModal}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-fog px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:border-ember-orange hover:bg-paper-white"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-ember-orange" />
                    <span>Ubah Nomor WA</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Zona Keluar (di mobile berada paling bawah aman; di desktop di bawah kartu identitas) */}
          <div className="order-4 rounded-2xl border border-hairline bg-paper-white p-4">
            <button
              type="button"
              onClick={() => void logout()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-white px-5 py-3 text-sm font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar dari Akun</span>
            </button>
          </div>
        </div>

        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-5">
          {/* 2. Preferensi Aplikasi & Perangkat (langsung tampil) */}
          <div className="order-2 space-y-5">
            <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <PackageX className="mt-0.5 h-4 w-4 shrink-0 text-[#595959]" />
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="hidden h-3.5 w-3.5 text-ember-orange sm:inline" />
                      <h2 className="text-base font-semibold text-graphite">
                        Tampilan Barang Stok 0 di Katalog
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[#595959]">
                      Atur apakah barang dengan stok habis (0) ikut ditampilkan di katalog atau
                      disembunyikan agar tampilan belanja lebih ringkas.
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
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

            <NotificationVolumeControl
              title="Volume Suara Notifikasi Pesanan"
              subtitle="Atur volume bunyi notifikasi saat pesanan Anda siap diambil atau selesai diproses kasir di perangkat ini."
              surface="white"
            />
          </div>

          {/* 3. Keamanan Akun — Ubah Password / PIN (Collapsible rapi di Web & Mobile) */}
          <section className="order-3 rounded-2xl border border-hairline bg-paper-white p-6">
            <button
              type="button"
              aria-expanded={passwordSectionOpen}
              onClick={() => setPasswordSectionOpen((prev) => !prev)}
              className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-fog text-ember-orange">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-graphite">Ubah Password / PIN</h2>
                  <p className="text-xs text-[#595959]">
                    Perbarui kata sandi akun (min. 8 karakter: huruf, angka, dan simbol)
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-fog px-3 py-1.5 text-xs font-semibold text-graphite">
                <span>{passwordSectionOpen ? 'Tutup' : 'Buka'}</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${
                    passwordSectionOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {passwordSectionOpen && (
              <form
                onSubmit={handleChangePin}
                className="mt-5 space-y-4 border-t border-hairline pt-5"
              >
                <div>
                  <label
                    htmlFor="current-pin"
                    className="mb-1.5 block text-sm font-semibold text-graphite"
                  >
                    Password / PIN Saat Ini
                  </label>
                  <PasswordInput
                    id="current-pin"
                    toggleLabelPrefix="password saat ini"
                    autoComplete="current-password"
                    required
                    value={currentPin}
                    onChange={setCurrentPin}
                    placeholder="Masukkan password / PIN saat ini"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-pin"
                    className="mb-1.5 block text-sm font-semibold text-graphite"
                  >
                    Password / PIN Baru
                  </label>
                  <PasswordInput
                    id="new-pin"
                    toggleLabelPrefix="password baru"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPin}
                    onChange={setNewPin}
                    placeholder="Minimal 8 karakter (huruf, angka, simbol)"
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
                  <PasswordInput
                    id="confirm-pin"
                    toggleLabelPrefix="ulangi password baru"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPin}
                    onChange={setConfirmPin}
                    placeholder="Ketik ulang password baru"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingPin}
                  className="min-h-[48px] w-full rounded-lg bg-graphite px-6 py-3 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
                >
                  {savingPin ? 'Menyimpan...' : 'Simpan Password Baru'}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>

      {/* Modal Ubah Nomor WhatsApp */}
      {waModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-wa-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 id="change-wa-title" className="text-lg font-semibold text-graphite">
                  Ubah Nomor WhatsApp
                </h2>
                <p className="text-xs font-medium text-[#595959] tabular-nums">
                  Terdaftar saat ini: {user.no_wa || '-'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal ubah WhatsApp"
                disabled={savingWa}
                onClick={() => setWaModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-fog text-graphite hover:bg-[#ececec] disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!waEligibility.allowed ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-[#f5dca8] bg-paper-white p-4 text-xs leading-relaxed text-graphite">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#945300]" />
                  <p>{waEligibility.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  className="min-h-[44px] w-full rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleChangeWa} className="space-y-4">
                <div>
                  <label
                    htmlFor="profile-new-wa"
                    className="mb-1.5 block text-xs font-semibold text-graphite"
                  >
                    Nomor WhatsApp Baru
                  </label>
                  <WaPhoneInput
                    id="profile-new-wa"
                    required
                    lockPrefix62
                    autoPrefixOnFocus
                    value={newWa}
                    onChange={setNewWa}
                    placeholder="6281234567890"
                  />
                  <p className="mt-1 text-xs text-[#595959]">
                    Wajib diawali 628... Setelah berhasil diubah, perubahan berikutnya baru bisa
                    dilakukan setelah {WA_CHANGE_COOLDOWN_DAYS} hari.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="profile-wa-password"
                    className="mb-1.5 block text-xs font-semibold text-graphite"
                  >
                    Konfirmasi Password Saat Ini
                  </label>
                  <PasswordInput
                    id="profile-wa-password"
                    toggleLabelPrefix="password konfirmasi WA"
                    autoComplete="current-password"
                    required
                    value={waConfirmPass}
                    onChange={setWaConfirmPass}
                    placeholder="Masukkan password akun Anda"
                  />
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={savingWa}
                    onClick={() => setWaModalOpen(false)}
                    className="min-h-[44px] flex-1 rounded-lg border border-hairline bg-paper-white px-4 py-2.5 text-sm font-semibold text-graphite hover:bg-fog disabled:opacity-40"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingWa}
                    className="min-h-[44px] flex-1 rounded-lg bg-graphite px-4 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
                  >
                    {savingWa ? 'Menyimpan...' : 'Simpan Nomor Baru'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
