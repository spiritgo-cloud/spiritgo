import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import * as svc from '../../services/spiritgoService';
import {
  ArchivePeriodOptions,
  WA_OUTBOX_PAGE_SIZE,
  WaOutboxFilterTab,
  filterWaOutboxItems,
  formatDateTimeShort,
  formatWitaPeriodLabel,
  getIndonesianMonthName,
  getWaOutboxStatusMeta,
  getWitaPeriodOptions,
  paginateWaOutboxItems,
  summarizeWaOutbox,
} from '../../utils/formatters';

const STATUS_TABS: Array<{
  id: WaOutboxFilterTab;
  label: string;
  countKey: 'all' | 'queued' | 'sent' | 'failed' | 'skipped';
}> = [
  { id: 'ALL', label: 'Semua', countKey: 'all' },
  { id: 'QUEUED', label: 'Antre', countKey: 'queued' },
  { id: 'SENT', label: 'Terkirim', countKey: 'sent' },
  { id: 'FAILED', label: 'Gagal', countKey: 'failed' },
  { id: 'SKIPPED', label: 'Dilewati', countKey: 'skipped' },
];

/** Panel kanan WhatsApp Otomatis: ringkasan 5 status, filter Bulan/Tahun WITA, multi-tab status, dan paginasi 30/halaman. */
export function WaOutboxLogSection() {
  const { user, backendMode, orders, waOutbox, retryWaOutbox, notify } = useSpiritGo();

  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [statusTab, setStatusTab] = useState<WaOutboxFilterTab>('ALL');
  const [page, setPage] = useState<number>(1);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [remotePeriodOptions, setRemotePeriodOptions] = useState<ArchivePeriodOptions | null>(null);
  const [remotePageResult, setRemotePageResult] = useState<svc.WaOutboxLogsPageResult | null>(null);
  const [loadingRemote, setLoadingRemote] = useState<boolean>(false);
  const [remoteError, setRemoteError] = useState<string>('');

  const localPeriodOptions = useMemo(() => getWitaPeriodOptions(waOutbox), [waOutbox]);
  const periodOptions =
    backendMode === 'supabase' && remotePeriodOptions ? remotePeriodOptions : localPeriodOptions;

  const effectiveYear = useMemo(() => {
    if (selectedYear === 'ALL') return 'ALL';
    if (selectedYear && periodOptions.years.includes(selectedYear)) return selectedYear;
    return periodOptions.defaultYear;
  }, [periodOptions.defaultYear, periodOptions.years, selectedYear]);

  const availableMonths = useMemo(() => {
    if (!effectiveYear || effectiveYear === 'ALL') return [];
    return periodOptions.monthsByYear[effectiveYear] ?? [];
  }, [effectiveYear, periodOptions.monthsByYear]);

  const effectiveMonth = useMemo(() => {
    if (!effectiveYear || effectiveYear === 'ALL') return 'ALL';
    if (selectedMonth === 'ALL') return 'ALL';
    if (selectedMonth && availableMonths.includes(selectedMonth)) return selectedMonth;
    if (
      effectiveYear === periodOptions.defaultYear &&
      availableMonths.includes(periodOptions.defaultMonth)
    ) {
      return periodOptions.defaultMonth;
    }
    return availableMonths[0] ?? 'ALL';
  }, [
    availableMonths,
    effectiveYear,
    periodOptions.defaultMonth,
    periodOptions.defaultYear,
    selectedMonth,
  ]);

  useEffect(() => {
    if (backendMode !== 'supabase' || !user) {
      setRemotePeriodOptions(null);
      return;
    }
    let cancelled = false;
    void svc
      .fetchWaOutboxPeriodOptions(user, waOutbox)
      .then((opts) => {
        if (!cancelled) setRemotePeriodOptions(opts);
      })
      .catch(() => {
        if (!cancelled) setRemotePeriodOptions(null);
      });
    return () => {
      cancelled = true;
    };
  }, [backendMode, user, waOutbox]);

  const localResult = useMemo<svc.WaOutboxLogsPageResult>(() => {
    const periodItems = filterWaOutboxItems(waOutbox, {
      year: effectiveYear,
      month: effectiveMonth,
      statusTab: 'ALL',
    });
    const summary = summarizeWaOutbox(periodItems);
    const filteredForTab =
      statusTab === 'ALL'
        ? periodItems
        : filterWaOutboxItems(periodItems, {
            year: effectiveYear,
            month: effectiveMonth,
            statusTab,
          });
    return {
      ...paginateWaOutboxItems(filteredForTab, page, WA_OUTBOX_PAGE_SIZE),
      summary,
    };
  }, [effectiveMonth, effectiveYear, page, statusTab, waOutbox]);

  useEffect(() => {
    if (backendMode !== 'supabase' || !user) {
      setRemotePageResult(null);
      setRemoteError('');
      setLoadingRemote(false);
      return;
    }
    let cancelled = false;
    setLoadingRemote(true);
    setRemoteError('');
    void svc
      .fetchWaOutboxLogs(user, {
        year: effectiveYear,
        month: effectiveMonth,
        statusTab,
        page,
        pageSize: WA_OUTBOX_PAGE_SIZE,
      })
      .then((res) => {
        if (cancelled) return;
        setRemotePageResult(res);
        if (res.page !== page) {
          setPage(res.page);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRemoteError((err as Error).message || 'Gagal memuat halaman log WhatsApp.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRemote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [backendMode, effectiveMonth, effectiveYear, page, statusTab, user, waOutbox]);

  const activeResult =
    backendMode === 'supabase' && remotePageResult ? remotePageResult : localResult;
  const { items: visibleLogs, totalCount, page: activePage, totalPages, summary } = activeResult;
  const rangeStart = totalCount === 0 ? 0 : (activePage - 1) * WA_OUTBOX_PAGE_SIZE + 1;
  const rangeEnd = totalCount === 0 ? 0 : rangeStart + visibleLogs.length - 1;

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const activePeriodLabel =
    effectiveYear === 'ALL' || !effectiveYear
      ? 'Semua Periode'
      : formatWitaPeriodLabel(effectiveYear, effectiveMonth);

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
    <div className="space-y-4 lg:col-span-7">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-hairline bg-paper-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
            <Clock className="h-3.5 w-3.5 text-ember-orange" />
            <span>Antre</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-graphite tabular-nums">
            {summary.queued}
          </div>
        </div>
        <div className="rounded-xl border border-hairline bg-paper-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
            <CheckCircle2 className="h-3.5 w-3.5 text-verdant-green" />
            <span>Terkirim</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-verdant-green tabular-nums">
            {summary.sent}
          </div>
        </div>
        <div className="rounded-xl border border-hairline bg-paper-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
            <XCircle className="h-3.5 w-3.5 text-alert-red" />
            <span>Gagal</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-alert-red tabular-nums">
            {summary.failed}
          </div>
        </div>
        <div className="rounded-xl border border-hairline bg-paper-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#595959]">
            <SkipForward className="h-3.5 w-3.5 text-[#737373]" />
            <span>Dilewati</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-[#595959] tabular-nums">
            {summary.skipped}
          </div>
        </div>
      </div>

      <section
        aria-label="Log Antrean WhatsApp Terakhir"
        className="space-y-3 rounded-2xl border border-hairline bg-paper-white p-5"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-graphite">Log Antrean WhatsApp</h2>
              <span className="rounded-lg bg-fog px-2.5 py-0.5 text-xs font-semibold text-[#595959]">
                {activePeriodLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#595959]">
              Pesan gagal atau nomor kosong bisa diperbaiki di Data Anggota lalu dikirim ulang dari
              sini.
            </p>
          </div>

          {periodOptions.years.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter tahun log WhatsApp"
                value={effectiveYear}
                onChange={(e) => {
                  const nextYear = e.target.value;
                  setSelectedYear(nextYear);
                  if (nextYear === 'ALL') {
                    setSelectedMonth('ALL');
                  } else {
                    const firstMonth = periodOptions.monthsByYear[nextYear]?.[0] ?? 'ALL';
                    setSelectedMonth(firstMonth);
                  }
                  setPage(1);
                }}
                className="min-h-[40px] rounded-lg bg-fog px-3 text-xs font-semibold text-graphite tabular-nums focus:border focus:border-ember-orange focus:outline-none"
              >
                {periodOptions.years.map((y) => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
                <option value="ALL">Semua Tahun</option>
              </select>

              {effectiveYear && effectiveYear !== 'ALL' && (
                <select
                  aria-label="Filter bulan log WhatsApp"
                  value={effectiveMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[40px] rounded-lg bg-fog px-3 text-xs font-semibold text-graphite focus:border focus:border-ember-orange focus:outline-none"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {getIndonesianMonthName(m)}
                    </option>
                  ))}
                  <option value="ALL">Semua Bulan ({effectiveYear})</option>
                </select>
              )}
            </div>
          )}
        </div>

        {/* Multi-Tab Menu Status */}
        <div
          role="tablist"
          aria-label="Filter status log antrean WhatsApp"
          className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar"
        >
          {STATUS_TABS.map((tab) => {
            const selected = statusTab === tab.id;
            const count = summary[tab.countKey];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setStatusTab(tab.id);
                  setPage(1);
                }}
                className={`min-h-[38px] shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  selected
                    ? 'bg-graphite text-paper-white'
                    : 'bg-fog text-[#595959] hover:text-graphite'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {remoteError && (
          <div
            role="alert"
            className="rounded-xl border border-[#f3b6bf] bg-paper-white px-4 py-2.5 text-xs font-medium text-alert-red"
          >
            {remoteError}
          </div>
        )}

        {loadingRemote && !remotePageResult ? (
          <div className="rounded-xl bg-fog px-4 py-8 text-center text-xs text-[#595959]">
            Memuat log antrean WhatsApp...
          </div>
        ) : visibleLogs.length === 0 ? (
          <div className="rounded-xl bg-fog px-4 py-8 text-center text-xs text-[#595959]">
            {summary.all === 0
              ? `Belum ada antrean pengiriman WhatsApp pada ${activePeriodLabel}.`
              : 'Tidak ada log antrean WhatsApp dengan status ini pada periode terpilih.'}
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {visibleLogs.map((item) => {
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
                        <span className="text-xs font-medium text-[#595959]">{eventLabel}</span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${statusMeta.pillClass}`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: statusMeta.dotColor }}
                          />
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[#595959] tabular-nums">
                        Tujuan: {item.target_phone || '(belum ada nomor)'} · Dibuat{' '}
                        {formatDateTimeShort(item.created_at)}
                      </p>
                      {item.last_error && (
                        <p className="text-xs font-medium text-alert-red">{item.last_error}</p>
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

            <div className="flex flex-col items-center justify-between gap-2 border-t border-hairline pt-3 text-xs text-[#595959] sm:flex-row">
              <span className="tabular-nums">
                Menampilkan {rangeStart}–{rangeEnd} dari {totalCount} log ({WA_OUTBOX_PAGE_SIZE}
                /halaman)
              </span>

              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Halaman log sebelumnya"
                    disabled={activePage <= 1 || loadingRemote}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-hairline bg-fog px-3 py-1.5 font-semibold text-graphite transition-colors hover:bg-[#ececec] disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Sebelumnya</span>
                  </button>
                  <span className="px-1 font-semibold text-graphite tabular-nums">
                    Halaman {activePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    aria-label="Halaman log berikutnya"
                    disabled={activePage >= totalPages || loadingRemote}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-hairline bg-fog px-3 py-1.5 font-semibold text-graphite transition-colors hover:bg-[#ececec] disabled:opacity-45"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
