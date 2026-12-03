import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCheck,
  Clock,
  Download,
  PackageCheck,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Order, OrderStatus } from '../../types/spiritgo';
import {
  buildMemberReadyWhatsAppMessage,
  buildWhatsAppUrl,
  exportArchiveOrdersToExcel,
  filterArchivedOrders,
  formatCountdown,
  formatDateTimeFullWita,
  formatDateTimeShort,
  formatRupiah,
  formatWitaPeriodLabel,
  getArchivePeriodOptions,
  getIndonesianMonthName,
  getOrderStatusMeta,
  getOrderWitaPeriodYm,
  getWitaDateParts,
  groupOrderItemsByCategory,
  partitionAdminOrdersByWitaMonth,
  summarizeArchivedOrders,
} from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';

function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.03 2C6.5 2 2 6.5 2 12.03c0 1.77.46 3.5 1.34 5.02L2 22l5.09-1.33A9.98 9.98 0 0 0 12.03 22C17.55 22 22 17.52 22 12.03S17.55 2 12.03 2zm5.82 14.18c-.25.7-1.45 1.34-2 1.42-.51.08-1.16.11-1.87-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.28-5.06-4.48-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.6-.37.8-.37h.58c.19 0 .44-.07.69.52.25.6.86 2.09.94 2.24.08.15.13.33.02.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.31.32-.13.62.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.36 2.45 1.51.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.08.13.08.73-.17 1.43z" />
    </svg>
  );
}

type ViewTab = 'live' | 'archive';
type FilterTab = 'ALL' | 'PENDING' | 'SIAP_DIAMBIL' | 'SELESAI' | 'CLOSED';

function isOrderHighlighted(orderCode: string, highlightedOrderCode?: string | null): boolean {
  return Boolean(
    highlightedOrderCode && orderCode.toLowerCase() === highlightedOrderCode.toLowerCase(),
  );
}

interface AdminOrderCardProps {
  order: Order;
  isCarryover?: boolean;
  readOnly?: boolean;
  nowMs: number;
  busy?: boolean;
  isHighlighted: boolean;
  onAction?: (orderId: string, nextStatus: OrderStatus) => Promise<void>;
}

function AdminOrderCard({
  order,
  isCarryover = false,
  readOnly = false,
  nowMs,
  busy = false,
  isHighlighted,
  onAction,
}: AdminOrderCardProps) {
  const meta = getOrderStatusMeta(order.status);
  const countdown = formatCountdown(order.expires_at, nowMs);
  const grouped = groupOrderItemsByCategory(order.items);

  return (
    <article
      className={`flex flex-col justify-between space-y-3 rounded-xl border bg-paper-white p-4 ${
        isHighlighted ? 'border-2 border-ember-orange' : 'border-hairline'
      }`}
    >
      <div className="space-y-3">
        {/* Top Info */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xl font-semibold text-graphite tabular-nums">
                {order.order_code}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: meta.dotColor }}
                />
                {meta.label}
              </span>
              {isCarryover && (
                <span className="inline-flex items-center rounded-lg border border-[#f5dca8] bg-[#fff6e5] px-2 py-0.5 text-[11px] font-semibold text-[#945300]">
                  Limpahan Bulan Lalu
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-semibold text-graphite">
              {order.member_name ?? 'Anggota'} ·{' '}
              <span className="font-medium text-[#595959] tabular-nums">
                NIK {order.member_nik ?? '-'}
              </span>{' '}
              ·{' '}
              <span className="font-normal text-[#737373] tabular-nums">
                Masuk:{' '}
                {readOnly
                  ? formatDateTimeFullWita(order.created_at)
                  : formatDateTimeShort(order.created_at)}
              </span>
            </p>
          </div>

          {!readOnly && meta.isActive && (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                countdown.urgent ? 'bg-[#ffecef] text-alert-red' : 'bg-fog text-graphite'
              }`}
            >
              <Clock className="h-3 w-3" />
              {countdown.text}
            </span>
          )}
        </div>

        {/* Items Grouped By Category */}
        <div className="space-y-2 rounded-xl bg-fog p-3">
          {grouped.map((grp) => (
            <div key={grp.category} className="space-y-1">
              <div className="text-[11px] font-semibold text-ember-orange">{grp.category}</div>
              <ul className="space-y-1">
                {grp.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-graphite">
                      <span className="mr-1.5 inline-block rounded-md bg-paper-white px-1.5 py-0.5 text-[11px] font-semibold text-graphite tabular-nums">
                        {item.qty}×
                      </span>
                      {item.nama_barang_snapshot}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[#595959] tabular-nums">
                      {formatRupiah(item.harga_saat_pesan * item.qty)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {order.notes && (
          <p className="rounded-lg border border-hairline bg-fog px-3 py-1.5 text-xs font-medium text-graphite">
            <span className="font-semibold text-[#945300]">Catatan Anggota:</span> {order.notes}
          </p>
        )}
      </div>

      {/* Bottom Summary & Actions */}
      <div className="space-y-2.5 border-t border-hairline pt-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-[#737373]">
            {readOnly ? 'Total Transaksi' : 'Total Estimasi'}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold text-graphite tabular-nums">
              {formatRupiah(order.total_harga)}
            </span>
            {readOnly && (
              <span className="rounded-lg bg-fog px-2.5 py-1 text-[11px] font-semibold text-[#737373]">
                Arsip · Baca Saja
              </span>
            )}
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            {order.status === 'PENDING' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAction?.(order.id, 'SIAP_DIAMBIL')}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-ember-orange px-3.5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-50"
                >
                  <PackageCheck className="h-4 w-4 shrink-0" />
                  <span>Tandai Siap Diambil</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAction?.(order.id, 'SELESAI')}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog disabled:opacity-50"
                >
                  <Check className="h-4 w-4 shrink-0 text-verdant-green" />
                  <span>Langsung Selesai</span>
                </button>
              </>
            )}

            {order.status === 'SIAP_DIAMBIL' && (
              <>
                {order.member_wa?.trim() ? (
                  <a
                    href={buildWhatsAppUrl(order.member_wa, buildMemberReadyWhatsAppMessage(order))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0 text-verdant-green" />
                    <span>Kirim Pesan</span>
                  </a>
                ) : (
                  <span className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-fog px-3.5 py-2 text-xs font-semibold text-[#737373]">
                    <WhatsAppIcon className="h-4 w-4 shrink-0" />
                    <span>No. WA belum ada</span>
                  </span>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAction?.(order.id, 'SELESAI')}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-verdant-green px-3.5 py-2 text-xs font-semibold text-paper-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <CheckCheck className="h-4 w-4 shrink-0" />
                  <span>Selesaikan</span>
                </button>
              </>
            )}

            {(order.status === 'PENDING' || order.status === 'SIAP_DIAMBIL') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAction?.(order.id, 'DIBATALKAN')}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef] disabled:opacity-50"
              >
                <XCircle className="h-4 w-4 shrink-0" />
                <span>Batalkan</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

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

  const [viewTab, setViewTab] = useState<ViewTab>('live');
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [archiveYear, setArchiveYear] = useState<string>('');
  const [archiveMonth, setArchiveMonth] = useState<string>('');
  const [archiveSearch, setArchiveSearch] = useState<string>('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentWitaParts = useMemo(() => getWitaDateParts(nowMs), [nowMs]);
  const partition = useMemo(() => {
    const periodAnchorMs = Date.parse(`${currentWitaParts.periodYm}-01T00:00:00+08:00`);
    return partitionAdminOrdersByWitaMonth(
      orders,
      Number.isNaN(periodAnchorMs) ? nowMs : periodAnchorMs,
    );
    // Re-partition only when orders change or the WITA calendar month changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, currentWitaParts.periodYm]);

  useEffect(() => {
    if (!highlightedOrderCode) return;
    const inArchived = partition.archivedOrders.find((o) =>
      isOrderHighlighted(o.order_code, highlightedOrderCode),
    );
    if (inArchived) {
      const ym = getOrderWitaPeriodYm(inArchived.created_at);
      const [y, m] = ym.split('-');
      setViewTab('archive');
      if (y) setArchiveYear(y);
      if (m) setArchiveMonth(m);
    } else if (
      partition.liveItems.some((item) =>
        isOrderHighlighted(item.order.order_code, highlightedOrderCode),
      )
    ) {
      setViewTab('live');
    }
  }, [highlightedOrderCode, partition.archivedOrders, partition.liveItems]);

  const stats = useMemo(() => {
    const pending = partition.liveItems.filter((item) => item.order.status === 'PENDING').length;
    const ready = partition.liveItems.filter((item) => item.order.status === 'SIAP_DIAMBIL').length;
    const lowStock = products.filter((p) => p.is_active && p.stok_tersedia <= 5).length;
    return {
      pending,
      ready,
      done: partition.currentMonthDoneCount,
      lowStock,
    };
  }, [partition.currentMonthDoneCount, partition.liveItems, products]);

  const filteredLiveItems = useMemo(() => {
    return partition.liveItems.filter(({ order }) => {
      if (filter === 'ALL') return true;
      if (filter === 'CLOSED')
        return order.status === 'DIBATALKAN' || order.status === 'KADALUARSA';
      return order.status === filter;
    });
  }, [filter, partition.liveItems]);

  const periodOptions = useMemo(
    () => getArchivePeriodOptions(partition.archivedOrders),
    [partition.archivedOrders],
  );

  const effectiveYear = useMemo(() => {
    if (archiveYear && periodOptions.years.includes(archiveYear)) return archiveYear;
    return periodOptions.defaultYear;
  }, [archiveYear, periodOptions.defaultYear, periodOptions.years]);

  const availableMonths = useMemo(() => {
    return effectiveYear ? (periodOptions.monthsByYear[effectiveYear] ?? []) : [];
  }, [effectiveYear, periodOptions.monthsByYear]);

  const effectiveMonth = useMemo(() => {
    if (!effectiveYear) return 'ALL';
    if (archiveMonth === 'ALL') return 'ALL';
    if (archiveMonth && availableMonths.includes(archiveMonth)) return archiveMonth;
    if (
      effectiveYear === periodOptions.defaultYear &&
      availableMonths.includes(periodOptions.defaultMonth)
    ) {
      return periodOptions.defaultMonth;
    }
    return availableMonths[0] ?? 'ALL';
  }, [
    archiveMonth,
    availableMonths,
    effectiveYear,
    periodOptions.defaultMonth,
    periodOptions.defaultYear,
  ]);

  const filteredArchivedOrders = useMemo(
    () =>
      filterArchivedOrders(partition.archivedOrders, {
        year: effectiveYear,
        month: effectiveMonth,
        searchQuery: archiveSearch,
      }),
    [archiveSearch, effectiveMonth, effectiveYear, partition.archivedOrders],
  );

  const archiveSummary = useMemo(
    () => summarizeArchivedOrders(filteredArchivedOrders),
    [filteredArchivedOrders],
  );

  const currentMonthLabel = formatWitaPeriodLabel(currentWitaParts.year, currentWitaParts.month);
  const selectedArchivePeriodLabel = formatWitaPeriodLabel(effectiveYear, effectiveMonth);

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

  async function handleExportArchive() {
    if (filteredArchivedOrders.length === 0) return;
    setExporting(true);
    try {
      const filename = await exportArchiveOrdersToExcel(filteredArchivedOrders, {
        year: effectiveYear,
        month: effectiveMonth,
      });
      notify('success', `Rekap arsip ${selectedArchivePeriodLabel} diekspor (${filename}).`);
    } catch (err) {
      notify('error', (err as Error).message || 'Gagal mengekspor arsip Excel.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <TwoToneHeading
              accent={viewTab === 'live' ? 'Antrean' : 'Arsip'}
              rest={viewTab === 'live' ? 'Pesanan Live' : 'Bulanan'}
              accentTone="orange"
              as="h1"
              className="text-[28px]"
            />
            <p className="mt-1 text-sm text-[#595959]">
              {viewTab === 'live'
                ? 'Barang dikelompokkan per kategori agar kasir lebih cepat menyiapkan pesanan di rak.'
                : 'Rekap transaksi final bulan-bulan sebelumnya berdasarkan waktu WITA (mode baca saja).'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-verdant-green" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#737373]" />
              )}
              <span>{soundEnabled ? 'Suara Aktif' : 'Suara Bisu'}</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loadingData}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#595959] ${loadingData ? 'animate-spin' : ''}`}
              />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {/* Page Switcher */}
        <div className="inline-flex rounded-xl bg-fog p-1">
          <button
            type="button"
            onClick={() => setViewTab('live')}
            className={`min-h-[40px] whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold tabular-nums transition-colors ${
              viewTab === 'live'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            Antrean Live ({partition.liveItems.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('archive')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold tabular-nums transition-colors ${
              viewTab === 'archive'
                ? 'bg-graphite text-paper-white'
                : 'text-[#595959] hover:text-graphite'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Arsip Bulanan ({partition.archivedOrders.length})</span>
          </button>
        </div>
      </div>

      {viewTab === 'live' ? (
        <div className="space-y-6">
          {/* Summary KPI Cards (Flat Fog cards + tabular-nums) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-fog p-5">
              <p className="text-xs font-semibold text-[#595959]">Menunggu Disiapkan</p>
              <p className="mt-2 text-3xl font-semibold text-ember-orange tabular-nums">
                {stats.pending}
              </p>
            </div>
            <div className="rounded-xl bg-fog p-5">
              <p className="text-xs font-semibold text-[#595959]">Siap Diambil</p>
              <p className="mt-2 text-3xl font-semibold text-verdant-green tabular-nums">
                {stats.ready}
              </p>
            </div>
            <div className="rounded-xl bg-fog p-5">
              <p className="text-xs font-semibold text-[#595959]">Selesai (Input POS)</p>
              <p className="mt-2 text-3xl font-semibold text-graphite tabular-nums">{stats.done}</p>
              <p className="mt-1 text-[11px] font-medium text-[#737373]">{currentMonthLabel}</p>
            </div>
            <div className="rounded-xl bg-fog p-5">
              <p className="text-xs font-semibold text-[#595959]">Stok Menipis / Habis</p>
              <p className="mt-2 text-3xl font-semibold text-amber tabular-nums">
                {stats.lowStock}
              </p>
            </div>
          </div>

          {partition.carryoverCount > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-hairline bg-paper-white px-4 py-3 text-xs tabular-nums">
              <span className="inline-flex shrink-0 items-center rounded-lg border border-[#f5dca8] bg-[#fff6e5] px-2.5 py-0.5 text-[11px] font-semibold text-[#945300]">
                Limpahan Bulan Lalu
              </span>
              <p className="font-medium text-[#595959]">
                Terdapat{' '}
                <strong className="font-semibold text-graphite">{partition.carryoverCount}</strong>{' '}
                pesanan aktif Limpahan Bulan Lalu yang masih menunggu penyelesaian. Pesanan akan
                otomatis berpindah ke Arsip Bulanan setelah berstatus final.
              </p>
            </div>
          )}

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
                className={`min-h-[40px] whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                  filter === tabId
                    ? 'bg-graphite text-paper-white'
                    : 'bg-fog text-graphite hover:bg-[#ececec]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Live Orders Grid */}
          {filteredLiveItems.length === 0 ? (
            <div className="rounded-2xl bg-fog px-6 py-12 text-center">
              <p className="text-base font-semibold text-graphite">
                Tidak ada pesanan pada filter ini
              </p>
              <p className="mt-1 text-sm text-[#595959]">
                Pesanan masuk dari anggota akan langsung tampil di sini secara real-time.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {filteredLiveItems.map(({ order, isCarryover }) => (
                <AdminOrderCard
                  key={order.id}
                  order={order}
                  isCarryover={isCarryover}
                  nowMs={nowMs}
                  busy={busyId === order.id}
                  isHighlighted={isOrderHighlighted(order.order_code, highlightedOrderCode)}
                  onAction={handleAction}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {partition.archivedOrders.length === 0 ? (
            <div className="rounded-2xl bg-fog px-6 py-12 text-center">
              <p className="text-base font-semibold text-graphite">
                Belum ada arsip transaksi bulanan
              </p>
              <p className="mt-1 text-sm text-[#595959]">
                Transaksi berstatus final dari bulan-bulan sebelumnya akan otomatis tersimpan di
                sini saat berganti bulan WITA.
              </p>
            </div>
          ) : (
            <>
              {/* Archive Filters & Export Bar */}
              <div className="flex flex-col gap-3 rounded-xl border border-hairline bg-paper-white p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                  <select
                    aria-label="Filter tahun arsip"
                    value={effectiveYear}
                    onChange={(e) => {
                      const nextYear = e.target.value;
                      setArchiveYear(nextYear);
                      const firstMonth = periodOptions.monthsByYear[nextYear]?.[0] ?? 'ALL';
                      setArchiveMonth(firstMonth);
                    }}
                    className="min-h-[40px] rounded-lg bg-fog px-4 text-sm font-semibold text-graphite tabular-nums"
                  >
                    {periodOptions.years.map((y) => (
                      <option key={y} value={y}>
                        Tahun {y}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter bulan arsip"
                    value={effectiveMonth}
                    onChange={(e) => setArchiveMonth(e.target.value)}
                    className="min-h-[40px] rounded-lg bg-fog px-4 text-sm font-semibold text-graphite"
                  >
                    {availableMonths.map((m) => (
                      <option key={m} value={m}>
                        {getIndonesianMonthName(m)}
                      </option>
                    ))}
                    <option value="ALL">Semua Bulan ({effectiveYear})</option>
                  </select>

                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
                    <input
                      type="search"
                      aria-label="Cari pesanan di arsip"
                      value={archiveSearch}
                      onChange={(e) => setArchiveSearch(e.target.value)}
                      placeholder="Cari kode order, nama anggota, atau NIK..."
                      className="min-h-[40px] w-full rounded-lg bg-fog pl-10 pr-4 text-sm text-graphite focus:border-ember-orange"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={filteredArchivedOrders.length === 0 || exporting}
                  onClick={() => void handleExportArchive()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-graphite px-5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>{exporting ? 'Menyiapkan Excel...' : 'Ekspor Excel (.xlsx)'}</span>
                </button>
              </div>

              {/* Period Summary KPIs */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-fog p-5">
                  <p className="text-xs font-semibold text-[#595959]">Pesanan Selesai</p>
                  <p className="mt-2 text-3xl font-semibold text-verdant-green tabular-nums">
                    {archiveSummary.completedCount}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#737373] tabular-nums">
                    {archiveSummary.totalOrders} total transaksi · {selectedArchivePeriodLabel}
                  </p>
                </div>
                <div className="rounded-xl bg-fog p-5">
                  <p className="text-xs font-semibold text-[#595959]">Total Omzet Selesai</p>
                  <p className="mt-2 text-3xl font-semibold text-graphite tabular-nums">
                    {formatRupiah(archiveSummary.completedRevenue)}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#737373]">
                    Hanya transaksi berstatus Selesai
                  </p>
                </div>
                <div className="rounded-xl bg-fog p-5">
                  <p className="text-xs font-semibold text-[#595959]">Batal / Kadaluarsa</p>
                  <p className="mt-2 text-3xl font-semibold text-alert-red tabular-nums">
                    {archiveSummary.closedCount}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#737373]">
                    Tidak dihitung dalam omzet
                  </p>
                </div>
              </div>

              {/* Archive Orders List (Read-Only) */}
              {filteredArchivedOrders.length === 0 ? (
                <div className="rounded-2xl bg-fog px-6 py-12 text-center">
                  <p className="text-base font-semibold text-graphite">
                    Tidak ada transaksi arsip yang cocok
                  </p>
                  <p className="mt-1 text-sm text-[#595959]">
                    Ubah kata kunci pencarian atau pilih bulan arsip lainnya.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  {filteredArchivedOrders.map((order) => (
                    <AdminOrderCard
                      key={order.id}
                      order={order}
                      readOnly
                      nowMs={nowMs}
                      isHighlighted={isOrderHighlighted(order.order_code, highlightedOrderCode)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
