import { useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Image as ImageIcon,
  PackageCheck,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Order, OrderItem, OrderStatus, WaOutboxItem } from '../../types/spiritgo';
import {
  formatCountdown,
  formatDateTimeFullWita,
  formatDateTimeShort,
  formatRupiah,
  getOrderStatusMeta,
  getWaOutboxStatusMeta,
  groupOrderItemsByCategory,
} from '../../utils/formatters';

export interface OrderQueueRowProps {
  order: Order;
  isCarryover: boolean;
  nowMs: number;
  pickupExpiryMinutes?: number;
  readOnly?: boolean;
  busy?: boolean;
  isHighlighted?: boolean;
  waOutboxItem?: WaOutboxItem;
  onAction?: (orderId: string, nextStatus: OrderStatus) => Promise<void>;
  onRetryWa?: (outboxId: string) => Promise<void>;
  onInspectItem?: (order: Order, item: OrderItem) => void;
}

export function OrderQueueRow({
  order,
  isCarryover,
  nowMs,
  pickupExpiryMinutes,
  readOnly = false,
  busy = false,
  isHighlighted = false,
  waOutboxItem,
  onAction,
  onRetryWa,
  onInspectItem,
}: OrderQueueRowProps) {
  const [expanded, setExpanded] = useState(isHighlighted);
  const [retryingWa, setRetryingWa] = useState(false);
  const meta = getOrderStatusMeta(order.status);
  const waMeta = waOutboxItem ? getWaOutboxStatusMeta(waOutboxItem) : null;
  const countdown = formatCountdown(order.expires_at, nowMs, pickupExpiryMinutes);
  const grouped = groupOrderItemsByCategory(order.items);
  const totalPcs = order.items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <article
      className={`overflow-hidden rounded-xl border transition-colors ${meta.queueBgClass} ${
        isHighlighted ? 'border-2 border-ember-orange' : meta.queueBorderClass
      }`}
    >
      {/* Compact Row */}
      <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Code, Status, Member, Meta */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-graphite tabular-nums">
              {order.order_code}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-semibold ${meta.queuePillClass}`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: meta.dotColor }}
              />
              {meta.label}
            </span>
            {isCarryover && (
              <span className="inline-flex items-center rounded-lg border border-[#f5dca8] bg-[#fff6e5] px-2 py-0.5 text-xs font-semibold text-[#945300]">
                Limpahan Bulan Lalu
              </span>
            )}
            {!readOnly && meta.isActive && (
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  countdown.urgent
                    ? 'border border-[#ffc6ce] bg-[#ffecef] text-alert-red'
                    : 'border border-hairline bg-paper-white text-graphite'
                }`}
              >
                <Clock className="h-3 w-3" />
                {countdown.text}
              </span>
            )}
            {waMeta && (
              <span
                title={waOutboxItem?.last_error ?? undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${waMeta.pillClass}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: waMeta.dotColor }}
                />
                {waMeta.label}
              </span>
            )}
          </div>

          <p className="truncate text-xs text-[#595959] tabular-nums">
            <span className="font-semibold text-graphite">{order.member_name ?? 'Anggota'}</span>
            {' · '}No. Anggota {order.member_nik ?? '-'}
            {' · '}
            {readOnly
              ? formatDateTimeFullWita(order.created_at)
              : formatDateTimeShort(order.created_at)}
            {' · '}
            <span className="font-medium text-graphite">
              {order.items.length} jenis ({totalPcs} pcs)
            </span>
          </p>
          {waOutboxItem?.status === 'FAILED' && waOutboxItem.last_error && (
            <p className="text-xs font-medium text-alert-red">{waOutboxItem.last_error}</p>
          )}
        </div>

        {/* Right: Total + Quick Actions + Detail Toggle */}
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <span className="mr-1 text-sm font-semibold text-graphite tabular-nums">
            {formatRupiah(order.total_harga)}
          </span>

          {readOnly ? (
            <span className="rounded-lg border border-hairline bg-paper-white px-2.5 py-1 text-xs font-semibold text-[#595959]">
              Arsip · Baca Saja
            </span>
          ) : (
            <>
              {order.status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onAction?.(order.id, 'SIAP_DIAMBIL')}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-ember-orange px-3 py-1.5 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-50"
                  >
                    <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Tandai Siap Diambil</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onAction?.(order.id, 'SELESAI')}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-semibold text-graphite transition-colors hover:bg-fog disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0 text-verdant-green" />
                    <span>Langsung Selesai</span>
                  </button>
                </>
              )}

              {order.status === 'SIAP_DIAMBIL' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onAction?.(order.id, 'SELESAI')}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-verdant-green px-3 py-1.5 text-xs font-semibold text-paper-white transition-opacity hover:opacity-95 disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Selesaikan</span>
                  </button>
                </>
              )}

              {waMeta?.canRetry &&
                (meta.isActive ||
                  waOutboxItem?.event_type === 'CANCELLED_NOTIFY_MEMBER' ||
                  waOutboxItem?.event_type === 'EXPIRED_NOTIFY_MEMBER') &&
                waOutboxItem &&
                onRetryWa && (
                  <button
                    type="button"
                    disabled={busy || retryingWa}
                    onClick={() => {
                      setRetryingWa(true);
                      void onRetryWa(waOutboxItem.id).finally(() => setRetryingWa(false));
                    }}
                    aria-label={`Kirim Ulang WA ${order.order_code}`}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#f3b6bf] bg-paper-white px-3 py-1.5 text-xs font-semibold text-[#d90429] transition-colors hover:bg-[#ffecef] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>{retryingWa ? 'Mengantre...' : 'Kirim Ulang'}</span>
                  </button>
                )}

              {(order.status === 'PENDING' || order.status === 'SIAP_DIAMBIL') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAction?.(order.id, 'DIBATALKAN')}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-semibold text-alert-red transition-colors hover:bg-[#ffecef] disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Batalkan</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`Detail pesanan ${order.order_code}`}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-hairline bg-paper-white px-2.5 py-1.5 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
          >
            <span>Detail</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Expandable Item & Notes Detail */}
      {expanded && (
        <div className="space-y-2 border-t border-hairline bg-[#fafafa] px-4 py-3 spirit-panel-reveal">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {grouped.map((grp) => (
              <div
                key={grp.category}
                className="space-y-1 rounded-lg border border-hairline bg-paper-white px-3 py-2"
              >
                <div className="text-xs font-semibold text-ember-orange">{grp.category}</div>
                <ul className="space-y-1">
                  {grp.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center font-medium text-graphite">
                        <span className="mr-1.5 inline-block shrink-0 rounded bg-fog px-1.5 py-0.5 text-xs font-semibold text-graphite tabular-nums">
                          {item.qty}×
                        </span>
                        {onInspectItem ? (
                          <button
                            type="button"
                            onClick={() => onInspectItem(order, item)}
                            aria-label={`Lihat foto ${item.nama_barang_snapshot}`}
                            className="group/item inline-flex min-h-[28px] min-w-0 items-center gap-1.5 rounded text-left font-medium text-graphite transition-colors hover:text-ember-orange"
                          >
                            <ImageIcon
                              className="h-3.5 w-3.5 shrink-0 text-[#737373] transition-colors group-hover/item:text-ember-orange"
                              aria-hidden="true"
                            />
                            <span className="truncate underline-offset-2 group-hover/item:underline">
                              {item.nama_barang_snapshot}
                            </span>
                          </button>
                        ) : (
                          <span className="truncate">{item.nama_barang_snapshot}</span>
                        )}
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
            <p className="rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-medium text-graphite">
              <span className="font-semibold text-[#945300]">Catatan Anggota:</span> {order.notes}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
