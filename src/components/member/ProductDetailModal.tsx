import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, ShoppingCart, X } from 'lucide-react';
import { Category, Product, StockDisplayMode } from '../../types/spiritgo';
import {
  formatRupiah,
  getProductDetailDescription,
  getProductPriceDropMeta,
  getStockStatusMeta,
} from '../../utils/formatters';
import { getProductImageUrl } from '../../utils/productArt';

export function ProductDetailModal({
  product,
  category,
  storeName,
  lowStockThreshold,
  stockDisplayMode,
  minPromoDiscountPercent,
  onClose,
  onAddToCart,
}: {
  product: Product;
  category?: Category;
  storeName?: string;
  lowStockThreshold?: number;
  stockDisplayMode?: StockDisplayMode;
  minPromoDiscountPercent?: number;
  onClose: () => void;
  onAddToCart: (kodeBarang: string, qty: number, triggerEl?: HTMLElement | null) => void;
}) {
  const [qty, setQty] = useState(1);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const stockMeta = getStockStatusMeta(product.stok_tersedia, {
    lowStockThreshold,
    displayMode: stockDisplayMode,
  });
  const priceDropMeta = getProductPriceDropMeta(product, minPromoDiscountPercent);

  useEffect(() => {
    closeBtnRef.current?.focus();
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
      aria-labelledby="product-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-t-2xl border border-hairline bg-paper-white sm:rounded-2xl spirit-modal-in">
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <span className="rounded-lg bg-fog px-3 py-1 text-xs font-semibold text-graphite tabular-nums">
            {category?.nama_kategori ?? 'Umum'} · {product.kode_barang}
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup detail produk"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-fog text-graphite transition-colors hover:bg-[#ececec]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[82vh] overflow-y-auto p-6">
          <div className="mx-auto aspect-square max-w-[260px] overflow-hidden rounded-xl bg-fog p-3">
            <img
              src={getProductImageUrl(product, category?.accent_color)}
              alt={product.nama_barang}
              className={`h-full w-full rounded-lg object-cover transition-[transform,opacity] ${
                product.stok_tersedia <= 0 ? 'grayscale opacity-75' : ''
              }`}
            />
          </div>

          <div className="mt-5 space-y-2">
            <h2
              id="product-detail-title"
              className="text-[22px] font-semibold leading-snug text-graphite"
            >
              {product.nama_barang}
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[24px] font-semibold text-graphite tabular-nums">
                  {formatRupiah(product.harga_satuan)}
                </span>
                {priceDropMeta.hasPriceDrop && priceDropMeta.previousPrice !== null && (
                  <>
                    <span className="text-sm font-medium text-[#737373] line-through tabular-nums">
                      {formatRupiah(priceDropMeta.previousPrice)}
                    </span>
                    <span className="rounded-lg bg-[#fff1eb] px-2.5 py-1 text-xs font-semibold text-ember-orange tabular-nums">
                      {priceDropMeta.badgeLabel}
                    </span>
                  </>
                )}
              </div>
              <span
                className={`rounded-lg bg-fog px-3.5 py-1.5 text-xs font-semibold tabular-nums ${stockMeta.colorClass}`}
              >
                {stockMeta.detailLabel}
              </span>
            </div>
            <p className="pt-1 text-sm leading-relaxed text-[#595959]">
              {getProductDetailDescription(product, 'web', storeName)}
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center justify-between rounded-lg bg-fog px-2 py-1.5 sm:w-40">
              <button
                type="button"
                aria-label="Kurangi jumlah"
                disabled={qty <= 1}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-paper-white text-graphite transition-colors disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="px-3 text-base font-semibold text-graphite tabular-nums">{qty}</span>
              <button
                type="button"
                aria-label="Tambah jumlah"
                disabled={qty >= product.stok_tersedia}
                onClick={() => setQty((q) => Math.min(product.stok_tersedia, q + 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-paper-white text-graphite transition-colors disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!stockMeta.available}
              onClick={(e) => {
                onAddToCart(product.kode_barang, qty, e.currentTarget);
                onClose();
              }}
              className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-lg bg-graphite px-6 py-3.5 text-base font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-40"
            >
              <ShoppingCart className="h-5 w-5" />
              <span className="tabular-nums">
                {stockMeta.available
                  ? `Tambah · ${formatRupiah(product.harga_satuan * qty)}`
                  : 'Stok Habis'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
