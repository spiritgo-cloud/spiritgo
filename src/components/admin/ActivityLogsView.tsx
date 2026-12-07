import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { ActivityLogCategory } from '../../types/spiritgo';
import { formatDateTimeFullWita } from '../../utils/formatters';
import { getRoleLabel } from '../../utils/permissions';
import { TwoToneHeading } from '../common/BrandMark';

const CATEGORY_LABELS: Record<ActivityLogCategory, string> = {
  SETTINGS: 'Pengaturan',
  PRODUCT: 'Produk & POS',
  CATEGORY: 'Kategori',
  MEMBER: 'Data Anggota',
};

const CATEGORY_PILL_CLASSES: Record<ActivityLogCategory, string> = {
  SETTINGS: 'bg-[#fff6e5] text-amber',
  PRODUCT: 'bg-[#fff1eb] text-ember-orange',
  CATEGORY: 'bg-fog text-graphite',
  MEMBER: 'bg-[#eaf9ef] text-verdant-green',
};

export function ActivityLogsView() {
  const { activityLogs } = useSpiritGo();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ActivityLogCategory>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'admin' | 'kasir'>('ALL');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (categoryFilter !== 'ALL' && log.category !== categoryFilter) return false;
      if (roleFilter !== 'ALL' && log.actor_role !== roleFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actor_name.toLowerCase().includes(q) ||
        log.actor_nik.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target_id.toLowerCase().includes(q)
      );
    });
  }, [activityLogs, categoryFilter, roleFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <TwoToneHeading
            accent="Log"
            rest="Aktivitas"
            accentTone="orange"
            as="h1"
            className="text-[28px]"
          />
          <p className="mt-1 text-sm text-[#595959]">
            Rekam perubahan pengaturan toko, katalog produk, kategori, stok POS, dan data anggota
            oleh Admin maupun Kasir.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite tabular-nums sm:self-center">
          <History className="h-4 w-4 text-[#595959]" />
          <span>{filteredLogs.length} catatan</span>
        </span>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <input
            type="search"
            aria-label="Cari aktivitas di log"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pelaku, no. anggota, kode barang, atau deskripsi aktivitas"
            className="min-h-[40px] w-full rounded-lg border border-hairline bg-fog pl-10 pr-3 text-sm text-graphite focus:border-ember-orange focus:bg-paper-white"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:shrink-0 lg:items-center">
          <select
            aria-label="Filter kategori log"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ActivityLogCategory)}
            className="min-h-[40px] rounded-lg border border-hairline bg-fog px-3 text-xs font-semibold text-graphite sm:text-sm"
          >
            <option value="ALL">Semua Aktivitas</option>
            <option value="SETTINGS">Pengaturan</option>
            <option value="PRODUCT">Produk &amp; POS</option>
            <option value="CATEGORY">Kategori</option>
            <option value="MEMBER">Data Anggota</option>
          </select>
          <select
            aria-label="Filter peran pelaku log"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | 'admin' | 'kasir')}
            className="min-h-[40px] rounded-lg border border-hairline bg-fog px-3 text-xs font-semibold text-graphite sm:text-sm"
          >
            <option value="ALL">Admin &amp; Kasir</option>
            <option value="admin">Hanya Admin</option>
            <option value="kasir">Hanya Kasir</option>
          </select>
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-fog px-6 py-12 text-center">
          <History className="mx-auto h-7 w-7 text-[#737373]" />
          <p className="mt-2 text-sm font-semibold text-graphite">
            Belum ada catatan aktivitas yang cocok
          </p>
          <p className="mt-1 text-xs text-[#595959]">
            Perubahan pengaturan toko, katalog produk, kategori, dan data anggota akan tercatat di
            sini secara otomatis.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-hairline bg-paper-white p-4">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs font-semibold text-[#737373]">
                <th className="py-2.5 pr-3">Waktu (WITA)</th>
                <th className="py-2.5 pr-3">Pelaku</th>
                <th className="py-2.5 pr-3">Peran</th>
                <th className="py-2.5 pr-3">Area</th>
                <th className="py-2.5">Aktivitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-fog/50">
                  <td className="whitespace-nowrap py-3 pr-3 text-xs font-medium text-[#595959] tabular-nums">
                    {formatDateTimeFullWita(log.created_at)}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="text-xs font-semibold text-graphite">{log.actor_name}</div>
                    <div className="text-xs font-medium text-[#737373] tabular-nums">
                      No. Anggota {log.actor_nik}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`inline-flex rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
                        log.actor_role === 'admin'
                          ? 'bg-[#fff1eb] text-ember-orange'
                          : 'bg-[#eaf9ef] text-verdant-green'
                      }`}
                    >
                      {getRoleLabel(log.actor_role)}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`inline-flex rounded-lg px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_PILL_CLASSES[log.category]}`}
                    >
                      {CATEGORY_LABELS[log.category]}
                    </span>
                  </td>
                  <td className="py-3 text-xs font-medium leading-relaxed text-graphite">
                    {log.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
