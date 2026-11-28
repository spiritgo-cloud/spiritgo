import { Category, Product } from '../../types/spiritgo';
import { formatMonthlyOrderCode, formatRupiah } from '../../utils/formatters';
import { getProductImageUrl } from '../../utils/productArt';
import { BrandMark, TwoToneHeading } from '../common/BrandMark';
import { AndroidDeviceFrame } from './AndroidDeviceFrame';

export function AndroidShowcaseGallery({
  previewProducts,
  catMap,
}: {
  previewProducts: Product[];
  catMap: Map<string, Category>;
}) {
  const sampleMonthlyCode = formatMonthlyOrderCode(1);

  return (
    <div className="space-y-8">
      <div className="space-y-2 text-center">
        <TwoToneHeading
          accent="5 Layar Utama"
          rest="Versi Android SpiritGo"
          accentTone="orange"
          as="h1"
          className="text-3xl sm:text-4xl"
        />
        <p className="mx-auto max-w-2xl text-sm text-[#595959]">
          Tampilan paralel seluruh alur belanja karyawan di Android — siap direview bersama pengurus
          koperasi sebelum masuk tahap native Android.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {/* Frame 1: Login */}
        <div className="space-y-3 text-center">
          <AndroidDeviceFrame compact>
            <div className="space-y-4 p-4">
              <BrandMark compact subtitle="Koperasi Spirit" />
              <TwoToneHeading
                accent="Masuk"
                rest="Anggota Koperasi"
                accentTone="green"
                as="h3"
                className="text-left text-xl"
              />
              <div className="space-y-2.5 text-left">
                <div className="rounded-spirit bg-fog px-3.5 py-2.5 text-xs font-semibold">
                  NIK: 10293
                </div>
                <div className="rounded-spirit bg-fog px-3.5 py-2.5 text-xs font-semibold">
                  PIN: ••••••
                </div>
                <div className="rounded-spirit bg-graphite py-2.5 text-center text-xs font-bold text-paper-white">
                  Masuk ke SpiritGo
                </div>
              </div>
            </div>
          </AndroidDeviceFrame>
          <p className="text-sm font-bold text-graphite">1. Login Tertutup (NIK)</p>
        </div>

        {/* Frame 2: Katalog */}
        <div className="space-y-3 text-center">
          <AndroidDeviceFrame compact>
            <div className="space-y-3 p-3.5 text-left">
              <div className="rounded-spirit bg-fog px-3 py-2 text-[11px] text-[#737373]">
                Cari beras, minyak, sabun...
              </div>
              <div className="grid grid-cols-2 gap-2">
                {previewProducts.slice(0, 4).map((p) => (
                  <div key={p.kode_barang} className="rounded-[18px] border border-hairline p-2">
                    <img
                      src={getProductImageUrl(p, catMap.get(p.category_id)?.accent_color)}
                      alt={p.nama_barang}
                      className="aspect-square w-full rounded-[12px] bg-fog object-cover"
                    />
                    <p className="mt-1.5 line-clamp-1 text-[10px] font-bold">{p.nama_barang}</p>
                    <p className="text-[10px] font-extrabold text-ember-orange tabular-nums">
                      {formatRupiah(p.harga_satuan)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </AndroidDeviceFrame>
          <p className="text-sm font-bold text-graphite">2. Katalog Shopee-Style</p>
        </div>

        {/* Frame 3: Detail Produk */}
        <div className="space-y-3 text-center">
          <AndroidDeviceFrame compact>
            <div className="space-y-3 p-4 text-left">
              <span className="inline-block rounded-spirit bg-fog px-2.5 py-1 text-[10px] font-bold">
                Sembako · SMB-001
              </span>
              {previewProducts[0] && (
                <img
                  src={getProductImageUrl(
                    previewProducts[0],
                    catMap.get(previewProducts[0].category_id)?.accent_color,
                  )}
                  alt={previewProducts[0].nama_barang}
                  className="mx-auto aspect-square w-36 rounded-spirit bg-fog object-cover"
                />
              )}
              <div>
                <p className="text-sm font-extrabold text-graphite">
                  {previewProducts[0]?.nama_barang}
                </p>
                <p className="text-base font-extrabold text-ember-orange tabular-nums">
                  {formatRupiah(previewProducts[0]?.harga_satuan ?? 35000)}
                </p>
                <p className="text-[11px] font-bold text-verdant-green">Stok 18 tersedia</p>
              </div>
              <div className="rounded-spirit bg-graphite py-2.5 text-center text-xs font-bold text-paper-white">
                Tambah ke Keranjang
              </div>
            </div>
          </AndroidDeviceFrame>
          <p className="text-sm font-bold text-graphite">3. Detail Produk</p>
        </div>

        {/* Frame 4: Keranjang & Checkout */}
        <div className="space-y-3 text-center">
          <AndroidDeviceFrame compact>
            <div className="space-y-3 p-4 text-left">
              <p className="text-sm font-extrabold text-graphite">Keranjang Belanja</p>
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center justify-between rounded-[16px] border border-hairline p-2.5">
                  <span className="font-bold">Minyak Goreng 2L (2×)</span>
                  <span className="font-extrabold tabular-nums">Rp 70.000</span>
                </div>
                <div className="flex items-center justify-between rounded-[16px] border border-hairline p-2.5">
                  <span className="font-bold">Sabun Cair 450ml (1×)</span>
                  <span className="font-extrabold tabular-nums">Rp 22.000</span>
                </div>
              </div>
              <div className="rounded-spirit bg-fog p-3 text-xs">
                <div className="flex justify-between font-extrabold">
                  <span>Total Estimasi</span>
                  <span className="text-ember-orange tabular-nums">Rp 92.000</span>
                </div>
              </div>
              <div className="rounded-spirit bg-ember-orange py-2.5 text-center text-xs font-bold text-paper-white">
                Checkout Pesanan
              </div>
            </div>
          </AndroidDeviceFrame>
          <p className="text-sm font-bold text-graphite">4. Keranjang &amp; Checkout</p>
        </div>

        {/* Frame 5: Struk Bulanan & WA Kasir */}
        <div className="space-y-3 text-center">
          <AndroidDeviceFrame compact>
            <div className="space-y-3 p-4 text-left">
              <div className="rounded-spirit bg-fog p-4 text-center">
                <p className="text-[10px] font-bold uppercase text-[#595959]">Kode Pengambilan</p>
                <p className="text-2xl font-extrabold text-ember-orange tabular-nums">
                  {sampleMonthlyCode}
                </p>
                <span className="mt-1 inline-block rounded-spirit bg-[#eaf9ef] px-2.5 py-0.5 text-[10px] font-bold text-verdant-green">
                  Siap Diambil
                </span>
              </div>
              <div className="space-y-1 rounded-[18px] border border-hairline p-3 text-[11px]">
                <div className="flex justify-between font-semibold">
                  <span>Minyak Goreng 2L × 2</span>
                  <span className="tabular-nums">Rp 70.000</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Sabun Cair 450ml × 1</span>
                  <span className="tabular-nums">Rp 22.000</span>
                </div>
              </div>
              <div className="rounded-spirit bg-verdant-green py-2.5 text-center text-xs font-bold text-paper-white">
                Kirim Notif ke WA Kasir
              </div>
            </div>
          </AndroidDeviceFrame>
          <p className="text-sm font-bold text-graphite">5. Struk Digital &amp; WA Kasir</p>
        </div>
      </div>
    </div>
  );
}
