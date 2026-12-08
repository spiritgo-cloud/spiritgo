import { ArrowRight, ShoppingBag } from 'lucide-react';
import { MiniCartCheckoutSummary } from '../../utils/cartMotion';
import { formatRupiah } from '../../utils/formatters';

export function MiniCartBar({
  summary,
  bumpTick,
  variant = 'web',
  onOpenCart,
}: {
  summary: MiniCartCheckoutSummary;
  bumpTick: number;
  variant?: 'web' | 'android';
  onOpenCart: () => void;
}) {
  if (!summary.visible) return null;

  const isAndroid = variant === 'android';
  const regionLabel = isAndroid ? 'Ringkasan keranjang HP' : 'Ringkasan keranjang belanja';
  const ctaClass =
    summary.statusTone === 'ready'
      ? 'bg-ember-orange text-paper-white hover:bg-signal-red-orange'
      : 'bg-paper-white text-graphite hover:bg-fog';

  return (
    <section
      aria-label={regionLabel}
      className={isAndroid ? 'px-3 pb-2' : 'sticky bottom-[74px] z-20 mt-4 md:bottom-4'}
    >
      <div
        className={`flex items-center justify-between gap-3 rounded-xl border border-hairline bg-graphite text-paper-white spirit-bar-up ${
          isAndroid ? 'px-3 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div
          key={bumpTick}
          className={`flex min-w-0 items-center gap-2.5 ${bumpTick > 0 ? 'spirit-bar-bump' : ''}`}
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-ember-orange text-paper-white ${
              isAndroid ? 'h-8 w-8' : 'h-9 w-9'
            }`}
          >
            <ShoppingBag className={isAndroid ? 'h-4 w-4' : 'h-4 w-4'} />
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold tabular-nums sm:text-sm">
              <span>{summary.cartCount} barang</span>
              <span aria-hidden="true" className="text-[#a3a3a3]">
                ·
              </span>
              <span className="text-paper-white">{formatRupiah(summary.cartTotal)}</span>
            </div>
            <p
              className={`truncate text-xs ${
                summary.statusTone === 'ready'
                  ? 'text-[#d4d4d4]'
                  : summary.statusTone === 'warning'
                    ? 'text-[#fcd34d]'
                    : 'text-[#fda4af]'
              }`}
            >
              {summary.detailText}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCart}
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold transition-[transform,colors] duration-150 active:scale-95 ${ctaClass} ${
            isAndroid
              ? 'min-h-[38px] px-3 py-1.5 text-xs'
              : 'min-h-[42px] px-4 py-2 text-xs sm:text-sm'
          }`}
        >
          <span>{summary.ctaLabel}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" />
        </button>
      </div>
    </section>
  );
}
