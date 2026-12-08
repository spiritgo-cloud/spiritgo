import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Download,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Order, OrderItem, OrderStatus, Product } from '../../types/spiritgo';
import {
  exportArchiveOrdersToExcel,
  filterArchivedOrders,
  formatRupiah,
  formatWitaPeriodLabel,
  getArchivePeriodOptions,
  getIndonesianMonthName,
  getOrderWitaPeriodYm,
  getWaBridgeConnectionMeta,
  getWitaDateParts,
  groupOrderItemsByCategory,
  partitionAdminOrdersByWitaMonth,
  selectPrimaryWaOutboxByOrder,
  summarizeArchivedOrders,
} from '../../utils/formatters';
import { TwoToneHeading } from '../common/BrandMark';
import { ProductDetailModal } from '../member/ProductDetailModal';
import { OrderQueueRow } from './OrderQueueRow';

type ViewTab = 'live' | 'archive';
type FilterTab = 'ALL' | 'PENDING' | 'SIAP_DIAMBIL' | 'SELESAI' | 'CLOSED';

function isOrderHighlighted(orderCode: string, highlightedOrderCode?: string | null): boolean {
  return Boolean(
    highlightedOrderCode && orderCode.toLowerCase() === highlightedOrderCode.toLowerCase(),
  );
}

export function LiveOrdersView({ highlightedOrderCode }: { highlightedOrderCode?: string | null }) {
  const {
    orders,
    products,
    categories,
    settings,
    waOutbox,
    waBridgeStatus,
    loadingData,
    soundEnabled,
    setSoundEnabled,
    refreshData,
    changeOrderStatus,
    retryWaOutbox,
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
  const [inspectedOrderItem, setInspectedOrderItem] = useState<{
    order: Order;
    orderedItems: OrderItem[];
    itemIndex: number;
  } | null>(null);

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

  const lowStockThreshold = Math.max(1, settings.low_stock_threshold ?? 5);
  const productMap = useMemo(() => new Map(products.map((p) => [p.kode_barang, p])), [products]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  function handleInspectOrderItem(order: Order, clickedItem: OrderItem) {
    const orderedItems = groupOrderItemsByCategory(order.items).flatMap((grp) => grp.items);
    const idx = orderedItems.findIndex((it) => it.id === clickedItem.id);
    setInspectedOrderItem({
      order,
      orderedItems: orderedItems.length > 0 ? orderedItems : order.items,
      itemIndex: idx >= 0 ? idx : 0,
    });
  }

  const stats = useMemo(() => {
    const pending = partition.liveItems.filter((item) => item.order.status === 'PENDING').length;
    const ready = partition.liveItems.filter((item) => item.order.status === 'SIAP_DIAMBIL').length;
    const lowStock = products.filter(
      (p) => p.is_active && p.stok_tersedia <= lowStockThreshold,
    ).length;
    return {
      pending,
      ready,
      done: partition.currentMonthDoneCount,
      lowStock,
    };
  }, [lowStockThreshold, partition.currentMonthDoneCount, partition.liveItems, products]);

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
  const waConnMeta = getWaBridgeConnectionMeta(waBridgeStatus, nowMs);

  const outboxByOrderId = useMemo(() => selectPrimaryWaOutboxByOrder(waOutbox), [waOutbox]);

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
              rest={viewTab === 'live' ? 'Pesanan Masuk' : 'Bulanan'}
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

          <div className="flex flex-wrap shrink-0 items-center gap-2">
            <span
              className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${waConnMeta.pillClass}`}
            >
              {waConnMeta.online ? (
                <Wifi className="h-3.5 w-3.5 text-verdant-green" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#737373]" />
              )}
              <span>{waConnMeta.shortLabel}</span>
            </span>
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
            Pesanan Masuk ({partition.liveItems.length})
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
        <div className="space-y-4">
          {/* Filter Pills with Integrated Counts + Low-Stock Meta */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {(
                [
                  ['ALL', 'Semua', partition.liveItems.length],
                  ['PENDING', 'Menunggu Disiapkan', stats.pending],
                  ['SIAP_DIAMBIL', 'Siap Diambil', stats.ready],
                  ['SELESAI', `Selesai (${currentMonthLabel})`, stats.done],
                  [
                    'CLOSED',
                    'Batal / Kadaluarsa',
                    partition.liveItems.filter(
                      ({ order }) => order.status === 'DIBATALKAN' || order.status === 'KADALUARSA',
                    ).length,
                  ],
                ] as Array<[FilterTab, string, number]>
              ).map(([tabId, label, count]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setFilter(tabId)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    filter === tabId
                      ? 'bg-graphite text-paper-white'
                      : 'bg-fog text-graphite hover:bg-[#ececec]'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-xs ${
                      filter === tabId
                        ? 'bg-paper-white/20 text-paper-white'
                        : 'bg-paper-white text-[#595959]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-fog px-3 py-1.5 text-xs font-medium text-[#595959] tabular-nums sm:self-auto">
              <span className="h-2 w-2 rounded-full bg-amber" aria-hidden="true" />
              Stok Menipis / Habis:{' '}
              <strong className="font-semibold text-graphite">{stats.lowStock}</strong>
            </span>
          </div>

          {partition.carryoverCount > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-hairline bg-paper-white px-4 py-2.5 text-xs tabular-nums">
              <span className="inline-flex shrink-0 items-center rounded-lg border border-[#f5dca8] bg-[#fff6e5] px-2 py-0.5 text-xs font-semibold text-[#945300]">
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

          {/* Live Orders Rows */}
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
            <div className="space-y-2.5">
              {filteredLiveItems.map(({ order, isCarryover }) => (
                <OrderQueueRow
                  key={order.id}
                  order={order}
                  isCarryover={isCarryover}
                  nowMs={nowMs}
                  pickupExpiryMinutes={settings.pickup_expiry_minutes}
                  busy={busyId === order.id}
                  isHighlighted={isOrderHighlighted(order.order_code, highlightedOrderCode)}
                  waOutboxItem={outboxByOrderId.get(order.id)}
                  onAction={handleAction}
                  onRetryWa={retryWaOutbox}
                  onInspectItem={handleInspectOrderItem}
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
                      placeholder="Cari kode order, nama anggota, atau no. anggota"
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
                  <p className="mt-1 text-xs font-medium text-[#737373] tabular-nums">
                    {archiveSummary.totalOrders} total transaksi Â· {selectedArchivePeriodLabel}
                  </p>
                </div>
                <div className="rounded-xl bg-fog p-5">
                  <p className="text-xs font-semibold text-[#595959]">Total Omzet Selesai</p>
                  <p className="mt-2 text-3xl font-semibold text-graphite tabular-nums">
                    {formatRupiah(archiveSummary.completedRevenue)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#737373]">
                    Hanya transaksi berstatus Selesai
                  </p>
                </div>
                <div className="rounded-xl bg-fog p-5">
                  <p className="text-xs font-semibold text-[#595959]">Batal / Kadaluarsa</p>
                  <p className="mt-2 text-3xl font-semibold text-alert-red tabular-nums">
                    {archiveSummary.closedCount}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#737373]">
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
                <div className="space-y-2.5">
                  {filteredArchivedOrders.map((order) => (
                    <OrderQueueRow
                      key={order.id}
                      order={order}
                      isCarryover={false}
                      readOnly
                      nowMs={nowMs}
                      isHighlighted={isOrderHighlighted(order.order_code, highlightedOrderCode)}
                      waOutboxItem={outboxByOrderId.get(order.id)}
                      onInspectItem={handleInspectOrderItem}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectedOrderItem &&
        (() => {
          const activeOrder =
            orders.find((o) => o.id === inspectedOrderItem.order.id) ?? inspectedOrderItem.order;
          const orderedItems =
            inspectedOrderItem.orderedItems.length > 0
              ? inspectedOrderItem.orderedItems
              : activeOrder.items;
          const safeIndex = Math.max(
            0,
            Math.min(orderedItems.length - 1, inspectedOrderItem.itemIndex),
          );
          const activeItem = orderedItems[safeIndex];
          if (!activeItem) return null;

          const masterProd = productMap.get(activeItem.kode_barang);
          const previewProduct: Product = masterProd ?? {
            kode_barang: activeItem.kode_barang,
            category_id: '',
            nama_barang: activeItem.nama_barang_snapshot,
            deskripsi: '',
            harga_satuan: activeItem.harga_saat_pesan,
            stok_tersedia: 0,
            image_url: '',
            is_active: false,
            updated_at: activeOrder.created_at,
          };

          return (
            <ProductDetailModal
              product={previewProduct}
              category={masterProd ? categoryMap.get(masterProd.category_id) : undefined}
              storeName={settings.store_name}
              lowStockThreshold={lowStockThreshold}
              stockDisplayMode={settings.stock_display_mode}
              minPromoDiscountPercent={settings.min_promo_discount_percent}
              kasirPreview={{
                orderCode: activeOrder.order_code,
                memberName: activeOrder.member_name ?? 'Anggota',
                qty: activeItem.qty,
                hargaSaatPesan: activeItem.harga_saat_pesan,
                kategoriSnapshot: activeItem.kategori_snapshot,
                notes: activeOrder.notes,
                catalogProductMissing: !masterProd,
                itemIndex: safeIndex,
                totalItems: orderedItems.length,
                onPrevItem:
                  safeIndex > 0
                    ? () =>
                        setInspectedOrderItem((prev) =>
                          prev ? { ...prev, itemIndex: Math.max(0, safeIndex - 1) } : null,
                        )
                    : undefined,
                onNextItem:
                  safeIndex < orderedItems.length - 1
                    ? () =>
                        setInspectedOrderItem((prev) =>
                          prev
                            ? {
                                ...prev,
                                itemIndex: Math.min(orderedItems.length - 1, safeIndex + 1),
                              }
                            : null,
                        )
                    : undefined,
              }}
              onClose={() => setInspectedOrderItem(null)}
            />
          );
        })()}
    </div>
  );
}
