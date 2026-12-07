import { useEffect, useRef } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { Order } from '../../types/spiritgo';
import { formatCountdown, formatRupiah } from '../../utils/formatters';
import { OrderItemsSummary } from '../common/OrderItemsSummary';

export function OrderSuccessModal({
  order,
  pickupLocationNote,
  pickupExpiryMinutes,
  onClose,
  onViewOrders,
}: {
  order: Order;
  pickupLocationNote?: string;
  pickupExpiryMinutes?: number;
  onClose: () => void;
  onViewOrders: () => void;
}) {
  const viewOrdersBtnRef = useRef<HTMLButtonElement>(null);
  const countdown = formatCountdown(order.expires_at, Date.now(), pickupExpiryMinutes);

  useEffect(() => {
    viewOrdersBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-0 sm:items-center sm:p-4 spirit-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-success-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-hairline bg-paper-white p-6 sm:rounded-2xl spirit-modal-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eaf9ef] text-verdant-green spirit-check-pop">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h2 id="order-success-title" className="text-[20px] font-semibold text-graphite">
                Pesanan Berhasil Dicatat
              </h2>
              <p className="text-xs font-medium text-[#595959]">
                Tunjukkan kode ini saat mengambil barang di{' '}
                {pickupLocationNote?.trim() || 'kasir koperasi'}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-fog text-graphite transition-colors hover:bg-[#ececec]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center gap-4 rounded-xl bg-fog p-5 text-center sm:flex-row sm:text-left">
          <div className="shrink-0 overflow-hidden rounded-xl border border-hairline bg-paper-white p-1.5">
            <img
              src="/images/mascot/mascot-phone.jpg"
              alt="Maskot SpiritGo mengonfirmasi pesanan berhasil"
              width={486}
              height={536}
              loading="lazy"
              decoding="async"
              className="h-24 w-auto rounded-lg object-contain"
            />
          </div>
          <div className="flex-1">
            <p className="text-xs font-semibold text-[#595959]">Kode Pengambilan Anda</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight text-ember-orange tabular-nums sm:text-4xl">
              {order.order_code}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-[#595959] sm:justify-start">
              <span>
                Total:{' '}
                <strong className="font-semibold text-graphite tabular-nums">
                  {formatRupiah(order.total_harga)}
                </strong>
              </span>
              <span>•</span>
              <span>
                Batas Ambil:{' '}
                <strong className="font-semibold text-graphite tabular-nums">
                  {countdown.text}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <OrderItemsSummary items={order.items} notes={order.notes} compact />
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="flex items-start gap-2.5 rounded-xl border border-hairline bg-fog px-4 py-3 text-xs font-medium text-[#595959]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-verdant-green" />
            <span>
              Pesanan otomatis diteruskan ke dashboard &amp; WhatsApp kasir. Anda juga akan dikabari
              lewat WhatsApp saat barang siap diambil.
            </span>
          </div>

          <button
            ref={viewOrdersBtnRef}
            type="button"
            onClick={onViewOrders}
            className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-graphite px-5 py-3 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal"
          >
            Lihat di Pesanan Saya
          </button>
        </div>
      </div>
    </div>
  );
}
