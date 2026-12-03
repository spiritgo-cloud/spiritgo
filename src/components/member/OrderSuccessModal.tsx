import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  MessageCircle,
  X,
} from 'lucide-react';
import { AppUser, Order, StoreSettings } from '../../types/spiritgo';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  canSendOrderWhatsApp,
  formatCountdown,
  formatRupiah,
  getOrderWaLockLabel,
} from '../../utils/formatters';
import { OrderItemsSummary } from '../common/OrderItemsSummary';

export function OrderSuccessModal({
  order,
  member,
  settings,
  otherUnsentCount = 0,
  onMarkWaSent,
  onClose,
  onViewOrders,
}: {
  order: Order;
  member: AppUser;
  settings: StoreSettings;
  otherUnsentCount?: number;
  onMarkWaSent?: (orderIds: string[]) => Promise<number> | void;
  onClose: () => void;
  onViewOrders: () => void;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const btnRef = useRef<HTMLAnchorElement>(null);

  const canSendWa = canSendOrderWhatsApp(order);
  const waMessage = buildWhatsAppOrderMessage(order, member, settings);
  const waUrl = buildWhatsAppUrl(settings.admin_wa_number, waMessage);
  const countdown = formatCountdown(order.expires_at);

  useEffect(() => {
    btnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-success-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-hairline bg-paper-white p-6 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eaf9ef] text-verdant-green">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h2 id="order-success-title" className="text-[20px] font-semibold text-graphite">
                Pesanan Berhasil Dicatat
              </h2>
              <p className="text-xs font-medium text-[#595959]">
                Tunjukkan kode ini saat mengambil barang di kasir koperasi.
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
          {canSendWa ? (
            <a
              ref={btnRef}
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (onMarkWaSent) void onMarkWaSent([order.id]);
                onClose();
              }}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-verdant-green px-6 py-3 text-base font-semibold text-paper-white transition-colors hover:opacity-95"
            >
              <MessageCircle className="h-5 w-5" />
              <span>Kirim Pesan Ke Kasir</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <div className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-fog px-5 py-3 text-center text-sm font-semibold text-[#595959] tabular-nums">
              <Lock className="h-4 w-4 shrink-0 text-verdant-green" />
              <span>{getOrderWaLockLabel(order)} • Tidak dikirim ulang</span>
            </div>
          )}

          {otherUnsentCount > 0 && (
            <p className="rounded-xl bg-fog px-4 py-2.5 text-center text-xs font-medium text-[#595959]">
              Ada{' '}
              <strong className="font-semibold text-graphite tabular-nums">
                {otherUnsentCount} pesanan sebelumnya
              </strong>{' '}
              yang belum dikirim WA. Buka{' '}
              <strong className="font-semibold text-graphite">Pesanan Saya</strong> untuk mengirim
              sekaligus dalam 1 pesan rapi.
            </p>
          )}

          <button
            type="button"
            onClick={onViewOrders}
            className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-graphite px-5 py-3 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal"
          >
            Lihat di Pesanan Saya
          </button>

          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="flex w-full items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#595959] transition-colors hover:text-graphite"
          >
            <span>Lihat Pratinjau Teks WhatsApp</span>
            {showPreview ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showPreview && (
            <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-xl border border-hairline bg-fog p-4 font-sans text-xs leading-relaxed text-graphite">
              {waMessage}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
