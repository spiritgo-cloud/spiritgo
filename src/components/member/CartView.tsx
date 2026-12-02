import { useMemo, useState } from 'react';
import { ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { Order } from '../../types/spiritgo';
import { formatRupiah, getUnsentWhatsAppOrders, validateCheckoutWindow } from '../../utils/formatters';
import { getProductImageUrl } from '../../utils/productArt';
import { TwoToneHeading } from '../common/BrandMark';
import { OrderSuccessModal } from './OrderSuccessModal';

export function CartView({
  onBackToCatalog,
  onOrderCreated,
}: {
  onBackToCatalog: () => void;
  onOrderCreated: () => void;
}) {
  const {
    user,
    cart,
    orders,
    products,
    categories,
    settings,
    cartTotal,
    updateCartQty,
    removeFromCart,
    clearCart,
    checkout,
    markOrdersWaSent,
    notify,
  } = useSpiritGo();

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [windowNotice, setWindowNotice] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const checkoutWindow = validateCheckoutWindow(settings);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.kode_barang, p])),
    [products],
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const detailedItems = useMemo(
    () =>
      cart
        .map((item) => ({
          ...item,
          product: productMap.get(item.kode_barang),
        }))
        .filter((i) => Boolean(i.product)),
    [cart, productMap],
  );

  async function handleCheckout() {
    const windowCheck = validateCheckoutWindow(settings, Date.now());
    if (!windowCheck.allowed) {
      const msg = windowCheck.message || 'Layanan pre-order koperasi sedang ditutup.';
      setWindowNotice(msg);
      notify('error', msg);
      return;
    }
    setWindowNotice(null);
    setSubmitting(true);
    try {
      const order = await checkout(notes);
      setNotes('');
      setCreatedOrder(order);
    } catch (err) {
      const errMsg = (err as Error).message || 'Gagal melakukan checkout.';
      setWindowNotice(errMsg);
      notify('error', errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  if (detailedItems.length === 0 && !createdOrder) {
    return (
      <div className="rounded-spirit bg-fog px-6 py-12 text-center">
        <div className="mx-auto inline-block overflow-hidden rounded-spirit border border-hairline bg-paper-white p-2">
          <img
            src="/images/mascot/mascot-wave.jpg"
            alt="Maskot SpiritGo mengajak Anda memilih barang di katalog"
            width={482}
            height={536}
            loading="lazy"
            decoding="async"
            className="h-32 w-auto rounded-[20px] object-contain"
          />
        </div>
        <h2 className="mt-4 text-[22px] font-bold text-graphite">Keranjang Belanja Kosong</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#595959]">
          Pilih barang kebutuhan dari katalog koperasi. Stok baru akan dipotong dan dikunci setelah
          Anda menekan tombol Checkout.
        </p>
        <button
          type="button"
          onClick={onBackToCatalog}
          className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-spirit bg-graphite px-6 py-3 text-sm font-semibold text-paper-white hover:bg-charcoal"
        >
          <span>Jelajahi Katalog</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TwoToneHeading accent="Keranjang" rest="Belanja Anda" accentTone="orange" as="h1" className="text-[26px]" />
        {detailedItems.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="min-h-[40px] rounded-spirit bg-fog px-4 py-1.5 text-xs font-semibold text-alert-red hover:bg-[#ffecef]"
          >
            Kosongkan Keranjang
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          {detailedItems.map(({ kode_barang, qty, product }) => {
            if (!product) return null;
            const cat = categoryMap.get(product.category_id);
            return (
              <div
                key={kode_barang}
                className="flex items-center gap-3 rounded-spirit border border-hairline bg-paper-white p-3.5 sm:gap-4"
              >
                <img
                  src={getProductImageUrl(product, cat?.accent_color)}
                  alt={product.nama_barang}
                  className={`h-20 w-20 shrink-0 rounded-[18px] bg-fog object-cover transition-all ${
                    product.stok_tersedia <= 0 ? 'grayscale opacity-75' : ''
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-[#737373]">
                    {cat?.nama_kategori ?? 'Umum'}
                  </span>
                  <h3 className="truncate text-sm font-bold text-graphite sm:text-base">
                    {product.nama_barang}
                  </h3>
                  <p className="text-sm font-extrabold text-graphite tabular-nums">
                    {formatRupiah(product.harga_satuan)}
                  </p>
                  <p className="text-[11px] font-semibold text-[#737373] tabular-nums">
                    Sisa stok: {product.stok_tersedia}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <button
                    type="button"
                    aria-label={`Hapus ${product.nama_barang}`}
                    onClick={() => removeFromCart(kode_barang)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[#737373] hover:bg-[#ffecef] hover:text-alert-red"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <div className="flex items-center gap-1.5 rounded-full bg-fog p-1">
                    <button
                      type="button"
                      aria-label="Kurangi"
                      onClick={() => updateCartQty(kode_barang, qty - 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-paper-white text-graphite"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[22px] text-center text-xs font-extrabold tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Tambah"
                      disabled={qty >= product.stok_tersedia}
                      onClick={() => updateCartQty(kode_barang, qty + 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-paper-white disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="lg:col-span-5">
          <div className="rounded-spirit bg-fog p-6 space-y-5">
            <h2 className="text-lg font-bold text-graphite">Ringkasan Pre-Order</h2>

            <div>
              <label htmlFor="cart-notes" className="mb-2 block text-xs font-bold text-graphite">
                Catatan untuk Kasir (Opsional)
              </label>
              <textarea
                id="cart-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Tolong pisahkan plastik sabun & sembako"
                className="w-full rounded-spirit border border-hairline bg-paper-white px-4 py-3 text-sm text-graphite placeholder:text-[#737373] focus:border-ember-orange"
              />
            </div>

            <div className="space-y-2 border-t border-hairline pt-4 text-sm">
              <div className="flex justify-between text-[#595959]">
                <span>Jumlah Jenis Barang</span>
                <span className="font-bold text-graphite tabular-nums">{detailedItems.length} item</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-graphite">
                <span>Total Estimasi</span>
                <span className="text-ember-orange tabular-nums">{formatRupiah(cartTotal)}</span>
              </div>
            </div>

            <div className="space-y-1.5 rounded-[18px] bg-paper-white p-3.5 text-xs leading-relaxed text-[#595959]">
              <p>
                Pembayaran resmi tetap dicatat di POS Kasir saat Anda mengambil barang. Batas waktu
                pengambilan{' '}
                <strong className="text-graphite tabular-nums">
                  {settings.pickup_expiry_minutes} menit
                </strong>{' '}
                setelah checkout (atau saat tutup{' '}
                <strong className="text-graphite tabular-nums">
                  {checkoutWindow.closingHhmm} WITA
                </strong>
                ).
              </p>
              <p className="font-semibold text-graphite tabular-nums">
                Jadwal Checkout: {checkoutWindow.earliestHhmm}–{checkoutWindow.latestHhmm} WITA
                <span className="font-normal text-[#595959]">
                  {' '}
                  (buka {checkoutWindow.openingHhmm}–{checkoutWindow.closingHhmm} WITA)
                </span>
              </p>
            </div>

            {windowNotice && (
              <div
                role="alert"
                className="rounded-[18px] border border-[#f5c2c7] bg-[#ffecef] p-3.5 text-xs font-semibold leading-relaxed text-alert-red"
              >
                {windowNotice}
              </div>
            )}

            <button
              type="button"
              disabled={submitting || !settings.is_preorder_open || detailedItems.length === 0}
              onClick={() => void handleCheckout()}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-spirit bg-ember-orange px-6 py-3.5 text-base font-bold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-45"
            >
              <span>
                {!settings.is_preorder_open
                  ? 'Pre-Order Sedang Tutup'
                  : submitting
                    ? 'Memproses Pesanan...'
                    : 'Checkout Pesanan Sekarang'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </div>

      {createdOrder && user && (
        <OrderSuccessModal
          order={orders.find((o) => o.id === createdOrder.id) ?? createdOrder}
          member={user}
          settings={settings}
          otherUnsentCount={
            getUnsentWhatsAppOrders(orders).filter((o) => o.id !== createdOrder.id).length
          }
          onMarkWaSent={markOrdersWaSent}
          onClose={() => {
            setCreatedOrder(null);
            onOrderCreated();
          }}
          onViewOrders={() => {
            setCreatedOrder(null);
            onOrderCreated();
          }}
        />
      )}
    </div>
  );
}
