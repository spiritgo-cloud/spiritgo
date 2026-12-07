import { Category } from '../types/spiritgo';

export interface OfficialCategoryDefinition {
  id: string;
  nama_kategori: string;
  icon_name: string;
  accent_color: string;
  urutan: number;
}

export const CURATED_ACCENT_COLORS = [
  '#ff5406',
  '#00b33f',
  '#0284c7',
  '#00a9dd',
  '#5856de',
  '#7c3aed',
  '#bd4be5',
  '#db2777',
  '#e11d48',
  '#0d9488',
  '#945300',
  '#c2410c',
] as const;

export const MEMBER_NAV_ICON_COLORS = {
  home: '#ff5406',
  cart: '#00b33f',
  orders: '#0284c7',
  profile: '#5856de',
  adminSwitch: '#7c3aed',
} as const;

export const ADMIN_NAV_ICON_COLORS = {
  orders: '#ff5406',
  memberView: '#00b33f',
  catalog: '#0284c7',
  members: '#5856de',
  logs: '#0d9488',
  settings: '#945300',
  logout: '#e11d48',
} as const;

export const ALL_PRODUCTS_ICON_COLOR = '#5856de' as const;
const LEGACY_NEUTRAL_HEXES = new Set(['#6b7280', '#595959', '#737373', '#2f2f2f', '#ffffff']);

export function resolveCategoryIconColor(accentColor?: string | null): string {
  const normalized = accentColor?.trim().toLowerCase() ?? '';
  if (!normalized || LEGACY_NEUTRAL_HEXES.has(normalized)) {
    return '#bd4be5';
  }
  return accentColor!.trim();
}

export const OFFICIAL_POS_CATEGORIES: readonly OfficialCategoryDefinition[] = [
  {
    id: 'cat-sembako',
    nama_kategori: 'Sembako & Bumbu',
    icon_name: 'Wheat',
    accent_color: '#ff5406',
    urutan: 1,
  },
  {
    id: 'cat-susu-kopi',
    nama_kategori: 'Susu, Kopi & Sirup',
    icon_name: 'Coffee',
    accent_color: '#78350f',
    urutan: 2,
  },
  {
    id: 'cat-mie',
    nama_kategori: 'Mie Instan & Bihun',
    icon_name: 'Utensils',
    accent_color: '#ea580c',
    urutan: 3,
  },
  {
    id: 'cat-kebersihan',
    nama_kategori: 'Kebersihan & Cuci Rumah Tangga',
    icon_name: 'Sparkles',
    accent_color: '#00a9dd',
    urutan: 4,
  },
  {
    id: 'cat-tubuh',
    nama_kategori: 'Perawatan Tubuh & Rambut',
    icon_name: 'Droplets',
    accent_color: '#0d9488',
    urutan: 5,
  },
  {
    id: 'cat-wajah',
    nama_kategori: 'Perawatan Wajah & Kosmetik',
    icon_name: 'Smile',
    accent_color: '#db2777',
    urutan: 6,
  },
  {
    id: 'cat-atk',
    nama_kategori: 'Alat Tulis & Kemasan (ATK)',
    icon_name: 'PenTool',
    accent_color: '#5856de',
    urutan: 7,
  },
  {
    id: 'cat-mainan',
    nama_kategori: 'Mainan & Hobby',
    icon_name: 'Gamepad2',
    accent_color: '#7c3aed',
    urutan: 8,
  },
  {
    id: 'cat-makanan-ringan',
    nama_kategori: 'Makanan & Minuman Ringan',
    icon_name: 'Cookie',
    accent_color: '#00b33f',
    urutan: 9,
  },
  {
    id: 'cat-kaleng',
    nama_kategori: 'Makanan Kaleng',
    icon_name: 'Package',
    accent_color: '#b45309',
    urutan: 10,
  },
  {
    id: 'cat-minuman',
    nama_kategori: 'Minuman Kemasan & Seduh',
    icon_name: 'CupSoda',
    accent_color: '#059669',
    urutan: 11,
  },
  {
    id: 'cat-obat',
    nama_kategori: 'Obat-Obatan & Kesehatan',
    icon_name: 'HeartPulse',
    accent_color: '#e11d48',
    urutan: 12,
  },
  {
    id: 'cat-bayi',
    nama_kategori: 'Perlengkapan Bayi & Anak',
    icon_name: 'Baby',
    accent_color: '#ec4899',
    urutan: 13,
  },
  {
    id: 'cat-rokok',
    nama_kategori: 'Rokok & Korek Api',
    icon_name: 'Flame',
    accent_color: '#945300',
    urutan: 14,
  },
  {
    id: 'cat-saus',
    nama_kategori: 'Saus & Kecap',
    icon_name: 'Utensils',
    accent_color: '#c2410c',
    urutan: 15,
  },
  {
    id: 'cat-tisu',
    nama_kategori: 'Tisu & Keperluan Rumah Tangga',
    icon_name: 'Home',
    accent_color: '#0284c7',
    urutan: 16,
  },
  {
    id: 'cat-lainnya',
    nama_kategori: 'Lainnya',
    icon_name: 'Layers',
    accent_color: '#bd4be5',
    urutan: 17,
  },
];

export function createOfficialCategories(): Category[] {
  return OFFICIAL_POS_CATEGORIES.map((c) => ({ ...c }));
}

export function getOfficialCategoryMeta(
  namaKategori: string,
): OfficialCategoryDefinition | undefined {
  const normalized = namaKategori.trim().toLowerCase();
  return OFFICIAL_POS_CATEGORIES.find((c) => c.nama_kategori.toLowerCase() === normalized);
}

/**
 * Upgrade urutan kategori dari susunan alfabetis lama (005: ATK #1, Sembako #14)
 * ke prioritas baru (6 kebutuhan pokok & harian teratas) tanpa menimpa urutan custom admin.
 */
export function upgradeLegacyCategoryOrder<T extends Pick<Category, 'nama_kategori' | 'urutan'>>(
  categories: readonly T[],
): { categories: T[]; changed: boolean } {
  const byName = new Map(categories.map((c) => [c.nama_kategori.trim().toLowerCase(), c]));
  const oldAtk = byName.get('alat tulis & kemasan (atk)');
  const oldSembako = byName.get('sembako & bumbu');

  if (oldAtk?.urutan !== 1 || oldSembako?.urutan !== 14) {
    return { categories: [...categories], changed: false };
  }

  const upgraded = categories
    .map((cat) => {
      const meta = getOfficialCategoryMeta(cat.nama_kategori);
      return meta ? { ...cat, urutan: meta.urutan } : { ...cat };
    })
    .sort((a, b) => a.urutan - b.urutan || a.nama_kategori.localeCompare(b.nama_kategori));

  return { categories: upgraded, changed: true };
}
