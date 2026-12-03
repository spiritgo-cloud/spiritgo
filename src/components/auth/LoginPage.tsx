import React, { useState } from 'react';
import { ArrowRight, Clock, Eye, EyeOff, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { BrandMark, TwoToneHeading } from '../common/BrandMark';

export function LoginPage() {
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
        </div>
      </header>

      <main className="mx-auto grid max-w-spirit grid-cols-1 items-center gap-10 px-5 py-10 lg:grid-cols-12 lg:py-16">
        {/* Kiri: Hero Two-Tone & Nilai Utama */}
        <section className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-lg bg-fog px-3.5 py-1.5 text-xs font-medium text-[#595959]">
            <ShieldCheck className="h-4 w-4 text-[#595959]" />
            <span>Akses Eksklusif Anggota Koperasi Karyawan Spirit</span>
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="shrink-0 overflow-hidden rounded-2xl border border-hairline bg-fog p-2">
              <img
                src="/images/mascot/mascot-wave.jpg"
                alt="Maskot SpiritGo menyapa anggota sambil membawa keranjang belanja koperasi"
                width={482}
                height={536}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="mx-auto h-36 w-auto rounded-xl object-contain sm:h-44"
              />
            </div>
            <div className="space-y-2.5">
              <TwoToneHeading
                accent="Pesan Lebih Cepat,"
                rest="Ambil di Koperasi Tanpa Antre"
                accentTone="green"
                as="h1"
                className="text-3xl sm:text-4xl lg:text-[40px]"
              />
              <p className="max-w-xl text-[15px] leading-[1.65] text-[#595959] sm:text-[16px]">
                Pilih kebutuhan sembako, kebersihan, dan minuman langsung dari HP sebelum ke loket.
                Dapatkan kode pengambilan{' '}
                <span className="font-semibold text-graphite tabular-nums">SPG-0900001</span> dan
                konfirmasi otomatis ke WhatsApp Kasir.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-fog p-5">
              <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-paper-white text-[#595959]">
                <UserCheck className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-graphite">Sistem Tertutup (NIK)</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Tanpa daftar publik — hanya karyawan terdaftar yang memiliki akses login.
              </p>
            </div>
            <div className="rounded-xl bg-fog p-5">
              <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-paper-white text-[#595959]">
                <Clock className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-graphite">Stok Terjaga Real-Time</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Stok hanya terpotong saat checkout dan otomatis kembali jika pesanan kadaluarsa.
              </p>
            </div>
          </div>
        </section>

        {/* Kanan: Kartu Login Tertutup */}
        <section className="lg:col-span-6 lg:pl-8">
          <div className="rounded-2xl border border-hairline bg-paper-white p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-semibold text-graphite">Masuk Anggota &amp; Kasir</h2>
              <p className="mt-1 text-sm text-[#595959]">
                Gunakan Nomor Induk Karyawan (NIK) dan PIN/Password yang diberikan Admin.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-[#ffc6ce] bg-paper-white px-4 py-3 text-sm font-medium text-alert-red"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-nik"
                  className="mb-1.5 block text-sm font-medium text-graphite"
                >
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
                  className="min-h-[44px] w-full rounded-lg border border-hairline bg-fog px-4 py-2.5 text-sm font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-sm font-medium text-graphite"
                >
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
                    className="min-h-[44px] w-full rounded-lg border border-hairline bg-fog px-4 py-2.5 pr-11 text-sm font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#595959] hover:bg-paper-white"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>{submitting ? 'Memeriksa akses...' : 'Masuk ke SpiritGo'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Login helper saat Mode Simulasi Lokal aktif */}
            {backendMode === 'simulation' && (
              <div className="mt-6 rounded-xl bg-fog p-4">
                <p className="text-xs font-semibold text-[#595959]">
                  Akses cepat simulasi lokal (1-klik)
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('10293', '123456')}
                    className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-left transition-colors hover:border-ember-orange"
                  >
                    <div className="text-xs font-semibold text-ember-orange">
                      Anggota · NIK 10293
                    </div>
                    <div className="text-sm font-medium text-graphite">Budi Santoso</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('90002', 'kasir123')}
                    className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-left transition-colors hover:border-verdant-green"
                  >
                    <div className="text-xs font-semibold text-verdant-green">
                      Kasir · NIK 90002
                    </div>
                    <div className="text-sm font-medium text-graphite">Andi Pratama (POS)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('90001', 'admin123')}
                    className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-left transition-colors hover:border-graphite"
                  >
                    <div className="text-xs font-semibold text-graphite">Admin · NIK 90001</div>
                    <div className="text-sm font-medium text-graphite">Siti Rahma (Admin)</div>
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
