import { OrderItem } from '../../types/spiritgo';
import { formatRupiah } from '../../utils/formatters';

export function OrderItemsSummary({
  items,
  notes,
  compact = false,
}: {
  items: OrderItem[];
  notes?: string;
  compact?: boolean;
}) {
  const totalPcs = items.reduce((sum, item) => sum + item.qty, 0);

  if (items.length === 0) {
    return (
      <div className="rounded-xl bg-fog px-4 py-3 text-xs font-medium text-[#737373]">
        Rincian barang tidak tersedia.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-fog px-3.5 py-2.5">
        <div className="flex items-center justify-between border-b border-hairline pb-1.5 text-xs font-medium text-[#737373]">
          <span>Rincian pesanan</span>
          <span className="tabular-nums">
            {items.length} jenis · {totalPcs} pcs
          </span>
        </div>
        <ul className="divide-y divide-hairline">
          {items.map((item) => (
            <li
              key={item.id}
              className={`flex items-start justify-between gap-2 ${
                compact ? 'py-2 text-xs' : 'py-2.5 text-sm'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug text-graphite">
                  {item.nama_barang_snapshot}
                </p>
                <p className="mt-0.5 text-[11px] text-[#737373] tabular-nums">
                  {item.kategori_snapshot} · {item.qty} × {formatRupiah(item.harga_saat_pesan)}
                </p>
              </div>
              <span className="shrink-0 font-semibold text-graphite tabular-nums">
                {formatRupiah(item.harga_saat_pesan * item.qty)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {notes?.trim() && (
        <p className="rounded-lg border border-[#f5dca8] bg-paper-white px-3.5 py-2 text-xs text-[#595959]">
          <span className="font-semibold text-amber">Catatan:</span>{' '}
          <span className="font-medium text-graphite">{notes}</span>
        </p>
      )}
    </div>
  );
}
