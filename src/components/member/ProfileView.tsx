import React, { useState } from 'react';
import { KeyRound, LogOut, Phone, Shield, User } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { TwoToneHeading } from '../common/BrandMark';
import { NotificationVolumeControl } from '../common/NotificationVolumeControl';

export function ProfileView() {
  const { user, updateOwnPin, logout, notify } = useSpiritGo();
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    if (newPin.trim().length < 6) {
      notify('error', 'Password/PIN baru minimal 6 karakter.');
      return;
    }
    if (newPin !== confirmPin) {
      notify('error', 'Konfirmasi password/PIN tidak cocok.');
      return;
    }
    setSaving(true);
    try {
      await updateOwnPin(newPin);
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
                {user.role === 'admin' ? 'Admin / Kasir Koperasi' : 'Anggota Aktif'}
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
              <label htmlFor="new-pin" className="mb-1.5 block text-sm font-semibold text-graphite">
                Password / PIN Baru
              </label>
              <input
                id="new-pin"
                type="password"
                required
                minLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="min-h-[46px] w-full rounded-lg border border-transparent bg-fog px-4 py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white"
              />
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
                minLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="min-h-[46px] w-full rounded-lg border border-transparent bg-fog px-4 py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white"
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
