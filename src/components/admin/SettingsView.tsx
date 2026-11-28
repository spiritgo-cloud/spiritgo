import React, { useEffect, useState } from 'react';
import { Database, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { normalizeTime24, validateCheckoutWindow } from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function Time24Picker({
  idPrefix,
  label,
  value,
  onChange,
}: {
  idPrefix: string;
  label: string;
  value: string;
  onChange: (nextHhmm: string) => void;
}) {
  const normalized = normalizeTime24(value, '08:00');
  const [hh, mm] = normalized.split(':');

  return (
    <div>
      <span className="mb-1.5 block text-xs font-bold text-graphite">{label}</span>
      <div className="flex min-h-[46px] items-center gap-1.5 rounded-spirit bg-fog px-3">
        <select
          id={`${idPrefix}-hh`}
          aria-label={`${label} (Jam 24h)`}
          value={hh}
          onChange={(e) => onChange(`${e.target.value}:${mm}`)}
          className="flex-1 bg-transparent py-2 text-center text-sm font-bold text-graphite tabular-nums focus:outline-none"
        >
          {HOURS_24.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="text-sm font-extrabold text-graphite">:</span>
        <select
          id={`${idPrefix}-mm`}
          aria-label={`${label} (Menit)`}
          value={mm}
          onChange={(e) => onChange(`${hh}:${e.target.value}`)}
          className="flex-1 bg-transparent py-2 text-center text-sm font-bold text-graphite tabular-nums focus:outline-none"
        >
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <span className="rounded-spirit bg-paper-white px-2.5 py-1 text-[11px] font-bold text-[#595959]">
          WITA
        </span>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { settings, backendMode, saveSettings, clearCatalogAndOrders, resetDemo, notify } =
    useSpiritGo();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [storeName, setStoreName] = useState(settings.store_name);
  const [waNumber, setWaNumber] = useState(settings.admin_wa_number);
  const [expiryMinutes, setExpiryMinutes] = useState(settings.pickup_expiry_minutes);
  const [openingTime, setOpeningTime] = useState(normalizeTime24(settings.opening_time, '08:00'));
  const [closingTime, setClosingTime] = useState(normalizeTime24(settings.closing_time, '17:00'));
  const [isOpen, setIsOpen] = useState(settings.is_preorder_open);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStoreName(settings.store_name);
    setWaNumber(settings.admin_wa_number);
    setExpiryMinutes(settings.pickup_expiry_minutes);
    setOpeningTime(normalizeTime24(settings.opening_time, '08:00'));
    setClosingTime(normalizeTime24(settings.closing_time, '17:00'));
    setIsOpen(settings.is_preorder_open);
  }, [settings]);

  const previewWindow = validateCheckoutWindow({
    is_preorder_open: isOpen,
    opening_time: openingTime,
    closing_time: closingTime,
  });

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const [oh, om] = openingTime.split(':').map(Number);
    const [ch, cm] = closingTime.split(':').map(Number);
    if (ch * 60 + cm - (oh * 60 + om) < 60) {
      notify('error', 'Jam tutup operasional minimal 1 jam setelah jam buka.');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        store_name: storeName.trim(),
        admin_wa_number: waNumber.trim(),
        pickup_expiry_minutes: Math.max(15, Number(expiryMinutes)),
        opening_time: openingTime,
        closing_time: closingTime,
        is_preorder_open: isOpen,
      });
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearAllData() {
    setClearingAll(true);
    try {
      await clearCatalogAndOrders();
      setConfirmClearAll(false);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengosongkan data.');
    } finally {
      setClearingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <TwoToneHeading
        accent="Pengaturan"
        rest="Toko & Integrasi"
        accentTone="orange"
        as="h1"
        className="text-[28px]"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-spirit border border-hairline bg-paper-white p-6 lg:col-span-7"
        >
          <div>
            <label htmlFor="st-name" className="mb-1.5 block text-xs font-bold text-graphite">
              Nama Koperasi / Toko
            </label>
            <input
              id="st-name"
              type="text"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="min-h-[46px] w-full rounded-spirit bg-fog px-4 text-sm text-graphite"
            />
          </div>

          <div>
            <label htmlFor="st-wa" className="mb-1.5 block text-xs font-bold text-graphite">
              Nomor WhatsApp Admin Kasir (Tujuan Click-to-Chat Checkout)
            </label>
            <input
              id="st-wa"
              type="text"
              required
              value={waNumber}
              onChange={(e) => setWaNumber(e.target.value)}
              placeholder="6287771998277"
              className="min-h-[46px] w-full rounded-spirit bg-fog px-4 text-sm text-graphite tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="st-exp" className="mb-1.5 block text-xs font-bold text-graphite">
              Batas Waktu Pengambilan (Menit)
            </label>
            <input
              id="st-exp"
              type="number"
              min={15}
              max={480}
              required
              value={expiryMinutes}
              onChange={(e) => setExpiryMinutes(Number(e.target.value))}
              className="min-h-[46px] w-full rounded-spirit bg-fog px-4 text-sm text-graphite tabular-nums"
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Time24Picker
                idPrefix="st-open"
                label="Jam Buka Operasional (WITA, 24 Jam)"
                value={openingTime}
                onChange={setOpeningTime}
              />
              <Time24Picker
                idPrefix="st-close"
                label="Jam Tutup Operasional (WITA, 24 Jam)"
                value={closingTime}
                onChange={setClosingTime}
              />
            </div>
            <p className="rounded-[14px] bg-fog px-3.5 py-2 text-xs text-[#595959] tabular-nums">
              Aturan checkout aktif:{' '}
              <strong className="text-graphite">
                {previewWindow.earliestHhmm}–{previewWindow.latestHhmm} WITA
              </strong>{' '}
              (paling cepat 1 jam sebelum buka, paling lambat 30 menit sebelum tutup).
            </p>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-spirit bg-fog p-4">
            <div>
              <div className="text-sm font-bold text-graphite">Status Layanan Pre-Order</div>
              <div className="text-xs text-[#595959]">
                Jika dimatikan, anggota sementara tidak bisa menekan tombol Checkout.
              </div>
            </div>
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="h-5 w-5 accent-verdant-green"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-spirit bg-graphite px-6 py-3 text-sm font-bold text-paper-white hover:bg-charcoal"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </form>

        <section className="space-y-4 rounded-spirit bg-fog p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-ember-orange" />
            <h2 className="text-base font-bold text-graphite">Status Koneksi Backend</h2>
          </div>

          <div className="rounded-[20px] bg-paper-white p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#595959]">Mode Aktif</span>
              <span
                className={`rounded-spirit px-3 py-1 font-bold ${
                  backendMode === 'supabase'
                    ? 'bg-[#eaf9ef] text-verdant-green'
                    : 'bg-[#fff1eb] text-ember-orange'
                }`}
              >
                {backendMode === 'supabase' ? 'Supabase Live' : 'Mode Simulasi Lokal'}
              </span>
            </div>
            <p className="leading-relaxed text-[#595959]">
              {backendMode === 'supabase'
                ? 'Aplikasi sudah terhubung ke project Supabase via Project URL + anon key dengan RLS dan transaksi RPC aktif.'
                : 'Kredensial VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diisi di .env. Saat ini berjalan memakai simulator transaksi lokal (localStorage) agar seluruh alur Webapp & Mockup Android dapat diuji.'}
            </p>
          </div>

          <div className="rounded-[20px] bg-paper-white p-4 text-xs space-y-1.5">
            <p className="font-bold text-graphite">Siapkan Migrasi Supabase:</p>
            <p className="text-[#595959]">
              1. Jalankan <code className="font-mono">supabase/migrations/001_spiritgo_schema.sql</code> di SQL Editor.
            </p>
            <p className="text-[#595959]">
              2. Isi <code className="font-mono">VITE_SUPABASE_URL</code> &amp;{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> di <code className="font-mono">WEBAPP/.env</code>.
            </p>
          </div>

          {confirmClearAll ? (
            <div className="space-y-2 rounded-[20px] border border-[#f5c2c7] bg-[#ffecef] p-4 text-xs">
              <p className="font-bold text-alert-red">
                Hapus permanen seluruh pesanan, riwayat import POS, dan data barang? Akun anggota &amp;
                kategori tetap aman.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={() => void handleClearAllData()}
                  className="min-h-[40px] rounded-spirit bg-alert-red px-4 py-2 font-bold text-paper-white disabled:opacity-50"
                >
                  {clearingAll ? 'Mengosongkan...' : 'Ya, Kosongkan Semua'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="min-h-[40px] rounded-spirit bg-paper-white px-4 py-2 font-semibold text-graphite"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-spirit border border-hairline bg-paper-white px-4 py-2.5 text-xs font-bold text-alert-red hover:bg-[#ffecef]"
            >
              <Trash2 className="h-4 w-4" />
              <span>Kosongkan Semua Transaksi &amp; Data Barang</span>
            </button>
          )}

          {backendMode === 'simulation' && (
            <button
              type="button"
              onClick={() => void resetDemo(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-spirit border border-hairline bg-paper-white px-4 py-2.5 text-xs font-semibold text-[#595959] hover:text-graphite"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Muat Contoh Data Simulasi (Demo)</span>
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
