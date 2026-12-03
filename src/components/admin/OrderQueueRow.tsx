import { useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  PackageCheck,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus } from '../../types/spiritgo';
import {
  buildMemberReadyWhatsAppMessage,
  buildWhatsAppUrl,
  formatCountdown,
  formatDateTimeFullWita,
  formatDateTimeShort,
  formatRupiah,
  getOrderStatusMeta,
  groupOrderItemsByCategory,
} from '../../utils/formatters';

function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.03 2C6.5 2 2 6.5 2 12.03c0 1.77.46 3.5 1.34 5.02L2 22l5.09-1.33A9.98 9.98 0 0 0 12.03 22C17.55 22 22 17.52 22 12.03S17.55 2 12.03 2zm5.82 14.18c-.25.7-1.45 1.34-2 1.42-.51.08-1.16.11-1.87-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.28-5.06-4.48-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.6-.37.8-.37h.58c.19 0 .44-.07.69.52.25.6.86 2.09.94 2.24.08.15.13.33.02.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.31.32-.13.62.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.36 2.45 1.51.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.08.13.08.73-.17 1.43z" />
    </svg>
  );
}

export interface OrderQueueRowProps {
  order: Order;
  isCarryover: boolean;
  nowMs: number;
  readOnly?: boolean;
  busy?: boolean;
  isHighlighted?: boolean;
  onAction?: (orderId: string, nextStatus: OrderStatus) => Promise<void>;
}

export function OrderQueueRow({
  order,
  isCarryover,
  nowMs,
  readOnly = false,
  busy = false,
  isHighlighted = false,
  onAction,
}: OrderQueueRowProps) {
  const [expanded, setExpanded] = useState(isHighlighted);
  const meta = getOrderStatusMeta(order.status);
  const countdown = formatCountdown(order.expires_at, nowMs);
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${meta.queuePillClass}`}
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
            {!readOnly && meta.isActive && (
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  countdown.urgent
                    ? 'border border-[#ffc6ce] bg-[#ffecef] text-alert-red'
                    : 'border border-hairline bg-paper-white text-graphite'
                }`}
              >
                <Clock className="h-3 w-3" />
                {countdown.text}
              </span>
            )}
          </div>

          <p className="truncate text-xs text-[#595959] tabular-nums">
            <span className="font-semibold text-graphite">{order.member_name ?? 'Anggota'}</span>
            {' · '}NIK {order.member_nik ?? '-'}
            {' · '}
            {readOnly
              ? formatDateTimeFullWita(order.created_at)
              : formatDateTimeShort(order.created_at)}
            {' · '}
            <span className="font-medium text-graphite">
              {order.items.length} jenis ({totalPcs} pcs)
            </span>
          </p>
        </div>

        {/* Right: Total + Quick Actions + Detail Toggle */}
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <span className="mr-1 text-sm font-semibold text-graphite tabular-nums">
            {formatRupiah(order.total_harga)}
          </span>

          {readOnly ? (
            <span className="rounded-lg border border-hairline bg-paper-white px-2.5 py-1 text-[11px] font-semibold text-[#595959]">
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
                  {order.member_wa?.trim() ? (
                    <a
                      href={buildWhatsAppUrl(
                        order.member_wa,
                        buildMemberReadyWhatsAppMessage(order),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-verdant-green" />
                      <span>Kirim Pesan</span>
                    </a>
                  ) : (
                    <span className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-semibold text-[#737373]">
                      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>No. WA belum ada</span>
                    </span>
                  )}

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
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Item & Notes Detail */}
      {expanded && (
        <div className="space-y-2 border-t border-hairline bg-[#fafafa] px-4 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {grouped.map((grp) => (
              <div
                key={grp.category}
                className="space-y-1 rounded-lg border border-hairline bg-paper-white px-3 py-2"
              >
                <div className="text-[11px] font-semibold text-ember-orange">{grp.category}</div>
                <ul className="space-y-1">
                  {grp.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-graphite">
                        <span className="mr-1.5 inline-block rounded bg-fog px-1.5 py-0.5 text-[11px] font-semibold text-graphite tabular-nums">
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
            <p className="rounded-lg border border-hairline bg-paper-white px-3 py-1.5 text-xs font-medium text-graphite">
              <span className="font-semibold text-[#945300]">Catatan Anggota:</span> {order.notes}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
