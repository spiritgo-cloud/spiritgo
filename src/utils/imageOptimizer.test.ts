import { describe, expect, it, vi } from 'vitest';
import { Product } from '../types/spiritgo';
import {
  buildFixedProductImagePath,
  compressProductImage,
  computeResizedDimensions,
  extractProductCodeFromFileName,
  matchBulkPhotoFiles,
} from './imageOptimizer';

const mockRemoveBg = vi.fn(
  async (blob: Blob, _config?: unknown) => new Blob([blob], { type: 'image/png' }),
);
vi.mock('@imgly/background-removal', () => ({
  removeBackground: (blob: Blob, config: unknown) => mockRemoveBg(blob, config),
}));

describe('imageOptimizer', () => {
  it('computes proportional resized dimensions without upscaling small images', () => {
    expect(computeResizedDimensions(1600, 1200, 600)).toEqual({ width: 600, height: 450 });
    expect(computeResizedDimensions(900, 1800, 600)).toEqual({ width: 300, height: 600 });
    expect(computeResizedDimensions(400, 300, 600)).toEqual({ width: 400, height: 300 });
  });

  it('builds sanitized fixed storage path per product code to avoid orphan duplicates', () => {
    expect(buildFixedProductImagePath('8992761136017', 'webp')).toBe('8992761136017.webp');
    expect(buildFixedProductImagePath(' SMB/001 ', 'jpg')).toBe('SMB_001.jpg');
  });

  it('matches bulk photo filenames against product kode_barang case-insensitively', () => {
    const mk = (kode_barang: string, nama_barang: string): Product => ({
      kode_barang,
      category_id: 'cat-1',
      nama_barang,
      deskripsi: '',
      harga_satuan: 10000,
      stok_tersedia: 5,
      image_url: '',
      is_active: true,
      updated_at: '',
    });

    const products = [mk('8992761136017', 'Minyak 2L'), mk('SMB-002', 'Beras 5kg')];
    const f1 = new File(['a'], '8992761136017.jpg', { type: 'image/jpeg' });
    const f2 = new File(['b'], 'smb-002.PNG', { type: 'image/png' });
    const f3 = new File(['c'], 'TIDAK-ADA.webp', { type: 'image/webp' });

    expect(extractProductCodeFromFileName('8992761136017.jpg')).toBe('8992761136017');

    const res = matchBulkPhotoFiles([f1, f2, f3], products);
    expect(res.matched).toHaveLength(2);
    expect(res.matched.map((m) => m.product.kode_barang)).toEqual(['8992761136017', 'SMB-002']);
    expect(res.unmatched).toHaveLength(1);
    expect(res.unmatched[0].extractedCode).toBe('TIDAK-ADA');

    const svgFile = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'SMB-002.svg', {
      type: 'image/svg+xml',
    });
    const svgFiltered = matchBulkPhotoFiles([svgFile], products);
    expect(svgFiltered.matched).toHaveLength(0);
    expect(svgFiltered.unmatched).toHaveLength(0);
  });

  it('invokes lazy background removal only when removeBackground option is enabled', async () => {
    const file = new File(['raw'], 'SMB-001.jpg', { type: 'image/jpeg' });
    await compressProductImage(file, { removeBackground: false });
    expect(mockRemoveBg).not.toHaveBeenCalled();

    await compressProductImage(file, { removeBackground: true });
    expect(mockRemoveBg).toHaveBeenCalledTimes(1);
    expect(mockRemoveBg).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        model: 'isnet_quint8',
        output: { format: 'image/png' },
      }),
    );

    const badFile = new File(['abc'], 'notes.txt', { type: 'text/plain' });
    await expect(compressProductImage(badFile)).rejects.toThrow(/bukan gambar/i);
  });

  it('rejects SVG uploads, empty files, and files exceeding 10 MB', async () => {
    const svgExtFile = new File(['<svg><script>alert(1)</script></svg>'], 'SMB-001.svg', {
      type: 'image/svg+xml',
    });
    await expect(compressProductImage(svgExtFile)).rejects.toThrow(/SVG|bukan gambar/i);

    const spoofedMimeFile = new File(['<svg/>'], 'SMB-001.png', { type: 'image/svg+xml' });
    await expect(compressProductImage(spoofedMimeFile)).rejects.toThrow(/SVG|bukan gambar/i);

    const emptyFile = new File([], 'SMB-001.jpg', { type: 'image/jpeg' });
    await expect(compressProductImage(emptyFile)).rejects.toThrow(/kosong/i);

    const oversizedFile = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.png', {
      type: 'image/png',
    });
    await expect(compressProductImage(oversizedFile)).rejects.toThrow(/10 MB/i);
  });
});
