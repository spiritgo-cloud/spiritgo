import React, { useState } from 'react';
import { ArrowRight, Clock, Lock, ShieldCheck, User, UserCheck } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { BrandMark, TwoToneHeading } from '../common/BrandMark';
import { PasswordInput } from '../common/PasswordInput';

export function LoginPage() {
  const { login, backendMode, settings, notify } = useSpiritGo();
  const [nik, setNik] = useState('');
  const [password, setPassword] = useState('');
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

      <main className="mx-auto flex min-h-[calc(100dvh-69px)] max-w-spirit items-center px-5 py-6 lg:py-8">
        <div className="grid w-full grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
          {/* Kartu Login (Tampil paling atas di Mobile agar langsung muat layar, kanan di Desktop) */}
          <section className="order-1 lg:order-2 lg:col-span-5">
            <div className="mx-auto w-full max-w-md rounded-2xl border border-hairline bg-paper-white p-6 sm:p-7">
              <div className="mb-5">
                <h2 className="text-xl font-semibold text-graphite sm:text-2xl">
                  Masuk Anggota &amp; Kasir
                </h2>
                <p className="mt-1 text-sm text-[#595959]">
                  Gunakan Nomor Anggota Koperasi dan PIN/Password yang diberikan Admin.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-[#ffc6ce] bg-paper-white px-4 py-3 text-sm font-medium text-alert-red"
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
                    Nomor Anggota Koperasi
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
                      aria-hidden="true"
                    />
                    <input
                      id="login-nik"
                      type="text"
                      autoComplete="username"
                      required
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      placeholder="Contoh: 10293"
                      className="min-h-[44px] w-full rounded-lg border border-hairline bg-fog py-2.5 pl-10 pr-4 text-sm font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-sm font-medium text-graphite"
                  >
                    Password / PIN
                  </label>
                  <PasswordInput
                    id="login-password"
                    toggleLabelPrefix="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={setPassword}
                    placeholder="Masukkan PIN atau password"
                    startIcon={<Lock className="h-4 w-4" aria-hidden="true" />}
                    className="min-h-[44px] w-full rounded-lg border border-hairline bg-fog py-2.5 pl-10 pr-12 text-sm font-medium text-graphite placeholder:text-[#737373] focus:border-ember-orange focus:bg-paper-white"
                  />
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
                <div className="mt-5 rounded-xl bg-fog p-3.5">
                  <p className="text-xs font-semibold text-[#595959]">
                    Akses cepat simulasi lokal (1-klik)
                  </p>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => void handleQuickDemo('10293', '123456')}
                      className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3 py-2 text-left transition-colors hover:border-ember-orange"
                    >
                      <div className="text-xs font-semibold text-ember-orange">
                        Anggota · No. Anggota 10293
                      </div>
                      <div className="text-sm font-medium text-graphite">Budi Santoso</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickDemo('90002', 'kasir123')}
                      className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3 py-2 text-left transition-colors hover:border-verdant-green"
                    >
                      <div className="text-xs font-semibold text-verdant-green">
                        Kasir · No. Anggota 90002
                      </div>
                      <div className="text-sm font-medium text-graphite">Andi Pratama (POS)</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickDemo('90001', 'admin123')}
                      className="min-h-[44px] rounded-lg border border-hairline bg-paper-white px-3 py-2 text-left transition-colors hover:border-graphite"
                    >
                      <div className="text-xs font-semibold text-graphite">
                        Admin · No. Anggota 90001
                      </div>
                      <div className="text-sm font-medium text-graphite">Siti Rahma (Admin)</div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Hero Two-Tone & Nilai Utama (Di bawah form pada Mobile, kiri pada Desktop) */}
          <section className="order-2 space-y-5 lg:order-1 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-lg bg-fog px-3.5 py-1.5 text-xs font-medium text-[#595959]">
              <ShieldCheck className="h-4 w-4 text-[#595959]" />
              <span>Akses Eksklusif Anggota Koperasi Karyawan Spirit</span>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="shrink-0 overflow-hidden rounded-2xl border border-hairline bg-fog p-2">
                <img
                  src="/images/mascot/mascot-wave.jpg"
                  alt="Maskot SpiritGo menyapa anggota sambil membawa keranjang belanja koperasi"
                  width={482}
                  height={536}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="mx-auto h-28 w-auto rounded-xl object-contain sm:h-36"
                />
              </div>
              <div className="space-y-2">
                <TwoToneHeading
                  accent="Pesan Lebih Cepat,"
                  rest="Ambil di Koperasi Tanpa Antre"
                  accentTone="green"
                  as="h1"
                  className="text-2xl sm:text-3xl lg:text-[34px]"
                />
                <p className="max-w-xl text-sm leading-[1.6] text-[#595959] sm:text-[15px]">
                  Pilih kebutuhan sembako, kebersihan, dan minuman langsung dari HP sebelum ke
                  loket. Dapatkan kode pengambilan{' '}
                  <span className="font-semibold text-graphite tabular-nums">SPG-0900001</span> dan
                  konfirmasi otomatis ke WhatsApp Kasir.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-fog p-4">
                <div className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-paper-white text-[#595959]">
                  <UserCheck className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-graphite">Akses Khusus Anggota</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#595959] sm:text-sm">
                  Tanpa daftar publik — hanya anggota koperasi terdaftar yang memiliki akses login.
                </p>
              </div>
              <div className="rounded-xl bg-fog p-4">
                <div className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-paper-white text-[#595959]">
                  <Clock className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-graphite">Stok Terjaga Real-Time</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#595959] sm:text-sm">
                  Stok hanya terpotong saat checkout dan otomatis kembali jika pesanan kadaluarsa.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
