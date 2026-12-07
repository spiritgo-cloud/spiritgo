import React, { useState } from 'react';
import { LogOut, MessageSquare, ShieldCheck } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { validateIndoWaNumber } from '../../utils/formatters';
import { BrandMark } from '../common/BrandMark';
import { WaPhoneInput } from '../common/WaPhoneInput';

/**
 * Gerbang wajib melengkapi nomor WhatsApp aktif setelah login / restore sesi
 * apabila profil pengguna belum memiliki nomor WA berformat `628...`.
 */
export function WhatsappOnboardingGate() {
  const { user, settings, completeOwnWhatsapp, logout, notify } = useSpiritGo();
  const [waNumber, setWaNumber] = useState('62');
  const [confirmWaNumber, setConfirmWaNumber] = useState('62');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    const waCheck = validateIndoWaNumber(waNumber, 'Nomor WhatsApp Aktif');
    if (!waCheck.valid) {
      const msg = waCheck.error ?? 'Nomor WhatsApp Aktif tidak valid.';
      setErrorMsg(msg);
      notify('error', msg);
      return;
    }

    const confirmCheck = validateIndoWaNumber(confirmWaNumber, 'Konfirmasi Nomor WhatsApp');
    if (!confirmCheck.valid || waCheck.normalized !== confirmCheck.normalized) {
      const msg = 'Konfirmasi nomor WhatsApp tidak cocok. Pastikan kedua input sama persis.';
      setErrorMsg(msg);
      notify('error', msg);
      return;
    }

    setSaving(true);
    try {
      await completeOwnWhatsapp(waCheck.normalized);
    } catch (err) {
      const msg = (err as Error).message || 'Gagal menyimpan nomor WhatsApp.';
      setErrorMsg(msg);
      notify('error', msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper-white text-graphite">
      <header className="border-b border-hairline bg-paper-white">
        <div className="mx-auto flex max-w-spirit items-center justify-between gap-3 px-5 py-4">
          <BrandMark subtitle={settings.store_name} />
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar / Ganti Akun</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-5 py-10 sm:py-16">
        <section className="rounded-2xl border border-hairline bg-paper-white p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-lg bg-fog px-3 py-1 text-xs font-semibold text-ember-orange">
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Verifikasi Kontak Awal</span>
            </div>
            <h1 className="text-2xl font-semibold text-graphite">Lengkapi Nomor WhatsApp Aktif</h1>
            <p className="text-sm leading-relaxed text-[#595959]">
              Halo <strong className="font-semibold text-graphite">{user.nama_lengkap}</strong> (No.
              Anggota <span className="font-semibold text-graphite tabular-nums">{user.nik}</span>),
              akun Anda belum memiliki nomor WhatsApp aktif. Nomor ini wajib diisi agar notifikasi
              saat pesanan siap diambil terkirim otomatis.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#ffc6ce] bg-paper-white px-4 py-3 text-sm font-medium text-alert-red"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="onboarding-wa"
                className="mb-1.5 block text-sm font-semibold text-graphite"
              >
                Nomor WhatsApp Aktif
              </label>
              <WaPhoneInput
                id="onboarding-wa"
                required
                lockPrefix62
                autoPrefixOnFocus
                value={waNumber}
                onChange={setWaNumber}
                placeholder="6281234567890"
              />
              <p className="mt-1 text-xs text-[#595959]">
                Awalan 62 terisi otomatis. Ketik 08... atau tempel +628... untuk normalisasi
                otomatis.
              </p>
            </div>

            <div>
              <label
                htmlFor="onboarding-wa-confirm"
                className="mb-1.5 block text-sm font-semibold text-graphite"
              >
                Konfirmasi Nomor WhatsApp
              </label>
              <WaPhoneInput
                id="onboarding-wa-confirm"
                required
                lockPrefix62
                autoPrefixOnFocus
                allowPaste={false}
                value={confirmWaNumber}
                onChange={setConfirmWaNumber}
                placeholder="Ketik ulang nomor WhatsApp"
              />
              <p className="mt-1 text-xs text-[#595959]">
                Ketik ulang nomor WhatsApp Anda untuk mencegah kesalahan pengetikan.
              </p>
            </div>

            <div className="rounded-xl border border-hairline bg-fog px-4 py-3 text-xs leading-relaxed text-[#595959]">
              <div className="flex items-center gap-1.5 font-semibold text-graphite">
                <ShieldCheck className="h-4 w-4 text-verdant-green" />
                <span>Catatan Privasi &amp; Perubahan Nomor</span>
              </div>
              <p className="mt-1">
                Setelah masuk ke menu utama, perubahan nomor WhatsApp mandiri di Profil dibatasi
                maksimal 1 kali setiap 30 hari dan tidak bisa dilakukan saat ada pesanan aktif.
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] w-full rounded-lg bg-graphite px-5 py-3 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan & Masuk ke Menu Utama'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
