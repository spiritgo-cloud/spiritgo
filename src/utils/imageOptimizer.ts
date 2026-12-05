import { Product } from '../types/spiritgo';

export interface CompressedImageResult {
  blob: Blob;
  ext: 'webp' | 'jpg' | 'png';
  mimeType: string;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024;

function isAllowedRasterImageFile(file: File): boolean {
  const normalizedMime = file.type.trim().toLowerCase();
  if (/\.svg$/i.test(file.name.trim()) || normalizedMime.includes('svg')) {
    return false;
  }
  return normalizedMime.startsWith('image/') || IMAGE_EXT_REGEX.test(file.name);
}

/** Menghitung dimensi baru secara proporsional tanpa memperbesar gambar kecil. */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = 600,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxDimension, height: maxDimension };
  const largest = Math.max(width, height);
  if (largest <= maxDimension) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Nama path tetap per kode_barang agar ganti foto menimpa file lama (hemat kuota 1 GB Free Plan). */
export function buildFixedProductImagePath(
  kodeBarang: string,
  ext: 'webp' | 'jpg' | 'png' = 'webp',
): string {
  const safeCode = kodeBarang.trim().replace(/[^A-Za-z0-9_-]/g, '_') || 'product';
  return `${safeCode}.${ext}`;
}

/** Mengambil kode barang dari nama file foto (misal "8992761136017.jpg" -> "8992761136017"). */
export function extractProductCodeFromFileName(fileName: string): string {
  return fileName.trim().replace(IMAGE_EXT_REGEX, '').trim();
}

export interface BulkPhotoMatchResult {
  matched: Array<{ file: File; product: Product }>;
  unmatched: Array<{ file: File; extractedCode: string }>;
}

/** Mencocokkan banyak file foto sekaligus dengan katalog produk berdasarkan nama file = kode_barang. */
export function matchBulkPhotoFiles(files: File[], products: Product[]): BulkPhotoMatchResult {
  const productByCode = new Map(products.map((p) => [p.kode_barang.trim().toLowerCase(), p]));
  const matched: Array<{ file: File; product: Product }> = [];
  const unmatched: Array<{ file: File; extractedCode: string }> = [];

  for (const file of files) {
    if (!isAllowedRasterImageFile(file)) continue;

    const extractedCode = extractProductCodeFromFileName(file.name);
    const prod = productByCode.get(extractedCode.toLowerCase());
    if (prod) {
      matched.push({ file, product: prod });
    } else {
      unmatched.push({ file, extractedCode });
    }
  }

  return { matched, unmatched };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/** Menghapus background foto langsung di browser menggunakan model AI ringan (lazy-loaded). */
export async function removeImageBackground(file: Blob): Promise<Blob> {
  const { removeBackground } = await import('@imgly/background-removal');
  return removeBackground(file, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
  });
}

/**
 * Mengompres & mengecilkan foto di browser (maks 600x600 px, target <= 80 KB WebP/JPEG)
 * agar hemat kuota Storage & Bandwidth Supabase Free Plan.
 * Jika `removeBackground: true`, latar foto dibersihkan lebih dulu menjadi putih bersih (#ffffff).
 */
export async function compressProductImage(
  file: File,
  options: { maxDimension?: number; maxBytes?: number; removeBackground?: boolean } = {},
): Promise<CompressedImageResult> {
  const maxDimension = options.maxDimension ?? 600;
  const maxBytes = options.maxBytes ?? 80 * 1024;

  if (!isAllowedRasterImageFile(file)) {
    throw new Error(`File "${file.name}" bukan gambar raster yang valid (SVG tidak diizinkan).`);
  }
  if (file.size <= 0) {
    throw new Error(`File "${file.name}" kosong.`);
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`Ukuran foto "${file.name}" melebihi batas maksimal 10 MB.`);
  }

  const workingBlob: Blob = options.removeBackground ? await removeImageBackground(file) : file;

  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return {
      blob: workingBlob,
      ext: workingBlob.type === 'image/png' ? 'png' : 'jpg',
      mimeType: workingBlob.type || 'image/jpeg',
    };
  }

  const objectUrl = URL.createObjectURL(workingBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Gagal memproses gambar "${file.name}".`));
      el.src = objectUrl;
    });

    const target = computeResizedDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension,
    );
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(`Browser gagal memproses gambar "${file.name}".`);
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(img, 0, 0, target.width, target.height);

    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      let bestBlob: Blob | null = null;
      for (const quality of [0.82, 0.72, 0.6, 0.48]) {
        const candidate = await canvasToBlob(canvas, mime, quality);
        if (
          !candidate ||
          (mime === 'image/webp' && candidate.type && candidate.type !== 'image/webp')
        ) {
          bestBlob = null;
          break;
        }
        bestBlob = candidate;
        if (candidate.size <= maxBytes) {
          return {
            blob: candidate,
            ext: mime === 'image/webp' ? 'webp' : 'jpg',
            mimeType: mime,
          };
        }
      }
      if (bestBlob) {
        return {
          blob: bestBlob,
          ext: mime === 'image/webp' ? 'webp' : 'jpg',
          mimeType: mime,
        };
      }
    }

    throw new Error(`Gagal mengompres gambar "${file.name}" di browser.`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
