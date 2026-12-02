import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { OrderStatus } from '../../types/spiritgo';
import {
  buildMemberReadyWhatsAppMessage,
  buildWhatsAppUrl,
  formatCountdown,
  formatDateTimeShort,
  formatRupiah,
  getOrderStatusMeta,
  groupOrderItemsByCategory,
  sortAdminOrdersFifo,
} from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';

type FilterTab = 'ALL' | 'PENDING' | 'SIAP_DIAMBIL' | 'SELESAI' | 'CLOSED';

export function LiveOrdersView({ highlightedOrderCode }: { highlightedOrderCode?: string | null }) {
  const {
    orders,
    products,
    loadingData,
    soundEnabled,
    setSoundEnabled,
    refreshData,
    changeOrderStatus,
    notify,
  } = useSpiritGo();

  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stats = useMemo(() => {
    const pending = orders.filter((o) => o.status === 'PENDING').length;
    const ready = orders.filter((o) => o.status === 'SIAP_DIAMBIL').length;
    const done = orders.filter((o) => o.status === 'SELESAI').length;
    const lowStock = products.filter((p) => p.is_active && p.stok_tersedia <= 5).length;
    return { pending, ready, done, lowStock };
  }, [orders, products]);

  const filteredOrders = useMemo(() => {
    const matching = orders.filter((o) => {
      if (filter === 'ALL') return true;
      if (filter === 'CLOSED') return o.status === 'DIBATALKAN' || o.status === 'KADALUARSA';
      return o.status === filter;
    });
    return sortAdminOrdersFifo(matching);
  }, [filter, orders]);

  async function handleAction(orderId: string, nextStatus: OrderStatus) {
    setBusyId(orderId);
    try {
      await changeOrderStatus(orderId, nextStatus);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal memperbarui status pesanan.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <TwoToneHeading
            accent="Antrean"
            rest="Pesanan Live"
            accentTone="orange"
            as="h1"
            className="text-[28px]"
          />
          <p className="mt-1 text-sm text-[#595959]">
            Barang dikelompokkan per kategori agar kasir lebih cepat menyiapkan pesanan di rak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-spirit px-4 py-2 text-xs font-bold ${
              soundEnabled ? 'bg-[#eaf9ef] text-verdant-green' : 'bg-fog text-[#595959]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span>{soundEnabled ? 'Suara Aktif' : 'Suara Bisu'}</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={loadingData}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-spirit bg-fog px-4 py-2 text-xs font-bold text-graphite hover:bg-[#ececec]"
          >
            <RefreshCw className={`h-4 w-4 ${loadingData ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards (Flat Fog cards + tabular-nums) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-spirit bg-fog p-5">
          <p className="text-xs font-bold text-[#595959]">Menunggu Disiapkan</p>
          <p className="mt-2 text-3xl font-extrabold text-ember-orange tabular-nums">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-spirit bg-fog p-5">
          <p className="text-xs font-bold text-[#595959]">Siap Diambil</p>
          <p className="mt-2 text-3xl font-extrabold text-verdant-green tabular-nums">
            {stats.ready}
          </p>
        </div>
        <div className="rounded-spirit bg-fog p-5">
          <p className="text-xs font-bold text-[#595959]">Selesai (Input POS)</p>
          <p className="mt-2 text-3xl font-extrabold text-graphite tabular-nums">{stats.done}</p>
        </div>
        <div className="rounded-spirit bg-fog p-5">
          <p className="text-xs font-bold text-[#595959]">Stok Menipis / Habis</p>
          <p className="mt-2 text-3xl font-extrabold text-amber tabular-nums">{stats.lowStock}</p>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {(
          [
            ['ALL', 'Semua'],
            ['PENDING', 'Menunggu Disiapkan'],
            ['SIAP_DIAMBIL', 'Siap Diambil'],
            ['SELESAI', 'Selesai'],
            ['CLOSED', 'Batal / Kadaluarsa'],
          ] as Array<[FilterTab, string]>
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setFilter(tabId)}
            className={`min-h-[42px] whitespace-nowrap rounded-spirit px-4 py-2 text-xs font-bold transition-colors ${
              filter === tabId
                ? 'bg-graphite text-paper-white'
                : 'bg-fog text-graphite hover:bg-[#ececec]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Orders Grid / List */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-spirit bg-fog px-6 py-12 text-center">
          <p className="text-base font-bold text-graphite">Tidak ada pesanan pada filter ini</p>
          <p className="mt-1 text-sm text-[#595959]">
            Pesanan masuk dari anggota akan langsung tampil di sini secara real-time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredOrders.map((order) => {
            const meta = getOrderStatusMeta(order.status);
            const countdown = formatCountdown(order.expires_at, nowMs);
            const grouped = groupOrderItemsByCategory(order.items);
            const isHighlighted =
              highlightedOrderCode &&
              order.order_code.toLowerCase() === highlightedOrderCode.toLowerCase();

            return (
              <article
                key={order.id}
                className={`flex flex-col justify-between rounded-spirit border bg-paper-white p-5 space-y-4 ${
                  isHighlighted ? 'border-2 border-ember-orange' : 'border-hairline'
                }`}
              >
                <div className="space-y-4">
                  {/* Top Info */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-2xl font-extrabold text-graphite tabular-nums">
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
                      <p className="mt-1 text-sm font-bold text-graphite">
                        {order.member_name ?? 'Anggota'} ·{' '}
                        <span className="font-semibold text-[#595959] tabular-nums">
                          NIK {order.member_nik ?? '-'}
                        </span>
                      </p>
                      <p className="text-xs text-[#737373]">
                        Masuk: {formatDateTimeShort(order.created_at)}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      {meta.isActive && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-spirit px-3 py-1 text-xs font-bold tabular-nums ${
                            countdown.urgent
                              ? 'bg-[#ffecef] text-alert-red'
                              : 'bg-fog text-graphite'
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {countdown.text}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Items Grouped By Category */}
                  <div className="space-y-2.5 rounded-[20px] bg-fog p-4">
                    {grouped.map((grp) => (
                      <div key={grp.category} className="space-y-1">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-ember-orange">
                          {grp.category}
                        </div>
                        <ul className="space-y-1">
                          {grp.items.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-sm"
                            >
                              <span className="font-semibold text-graphite">
                                <span className="mr-1.5 inline-block rounded-md bg-paper-white px-1.5 py-0.5 text-xs font-extrabold text-graphite tabular-nums">
                                  {item.qty}×
                                </span>
                                {item.nama_barang_snapshot}
                              </span>
                              <span className="shrink-0 text-xs font-bold text-[#595959] tabular-nums">
                                {formatRupiah(item.harga_saat_pesan * item.qty)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  {order.notes && (
                    <p className="rounded-[16px] bg-[#fff6e5] px-3.5 py-2 text-xs font-semibold text-amber">
                      Catatan Anggota: {order.notes}
                    </p>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                  <div>
                    <span className="text-xs font-medium text-[#737373]">Total Estimasi</span>
                    <div className="text-lg font-extrabold text-graphite tabular-nums">
                      {formatRupiah(order.total_harga)}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {order.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleAction(order.id, 'SIAP_DIAMBIL')}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-ember-orange px-4 py-2 text-xs font-bold text-paper-white hover:bg-signal-red-orange disabled:opacity-50"
                        >
                          <PackageCheck className="h-4 w-4" />
                          <span>Tandai Siap Diambil</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleAction(order.id, 'SELESAI')}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite hover:bg-fog disabled:opacity-50"
                        >
                          <Check className="h-4 w-4 text-verdant-green" />
                          <span>Langsung Selesai</span>
                        </button>
                      </>
                    )}

                    {order.status === 'SIAP_DIAMBIL' && (
                      <>
                        {order.member_wa?.trim() ? (
                          <a
                            href={buildWhatsAppUrl(
                              order.member_wa,
                              buildMemberReadyWhatsAppMessage(order),
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit border border-[#b7ebc8] bg-[#eaf9ef] px-4 py-2 text-xs font-bold text-verdant-green hover:bg-[#daf4e3]"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>WA Anggota</span>
                          </a>
                        ) : (
                          <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit border border-hairline bg-fog px-3.5 py-2 text-xs font-semibold text-[#737373]">
                            <MessageCircle className="h-4 w-4" />
                            <span>No. WA belum ada</span>
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleAction(order.id, 'SELESAI')}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-verdant-green px-4 py-2 text-xs font-bold text-paper-white hover:opacity-95 disabled:opacity-50"
                        >
                          <CheckCheck className="h-4 w-4" />
                          <span>Selesaikan (Sudah Input POS)</span>
                        </button>
                      </>
                    )}

                    {(order.status === 'PENDING' || order.status === 'SIAP_DIAMBIL') && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAction(order.id, 'DIBATALKAN')}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-spirit bg-fog px-3.5 py-2 text-xs font-bold text-alert-red hover:bg-[#ffecef] disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>Batalkan</span>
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
