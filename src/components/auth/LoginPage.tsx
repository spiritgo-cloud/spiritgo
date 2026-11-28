import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { BrandMark, TwoToneHeading } from '../common/BrandMark';

export function LoginPage({ onOpenAndroidMockup }: { onOpenAndroidMockup: () => void }) {
  const { login, backendMode, settings, notify } = useSpiritGo();
  const [nik, setNik] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await login(nik, password);
    } catch (err) {
      const msg = (err as Error).message || 'Gagal masuk.';
      setErrorMsg(msg);
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickDemo(demoNik: string, demoPin: string) {
    setNik(demoNik);
    setPassword(demoPin);
    setErrorMsg('');
    setSubmitting(true);
    try {
      await login(demoNik, demoPin);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper-white text-graphite">
      {/* Header minimal sesuai DESIGN.md */}
      <header className="border-b border-hairline bg-paper-white">
        <div className="mx-auto flex max-w-spirit items-center justify-between px-5 py-4">
          <BrandMark subtitle={settings.store_name} />
          <div className="flex items-center gap-3">
            <span
              className={`hidden items-center gap-1.5 rounded-spirit px-3 py-1.5 text-xs font-semibold sm:inline-flex ${
                backendMode === 'supabase'
                  ? 'bg-[#eaf9ef] text-verdant-green'
                  : 'bg-fog text-[#595959]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendMode === 'supabase' ? 'bg-verdant-green' : 'bg-ember-orange'
                }`}
              />
              {backendMode === 'supabase' ? 'Supabase Live' : 'Mode Simulasi Lokal'}
            </span>
            <button
              type="button"
              onClick={onOpenAndroidMockup}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-spirit bg-ember-orange px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-signal-red-orange"
            >
              <Smartphone className="h-4 w-4" />
              <span>Model Android (Mockup)</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-spirit grid-cols-1 items-center gap-10 px-5 py-10 lg:grid-cols-12 lg:py-16">
        {/* Kiri: Hero Two-Tone & Nilai Utama */}
        <section className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-spirit bg-fog px-4 py-2 text-xs font-semibold text-graphite">
            <ShieldCheck className="h-4 w-4 text-verdant-green" />
            <span>Akses Eksklusif Anggota Koperasi Karyawan Spirit</span>
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="shrink-0 overflow-hidden rounded-spirit border border-hairline bg-[#f7faff] p-2">
              <img
                src="/images/mascot/mascot-wave.jpg"
                alt="Maskot SpiritGo menyapa anggota sambil membawa keranjang belanja koperasi"
                width={482}
                height={536}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="mx-auto h-36 w-auto rounded-[20px] object-contain sm:h-44"
              />
            </div>
            <div className="space-y-2.5">
              <TwoToneHeading
                accent="Pesan Lebih Cepat,"
                rest="Ambil di Koperasi Tanpa Antre"
                accentTone="green"
                as="h1"
                className="text-3xl sm:text-4xl lg:text-[42px]"
              />
              <p className="max-w-xl text-[15px] font-medium leading-[1.65] text-[#595959] sm:text-[16px]">
                Pilih kebutuhan sembako, kebersihan, dan minuman langsung dari HP sebelum ke loket.
                Dapatkan kode pengambilan <span className="font-bold text-graphite tabular-nums">SPG-0900001</span> dan
                konfirmasi otomatis ke WhatsApp Kasir.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-spirit bg-fog p-5">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-paper-white text-ember-orange">
                <UserCheck className="h-5 w-5" />
              </div>
              <h2 className="text-base font-bold text-graphite">Sistem Tertutup (NIK)</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Tanpa daftar publik — hanya karyawan terdaftar yang memiliki akses login.
              </p>
            </div>
            <div className="rounded-spirit bg-fog p-5">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-paper-white text-verdant-green">
                <Clock className="h-5 w-5" />
              </div>
              <h2 className="text-base font-bold text-graphite">Stok Terjaga Real-Time</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Stok hanya terpotong saat checkout dan otomatis kembali jika pesanan kadaluarsa.
              </p>
            </div>
          </div>
        </section>

        {/* Kanan: Kartu Login Tertutup */}
        <section className="lg:col-span-6 lg:pl-8">
          <div className="rounded-spirit border border-hairline bg-paper-white p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-[24px] font-bold text-graphite">Masuk Anggota &amp; Kasir</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Gunakan Nomor Induk Karyawan (NIK) dan PIN/Password yang diberikan Admin.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 rounded-spirit border border-[#ffc6ce] bg-[#ffecef] px-4 py-3 text-sm font-semibold text-alert-red"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="login-nik" className="mb-2 block text-sm font-semibold text-graphite">
                  NIK / Nomor Anggota
                </label>
                <input
                  id="login-nik"
                  type="text"
                  autoComplete="username"
                  required
                  value={nik}
                  onChange={(e) => setNik(e.target.value)}
                  placeholder="Contoh: 10293"
                  className="min-h-[48px] w-full rounded-spirit border border-transparent bg-fog px-5 py-3 text-base font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-graphite">
                  Password / PIN
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan PIN atau password"
                    className="min-h-[48px] w-full rounded-spirit border border-transparent bg-fog px-5 py-3 pr-12 text-base font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#595959] hover:bg-paper-white"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-spirit bg-graphite px-6 py-3.5 text-base font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>{submitting ? 'Memeriksa akses...' : 'Masuk ke SpiritGo'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Login helper saat Mode Simulasi Lokal aktif */}
            {backendMode === 'simulation' && (
              <div className="mt-6 rounded-spirit bg-fog p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#595959]">
                  Akses Cepat Simulasi Lokal (1-Klik)
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('10293', '123456')}
                    className="min-h-[44px] rounded-spirit border border-hairline bg-paper-white px-4 py-2.5 text-left transition-colors hover:border-ember-orange"
                  >
                    <div className="text-xs font-bold text-ember-orange">Anggota · NIK 10293</div>
                    <div className="text-sm font-semibold text-graphite">Budi Santoso</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('90001', 'admin123')}
                    className="min-h-[44px] rounded-spirit border border-hairline bg-paper-white px-4 py-2.5 text-left transition-colors hover:border-verdant-green"
                  >
                    <div className="text-xs font-bold text-verdant-green">Admin / Kasir · NIK 90001</div>
                    <div className="text-sm font-semibold text-graphite">Siti Rahma (POS)</div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
