import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageSquare,
  QrCode,
  RefreshCw,
  RotateCcw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { WaSpeedPreset } from '../../types/spiritgo';
import {
  formatDateTimeShort,
  getWaBridgeConnectionMeta,
  getWaOutboxStatusMeta,
} from '../../utils/formatters';

export function WhatsAppBotPanel() {
  const {
    orders,
    settings,
    waOutbox,
    waBridgeStatus,
    saveSettings,
    retryWaOutbox,
    requestWaBridgeLogout,
    notify,
  } = useSpiritGo();

  const [autoCheckoutKasir, setAutoCheckoutKasir] = useState(
    settings.wa_auto_checkout_kasir ?? true,
  );
  const [autoReadyMember, setAutoReadyMember] = useState(settings.wa_auto_ready_member ?? true);
  const [autoCancelledMember, setAutoCancelledMember] = useState(
    settings.wa_auto_cancelled_member ?? false,
  );
  const [autoExpiredMember, setAutoExpiredMember] = useState(
    settings.wa_auto_expired_member ?? false,
  );
  const [inboundAutoReply, setInboundAutoReply] = useState(
    settings.wa_inbound_autoreply_enabled ?? true,
  );
  const [inboundCooldownHours, setInboundCooldownHours] = useState(
    settings.wa_inbound_cooldown_hours ?? 6,
  );
  const [speedPreset, setSpeedPreset] = useState<WaSpeedPreset>(
    settings.wa_speed_preset ?? 'NORMAL',
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [requestingLogout, setRequestingLogout] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setAutoCheckoutKasir(settings.wa_auto_checkout_kasir ?? true);
    setAutoReadyMember(settings.wa_auto_ready_member ?? true);
    setAutoCancelledMember(settings.wa_auto_cancelled_member ?? false);
    setAutoExpiredMember(settings.wa_auto_expired_member ?? false);
    setInboundAutoReply(settings.wa_inbound_autoreply_enabled ?? true);
    setInboundCooldownHours(settings.wa_inbound_cooldown_hours ?? 6);
    setSpeedPreset(settings.wa_speed_preset ?? 'NORMAL');
  }, [
    settings.wa_auto_cancelled_member,
    settings.wa_auto_checkout_kasir,
    settings.wa_auto_expired_member,
    settings.wa_auto_ready_member,
    settings.wa_inbound_autoreply_enabled,
    settings.wa_inbound_cooldown_hours,
    settings.wa_speed_preset,
  ]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const qrString = waBridgeStatus?.qr_string?.trim() ?? '';
  useEffect(() => {
    if (!qrString) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(qrString, {
      width: 240,
      margin: 2,
      color: { dark: '#2f2f2f', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrString]);

  const connMeta = getWaBridgeConnectionMeta(waBridgeStatus, nowMs);
  const bridgeOnline = connMeta.online;
  const isWaitingQr = connMeta.waitingQr;

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const outboxStats = useMemo(() => {
    let pending = 0;
    let sent = 0;
    let failed = 0;
    for (const item of waOutbox) {
      if (item.status === 'PENDING' || item.status === 'PROCESSING') pending += 1;
      else if (item.status === 'SENT') sent += 1;
      else if (item.status === 'FAILED') failed += 1;
    }
    return { pending, sent, failed };
  }, [waOutbox]);

  const recentLogs = useMemo(() => waOutbox.slice(0, 20), [waOutbox]);

  async function handleSaveWaConfig() {
    setSavingConfig(true);
    try {
      await saveSettings({
        wa_auto_checkout_kasir: autoCheckoutKasir,
        wa_auto_ready_member: autoReadyMember,
        wa_auto_cancelled_member: autoCancelledMember,
        wa_auto_expired_member: autoExpiredMember,
        wa_inbound_autoreply_enabled: inboundAutoReply,
        wa_inbound_cooldown_hours: inboundCooldownHours,
        wa_speed_preset: speedPreset,
      });
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal menyimpan pengaturan WhatsApp.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleRequestLogout() {
    setRequestingLogout(true);
    try {
      await requestWaBridgeLogout();
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengirim perintah reset sesi.');
    } finally {
      setRequestingLogout(false);
    }
  }

  async function handleRetry(outboxId: string) {
    setRetryingId(outboxId);
    try {
      await retryWaOutbox(outboxId);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengirim ulang pesan WA.');
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Kiri: Koneksi PC Kasir, QR Code & Pengaturan Pengiriman */}
      <div className="space-y-4 lg:col-span-5">
        <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {bridgeOnline ? (
                <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-verdant-green" />
              ) : (
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#737373]" />
              )}
              <div>
                <h2 className="text-base font-semibold text-graphite">
                  Koneksi Baileys Bridge (PC Kasir)
                </h2>
                <p className="mt-0.5 text-xs text-[#595959]">
                  1 nomor WA sistem di PC Kasir mengirim notifikasi otomatis tanpa klik wa.me.
                </p>
              </div>
            </div>

            <span
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${connMeta.pillClass}`}
            >
              {connMeta.label}
            </span>
          </div>

          <div className="space-y-1.5 rounded-xl bg-fog px-4 py-3 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-[#595959]">Nomor Tertaut</span>
              <span className="font-semibold text-graphite">
                {waBridgeStatus?.connected_phone || 'Belum tertaut'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#595959]">Heartbeat Terakhir</span>
              <span className="font-semibold text-graphite">
                {waBridgeStatus?.last_heartbeat_at
                  ? formatDateTimeShort(waBridgeStatus.last_heartbeat_at)
                  : 'Belum ada sinyal'}
              </span>
            </div>
          </div>

          {isWaitingQr && qrDataUrl ? (
            <div className="space-y-2 rounded-xl border border-hairline bg-fog p-4 text-center">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-graphite">
                <QrCode className="h-4 w-4 text-ember-orange" />
                <span>Scan QR lewat WhatsApp → Perangkat Tertaut</span>
              </div>
              <div className="mx-auto inline-block rounded-xl border border-hairline bg-paper-white p-3">
                <img
                  src={qrDataUrl}
                  alt="QR Code Tautan WhatsApp Baileys Bridge"
                  width={220}
                  height={220}
                  className="h-[220px] w-[220px] object-contain"
                />
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-hairline bg-paper-white px-3.5 py-2.5 text-xs text-[#595959]">
              {bridgeOnline
                ? 'Bridge aktif dan siap memproses antrean sesuai jadwal WITA.'
                : 'Pastikan service Node.js WA_BRIDGE menyala di PC Kasir. Klik Minta QR / Putus Sesi bila perlu menautkan ulang.'}
            </p>
          )}

          <button
            type="button"
            disabled={requestingLogout || waBridgeStatus?.command === 'LOGOUT'}
            onClick={() => void handleRequestLogout()}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-fog px-4 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${requestingLogout ? 'animate-spin' : ''}`} />
            <span>
              {waBridgeStatus?.command === 'LOGOUT'
                ? 'Menunggu Respons PC Kasir...'
                : 'Minta QR / Putus Sesi'}
            </span>
          </button>
        </section>

        <section className="space-y-4 rounded-2xl border border-hairline bg-paper-white p-5">
          <div className="flex items-start gap-2.5">
            <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
            <div>
              <h2 className="text-base font-semibold text-graphite">
                Aturan Notifikasi &amp; Anti-Ban
              </h2>
              <p className="mt-0.5 text-xs text-[#595959]">
                Atur trigger pesan otomatis dan jeda pengiriman alami (*Humanizer*).
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <label
              htmlFor="wa-auto-checkout"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-fog px-4 py-3"
            >
              <div>
                <div className="text-xs font-semibold text-graphite">
                  Notif Checkout ke WA Kasir
                </div>
                <div className="text-[11px] text-[#595959]">
                  Kirim rincian order baru ke nomor WA admin/kasir.
                </div>
              </div>
              <input
                id="wa-auto-checkout"
                type="checkbox"
                checked={autoCheckoutKasir}
                onChange={(e) => setAutoCheckoutKasir(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-verdant-green"
              />
            </label>

            <label
              htmlFor="wa-auto-ready"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-fog px-4 py-3"
            >
              <div>
                <div className="text-xs font-semibold text-graphite">
                  Notif Siap Diambil ke Anggota
                </div>
                <div className="text-[11px] text-[#595959]">
                  Kirim pesan otomatis saat kasir klik Tandai Siap Diambil.
                </div>
              </div>
              <input
                id="wa-auto-ready"
                type="checkbox"
                checked={autoReadyMember}
                onChange={(e) => setAutoReadyMember(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-verdant-green"
              />
            </label>

            <label
              htmlFor="wa-auto-cancelled"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-fog px-4 py-3"
            >
              <div>
                <div className="text-xs font-semibold text-graphite">
                  Notif Dibatalkan Kasir ke Anggota
                </div>
                <div className="text-[11px] text-[#595959]">
                  Opsional (default OFF agar lebih aman dari limit spam WA).
                </div>
              </div>
              <input
                id="wa-auto-cancelled"
                type="checkbox"
                checked={autoCancelledMember}
                onChange={(e) => setAutoCancelledMember(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-verdant-green"
              />
            </label>

            <label
              htmlFor="wa-auto-expired"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-fog px-4 py-3"
            >
              <div>
                <div className="text-xs font-semibold text-graphite">
                  Notif Kadaluarsa Otomatis ke Anggota
                </div>
                <div className="text-[11px] text-[#595959]">
                  Opsional (default OFF); kirim info jika batas ambil terlewati.
                </div>
              </div>
              <input
                id="wa-auto-expired"
                type="checkbox"
                checked={autoExpiredMember}
                onChange={(e) => setAutoExpiredMember(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-verdant-green"
              />
            </label>

            <label
              htmlFor="wa-inbound-autoreply"
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-fog px-4 py-3"
            >
              <div>
                <div className="text-xs font-semibold text-graphite">
                  Auto-Reply Pesan Masuk (Bot)
                </div>
                <div className="text-[11px] text-[#595959]">
                  Arahkan otomatis chat yang masuk ke nomor WA Admin Kasir.
                </div>
              </div>
              <input
                id="wa-inbound-autoreply"
                type="checkbox"
                checked={inboundAutoReply}
                onChange={(e) => setInboundAutoReply(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-verdant-green"
              />
            </label>

            <div>
              <label
                htmlFor="wa-inbound-cooldown"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Cooldown Auto-Reply per Pengirim
              </label>
              <select
                id="wa-inbound-cooldown"
                disabled={!inboundAutoReply}
                value={inboundCooldownHours}
                onChange={(e) => setInboundCooldownHours(Number(e.target.value))}
                className="min-h-[42px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none disabled:opacity-50"
              >
                <option value={1}>Setiap 1 jam</option>
                <option value={3}>Setiap 3 jam</option>
                <option value={6}>Setiap 6 jam (bawaan)</option>
                <option value={12}>Setiap 12 jam</option>
                <option value={24}>Setiap 24 jam</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="wa-speed-preset"
                className="mb-1.5 block text-xs font-semibold text-graphite"
              >
                Preset Kecepatan Pengiriman (Jeda Acak)
              </label>
              <select
                id="wa-speed-preset"
                value={speedPreset}
                onChange={(e) => setSpeedPreset(e.target.value as WaSpeedPreset)}
                className="min-h-[42px] w-full rounded-lg bg-fog px-4 text-sm font-semibold text-graphite focus:border focus:border-ember-orange focus:outline-none"
              >
                <option value="NORMAL">Normal (jeda acak 6–12 detik + batch break)</option>
                <option value="SANTAI">Santai (jeda acak 10–18 detik + ekstra aman)</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={savingConfig}
            onClick={() => void handleSaveWaConfig()}
            className="min-h-[42px] w-full rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
          >
            {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan WhatsApp'}
          </button>
        </section>
      </div>

      {/* Kanan: Ringkasan Antrean & Log 20 Kiriman Terakhir */}
      <div className="space-y-4 lg:col-span-7">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-hairline bg-paper-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
              <Clock className="h-3.5 w-3.5 text-ember-orange" />
              <span>Antre</span>
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-graphite tabular-nums">
              {outboxStats.pending}
            </div>
          </div>
          <div className="rounded-xl border border-hairline bg-paper-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
              <CheckCircle2 className="h-3.5 w-3.5 text-verdant-green" />
              <span>Terkirim</span>
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-verdant-green tabular-nums">
              {outboxStats.sent}
            </div>
          </div>
          <div className="rounded-xl border border-hairline bg-paper-white p-4">
            <div className="text-xs font-semibold text-[#595959]">Gagal</div>
            <div className="mt-1.5 text-2xl font-semibold text-alert-red tabular-nums">
              {outboxStats.failed}
            </div>
          </div>
        </div>

        <section
          aria-label="Log Antrean WhatsApp Terakhir"
          className="space-y-3 rounded-2xl border border-hairline bg-paper-white p-5"
        >
          <div>
            <h2 className="text-base font-semibold text-graphite">
              Log Antrean WhatsApp (20 Terakhir)
            </h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              Pesan gagal atau nomor kosong bisa diperbaiki di Data Anggota lalu dikirim ulang dari
              sini.
            </p>
          </div>

          {recentLogs.length === 0 ? (
            <div className="rounded-xl bg-fog px-4 py-8 text-center text-xs text-[#595959]">
              Belum ada antrean pengiriman WhatsApp.
            </div>
          ) : (
            <div className="space-y-2">
              {recentLogs.map((item) => {
                const statusMeta = getWaOutboxStatusMeta(item);
                const linkedOrder = orderById.get(item.order_id);
                const orderCode = linkedOrder?.order_code ?? item.payload.order_code ?? 'Order';
                const orderIsFinal =
                  linkedOrder !== undefined &&
                  ['SELESAI', 'DIBATALKAN', 'KADALUARSA'].includes(linkedOrder.status);
                const canRetryRow =
                  statusMeta.canRetry &&
                  (!orderIsFinal ||
                    item.event_type === 'CANCELLED_NOTIFY_MEMBER' ||
                    item.event_type === 'EXPIRED_NOTIFY_MEMBER');
                const eventLabel =
                  item.event_type === 'CHECKOUT_NOTIFY_ADMIN'
                    ? 'Checkout → WA Kasir'
                    : item.event_type === 'CANCELLED_NOTIFY_MEMBER'
                      ? 'Dibatalkan → WA Anggota'
                      : item.event_type === 'EXPIRED_NOTIFY_MEMBER'
                        ? 'Kadaluarsa → WA Anggota'
                        : 'Siap Diambil → WA Anggota';

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-hairline bg-fog px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-graphite tabular-nums">
                          {orderCode}
                        </span>
                        <span className="text-[11px] font-medium text-[#595959]">{eventLabel}</span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${statusMeta.pillClass}`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: statusMeta.dotColor }}
                          />
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-[#595959] tabular-nums">
                        Tujuan: {item.target_phone || '(belum ada nomor)'} · Dibuat{' '}
                        {formatDateTimeShort(item.created_at)}
                      </p>
                      {item.last_error && (
                        <p className="text-[11px] font-medium text-alert-red">{item.last_error}</p>
                      )}
                    </div>

                    {canRetryRow && (
                      <button
                        type="button"
                        disabled={retryingId === item.id}
                        onClick={() => void handleRetry(item.id)}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#f3b6bf] bg-paper-white px-3 py-1.5 text-xs font-semibold text-[#d90429] transition-colors hover:bg-[#ffecef] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{retryingId === item.id ? 'Mengantre...' : 'Kirim Ulang'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
