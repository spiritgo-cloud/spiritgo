import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  MessageCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import {
  buildWhatsAppMultiOrderMessage,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  canSendOrderWhatsApp,
  formatCountdown,
  formatDateTimeShort,
  formatRupiah,
  getOrderStatusMeta,
  getOrderWaLockLabel,
  getUnsentWhatsAppOrders,
} from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';
import { OrderItemsSummary } from '../common/OrderItemsSummary';

export function OrdersView({ onRepeatDone }: { onRepeatDone: () => void }) {
  const { user, orders, settings, changeOrderStatus, markOrdersWaSent, repeatOrderToCart, notify } =
    useSpiritGo();
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCombinedPreview, setShowCombinedPreview] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const myOrders = useMemo(
    () => (user ? orders.filter((o) => o.user_id === user.id) : []),
    [orders, user],
  );

  const activeOrders = useMemo(
    () => myOrders.filter((o) => o.status === 'PENDING' || o.status === 'SIAP_DIAMBIL'),
    [myOrders],
  );

  const historyOrders = useMemo(
    () => myOrders.filter((o) => o.status !== 'PENDING' && o.status !== 'SIAP_DIAMBIL'),
    [myOrders],
  );

  const list = tab === 'active' ? activeOrders : historyOrders;

  const unsentActiveOrders = useMemo(
    () => getUnsentWhatsAppOrders(activeOrders),
    [activeOrders],
  );

  const combinedWaMessage = useMemo(() => {
    if (!user || unsentActiveOrders.length <= 1) return '';
    return buildWhatsAppMultiOrderMessage(unsentActiveOrders, user, settings);
  }, [settings, unsentActiveOrders, user]);

  const combinedWaUrl = useMemo(() => {
    if (!combinedWaMessage) return '#';
    return buildWhatsAppUrl(settings.admin_wa_number, combinedWaMessage);
  }, [combinedWaMessage, settings.admin_wa_number]);

  async function handleMarkWaSent(orderIds: string[]) {
    try {
      await markOrdersWaSent(orderIds);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mencatat status kirim WhatsApp.');
    }
  }

  async function handleCopyCombinedAndMark() {
    if (!combinedWaMessage || unsentActiveOrders.length === 0) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(combinedWaMessage);
      }
      await handleMarkWaSent(unsentActiveOrders.map((o) => o.id));
      notify(
        'success',
        `Teks ${unsentActiveOrders.length} pesanan disalin dan dikunci agar tidak dikirim ulang.`,
      );
    } catch {
      notify('error', 'Gagal menyalin teks ke clipboard. Gunakan tombol Kirim ke WA Kasir.');
    }
  }

  async function handleCancel(orderId: string) {
    setBusyId(orderId);
    try {
      await changeOrderStatus(orderId, 'DIBATALKAN');
      setConfirmCancelId(null);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal membatalkan pesanan.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <TwoToneHeading accent="Pesanan" rest="Saya" accentTone="orange" as="h1" className="text-[26px]" />

        <div className="inline-flex rounded-spirit bg-fog p-1">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`min-h-[42px] rounded-spirit px-5 py-2 text-sm font-semibold transition-colors ${
              tab === 'active' ? 'bg-graphite text-paper-white' : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Aktif ({activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`min-h-[42px] rounded-spirit px-5 py-2 text-sm font-semibold transition-colors ${
              tab === 'history' ? 'bg-graphite text-paper-white' : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Riwayat ({historyOrders.length})
          </button>
        </div>
      </div>

      {tab === 'active' && unsentActiveOrders.length > 1 && user && (
        <section
          aria-label="Kirim gabungan pesanan baru ke WhatsApp Kasir"
          className="space-y-3 rounded-spirit border border-[#b7ebc9] bg-[#eaf9ef] p-5"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-verdant-green">
                {unsentActiveOrders.length} Pesanan Belum Dikirim ke WA Kasir
              </p>
              <p className="text-xs font-medium text-[#2f5e40]">
                Digabung otomatis menjadi 1 pesan rapi agar teks tidak bertumpuk di WhatsApp. Pesanan yang
                sudah dikirim tidak akan dikirim ulang agar kasir tidak bingung.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {unsentActiveOrders.map((o) => (
                  <span
                    key={o.id}
                    className="rounded-spirit bg-paper-white px-2.5 py-0.5 text-[11px] font-bold text-graphite tabular-nums"
                  >
                    {o.order_code}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <a
                href={combinedWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void handleMarkWaSent(unsentActiveOrders.map((o) => o.id))}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-spirit bg-verdant-green px-5 py-2.5 text-sm font-bold text-paper-white hover:opacity-95"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Kirim {unsentActiveOrders.length} Pesanan ke WA Kasir</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cbeed7] pt-3">
            <button
              type="button"
              onClick={() => setShowCombinedPreview((v) => !v)}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-[#2f5e40] hover:text-graphite"
            >
              <span>Pratinjau Teks Gabungan</span>
              {showCombinedPreview ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCombinedAndMark()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-spirit bg-paper-white px-3.5 py-1.5 text-xs font-bold text-graphite hover:bg-fog"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Teks &amp; Kunci Terkirim</span>
            </button>
          </div>

          {showCombinedPreview && (
            <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-[20px] border border-[#cbeed7] bg-paper-white p-4 font-sans text-xs leading-relaxed text-graphite">
              {combinedWaMessage}
            </pre>
          )}
        </section>
      )}

      {tab === 'active' && activeOrders.length > 0 && unsentActiveOrders.length === 0 && (
        <div className="flex items-center gap-2.5 rounded-spirit bg-fog px-4 py-3 text-xs font-semibold text-[#595959]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-verdant-green" />
          <span>
            Semua pesanan aktif sudah dilaporkan ke kasir atau sedang diproses — dikunci otomatis agar tidak
            terjadi pengiriman WA ganda.
          </span>
        </div>
      )}

      {list.length === 0 ? (
        <div className="rounded-spirit bg-fog px-6 py-12 text-center">
          <p className="text-base font-bold text-graphite">
            {tab === 'active' ? 'Belum ada pesanan aktif' : 'Belum ada riwayat pesanan'}
          </p>
          <p className="mt-1 text-sm text-[#595959]">
            {tab === 'active'
              ? 'Pesanan yang baru Anda checkout akan muncul di sini lengkap dengan kode pengambilan.'
              : 'Pesanan yang selesai, dibatalkan, atau kadaluarsa akan tersimpan untuk repeat order.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((order) => {
            const meta = getOrderStatusMeta(order.status);
            const countdown = formatCountdown(order.expires_at, nowMs);
            const waEligible = canSendOrderWhatsApp(order);
            const singleUnsentMode = unsentActiveOrders.length === 1 && waEligible;
            const waUrl =
              user && singleUnsentMode
                ? buildWhatsAppUrl(
                    settings.admin_wa_number,
                    buildWhatsAppOrderMessage(order, user, settings),
                  )
                : '#';

            return (
              <article
                key={order.id}
                className="rounded-spirit border border-hairline bg-paper-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xl font-extrabold text-graphite tabular-nums">
                        {order.order_code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-spirit px-3 py-1 text-xs font-bold ${meta.pillClass}`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#737373]">
                      Dibuat {formatDateTimeShort(order.created_at)}
                    </p>
                  </div>

                  {meta.isActive && (
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-spirit px-3.5 py-1.5 text-xs font-bold tabular-nums ${
                        countdown.urgent
                          ? 'bg-[#ffecef] text-alert-red'
                          : 'bg-fog text-graphite'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Batas ambil: {countdown.text}</span>
                    </div>
                  )}
                </div>

                {/* Rincian Item */}
                <OrderItemsSummary items={order.items} notes={order.notes} />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                  <div>
                    <span className="text-xs font-medium text-[#737373]">Total Estimasi</span>
                    <div className="text-lg font-extrabold text-ember-orange tabular-nums">
                      {formatRupiah(order.total_harga)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {meta.isActive ? (
                      <>
                        {singleUnsentMode ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => void handleMarkWaSent([order.id])}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-[#eaf9ef] px-4 py-2 text-xs font-bold text-verdant-green hover:bg-[#daf4e3]"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>Chat WA Kasir</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : waEligible ? (
                          <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-[#fff6e5] px-4 py-2 text-xs font-bold text-amber">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Masuk antrean WA gabungan</span>
                          </span>
                        ) : (
                          <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-fog px-4 py-2 text-xs font-semibold text-[#595959] tabular-nums">
                            <Lock className="h-3.5 w-3.5 shrink-0 text-verdant-green" />
                            <span>{getOrderWaLockLabel(order)}</span>
                          </span>
                        )}

                        {order.status === 'PENDING' &&
                          (confirmCancelId === order.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => void handleCancel(order.id)}
                                className="min-h-[44px] rounded-spirit bg-alert-red px-4 py-2 text-xs font-bold text-paper-white"
                              >
                                Ya, Batalkan
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="min-h-[44px] rounded-spirit bg-fog px-3 py-2 text-xs font-semibold text-graphite"
                              >
                                Tidak
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(order.id)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-fog px-4 py-2 text-xs font-bold text-alert-red hover:bg-[#ffecef]"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>Batalkan</span>
                            </button>
                          ))}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          repeatOrderToCart(order);
                          onRepeatDone();
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-spirit bg-graphite px-5 py-2 text-xs font-bold text-paper-white hover:bg-charcoal"
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span>Pesan Ulang</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
