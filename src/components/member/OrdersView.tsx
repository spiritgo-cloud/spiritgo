import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, RotateCcw, XCircle } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import {
  formatCountdown,
  formatDateTimeShort,
  formatRupiah,
  getOrderStatusMeta,
} from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';
import { OrderItemsSummary } from '../common/OrderItemsSummary';

export function OrdersView({ onRepeatDone }: { onRepeatDone: () => void }) {
  const { user, orders, settings, changeOrderStatus, repeatOrderToCart, notify } = useSpiritGo();
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
        <TwoToneHeading
          accent="Pesanan"
          rest="Saya"
          accentTone="orange"
          as="h1"
          className="text-[26px]"
        />

        <div className="inline-flex rounded-xl bg-fog p-1">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`min-h-[42px] rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
              tab === 'active'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Aktif ({activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`min-h-[42px] rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
              tab === 'history'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Riwayat ({historyOrders.length})
          </button>
        </div>
      </div>

      {tab === 'active' && activeOrders.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl bg-fog px-4 py-3 text-xs font-medium text-[#595959]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-verdant-green" />
          <span>
            Pesanan aktif diteruskan otomatis ke kasir dan notifikasi Siap Diambil dikirim langsung
            ke WhatsApp Anda.
          </span>
        </div>
      )}

      {list.length === 0 ? (
        <div className="rounded-2xl bg-fog px-6 py-12 text-center">
          <p className="text-base font-semibold text-graphite">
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
            const countdown = formatCountdown(
              order.expires_at,
              nowMs,
              settings.pickup_expiry_minutes,
            );

            return (
              <article
                key={order.id}
                className="space-y-4 rounded-xl border border-hairline bg-paper-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xl font-semibold text-graphite tabular-nums">
                        {order.order_code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold ${meta.pillClass}`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#737373] tabular-nums">
                      Dibuat {formatDateTimeShort(order.created_at)}
                    </p>
                  </div>

                  {meta.isActive && (
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold tabular-nums ${
                        countdown.urgent ? 'bg-[#ffecef] text-alert-red' : 'bg-fog text-graphite'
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
                    <div className="text-lg font-semibold text-ember-orange tabular-nums">
                      {formatRupiah(order.total_harga)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {meta.isActive ? (
                      <>
                        {order.status === 'PENDING' &&
                          (confirmCancelId === order.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => void handleCancel(order.id)}
                                className="min-h-[44px] rounded-lg bg-alert-red px-4 py-2 text-xs font-semibold text-paper-white transition-colors"
                              >
                                Ya, Batalkan
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="min-h-[44px] rounded-lg bg-fog px-3 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec]"
                              >
                                Tidak
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(order.id)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-fog px-4 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef]"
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
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-graphite px-5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-charcoal"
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
