// Pemetaan gambar produk sementara berdasarkan kode POS dan kata kunci jenis barang
// agar katalog koperasi langsung rapi sebelum admin mengunggah foto asli.

const CODE_IMAGE_MAP: Record<string, string> = {
  'SMB-001': '/images/products/smb-001-minyak.jpg',
  'SMB-002': '/images/products/smb-002-beras.jpg',
  'SMB-003': '/images/products/smb-003-gula.svg',
  'SMB-004': '/images/products/smb-004-mie.svg',
  'SMB-005': '/images/products/smb-005-telur.svg',
  'SBK-001': '/images/products/sbk-001-sabun.svg',
  'SBK-002': '/images/products/sbk-002-detergen.jpg',
  'SBK-003': '/images/products/sbk-003-pasta-gigi.svg',
  'RKK-001': '/images/products/rkk-001-rokok-surya.svg',
  'RKK-002': '/images/products/rkk-002-rokok-mild.svg',
  'MNM-001': '/images/products/mnm-001-kopi.svg',
  'MNM-002': '/images/products/mnm-002-teh.svg',
  'MNM-003': '/images/products/mnm-003-biskuit.svg',
  'ATK-001': '/images/products/atk-001-pulpen.svg',
};

const KEYWORD_IMAGE_RULES: Array<{ keywords: string[]; path: string }> = [
  { keywords: ['minyak', 'goreng', 'bimoli', 'tropical', 'sunco'], path: '/images/products/smb-001-minyak.jpg' },
  { keywords: ['beras', 'ramos', 'pandan wangi'], path: '/images/products/smb-002-beras.jpg' },
  { keywords: ['gula', 'gulaku', 'pasir'], path: '/images/products/smb-003-gula.svg' },
  { keywords: ['mie', 'indomie', 'sarimi', 'sedaap'], path: '/images/products/smb-004-mie.svg' },
  { keywords: ['telur', 'telor'], path: '/images/products/smb-005-telur.svg' },
  { keywords: ['sabun', 'lifebuoy', 'lux', 'nuvo', 'sampo', 'shampoo'], path: '/images/products/sbk-001-sabun.svg' },
  { keywords: ['detergen', 'deterjen', 'rinso', 'daia', 'soklin', 'attack'], path: '/images/products/sbk-002-detergen.jpg' },
  { keywords: ['pasta gigi', 'odol', 'pepsodent', 'ciptadent', 'sikat'], path: '/images/products/sbk-003-pasta-gigi.svg' },
  { keywords: ['mild', 'esse', 'menthol'], path: '/images/products/rkk-002-rokok-mild.svg' },
  { keywords: ['rokok', 'surya', 'gudang garam', 'djarum', 'kretek'], path: '/images/products/rkk-001-rokok-surya.svg' },
  { keywords: ['kopi', 'kapal api', 'nescafe', 'abc'], path: '/images/products/mnm-001-kopi.svg' },
  { keywords: ['teh', 'air mineral', 'aqua', 'le minerale', 'minuman'], path: '/images/products/mnm-002-teh.svg' },
  { keywords: ['biskuit', 'roma', 'snack', 'wafer', 'roti', 'makanan ringan'], path: '/images/products/mnm-003-biskuit.svg' },
  { keywords: ['pulpen', 'pena', 'spidol', 'pensil', 'buku', 'atk'], path: '/images/products/atk-001-pulpen.svg' },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function resolveProductArtPath(kodeBarang: string, namaBarang: string): string | null {
  const byCode = CODE_IMAGE_MAP[kodeBarang.trim().toUpperCase()];
  if (byCode) return byCode;

  const lowerName = namaBarang.toLowerCase();
  for (const rule of KEYWORD_IMAGE_RULES) {
    if (rule.keywords.some((kw) => lowerName.includes(kw))) {
      return rule.path;
    }
  }
  return null;
}

export function createProductIllustration(
  kodeBarang: string,
  namaBarang: string,
  accentColor: string = '#ff5406',
): string {
  const matched = resolveProductArtPath(kodeBarang, namaBarang);
  if (matched) return matched;

  // Fallback paket vektor bersih untuk barang baru yang belum dikenali kata kuncinya
  const safeAccent = escapeXml(accentColor);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
    <rect width="400" height="400" fill="#f5f5f5"/>
    <ellipse cx="200" cy="322" rx="108" ry="14" fill="#e2e2e2"/>
    <polygon points="104,154 200,112 296,154 200,196" fill="#ffffff" stroke="#dcdcdc" stroke-width="2"/>
    <polygon points="104,154 200,196 200,312 104,268" fill="#ffffff" stroke="#dcdcdc" stroke-width="2"/>
    <polygon points="200,196 296,154 296,268 200,312" fill="#ececec" stroke="#dcdcdc" stroke-width="2"/>
    <polygon points="146,136 242,178 258,171 162,129" fill="${safeAccent}" fill-opacity="0.85"/>
    <rect x="120" y="216" width="60" height="22" rx="11" fill="${safeAccent}"/>
    <text x="150" y="231" text-anchor="middle" font-family="monospace" font-size="10" font-weight="700" fill="#ffffff">${escapeXml(kodeBarang.slice(0, 8))}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_PRODUCT_IMAGE_URL = '/images/product-default.png';

export function getProductImageUrl(
  product: { kode_barang: string; nama_barang: string; image_url?: string },
  _accentColor: string = '#ff5406',
): string {
  if (product.image_url && product.image_url.trim().length > 0) {
    return product.image_url;
  }
  return DEFAULT_PRODUCT_IMAGE_URL;
}

