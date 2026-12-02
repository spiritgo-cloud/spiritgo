import { describe, expect, it } from 'vitest';
import {
  createProductIllustration,
  DEFAULT_PRODUCT_IMAGE_URL,
  getProductImageUrl,
  resolveProductArtPath,
} from './productArt';

describe('productArt', () => {
  it('resolves every catalog SKU and product type keyword to an image asset path', () => {
    const samples: Array<[string, string, string]> = [
      ['SMB-001', 'Minyak Goreng Bimoli 2L', '/images/products/smb-001-minyak.jpg'],
      ['SMB-002', 'Beras Ramos Premium 5kg', '/images/products/smb-002-beras.jpg'],
      ['SMB-003', 'Gula Pasir Gulaku 1kg', '/images/products/smb-003-gula.svg'],
      ['SMB-004', 'Indomie Goreng', '/images/products/smb-004-mie.svg'],
      ['SMB-005', 'Telur Ayam Negeri 1kg', '/images/products/smb-005-telur.svg'],
      ['SBK-001', 'Sabun Lifebuoy Cair', '/images/products/sbk-001-sabun.svg'],
      ['SBK-002', 'Detergen Rinso', '/images/products/sbk-002-detergen.jpg'],
      ['SBK-003', 'Pasta Gigi Pepsodent', '/images/products/sbk-003-pasta-gigi.svg'],
      ['RKK-001', 'Rokok Surya 12', '/images/products/rkk-001-rokok-surya.svg'],
      ['RKK-002', 'Sampoerna A Mild 16', '/images/products/rkk-002-rokok-mild.svg'],
      ['MNM-001', 'Kopi Kapal Api', '/images/products/mnm-001-kopi.svg'],
      ['MNM-002', 'Teh Pucuk Harum', '/images/products/mnm-002-teh.svg'],
      ['MNM-003', 'Biskuit Roma Kelapa', '/images/products/mnm-003-biskuit.svg'],
      ['ATK-001', 'Pulpen Standard AE7', '/images/products/atk-001-pulpen.svg'],
      ['NEW-777', 'Minyak Goreng Tropical 1L', '/images/products/smb-001-minyak.jpg'],
      ['NEW-888', 'Air Mineral Gelas', '/images/products/mnm-002-teh.svg'],
    ];

    for (const [code, name, expected] of samples) {
      expect(resolveProductArtPath(code, name)).toBe(expected);
    }
  });

  it('uses explicit image_url when available and falls back cleanly when empty', () => {
    expect(
      getProductImageUrl({
        kode_barang: 'SMB-001',
        nama_barang: 'Minyak Goreng',
        image_url: 'https://example.com/custom.jpg',
      }),
    ).toBe('https://example.com/custom.jpg');

    expect(
      getProductImageUrl({
        kode_barang: 'SMB-001',
        nama_barang: 'Minyak Goreng',
        image_url: '',
      }),
    ).toBe(DEFAULT_PRODUCT_IMAGE_URL);

    expect(
      getProductImageUrl({
        kode_barang: 'NEW-999',
        nama_barang: 'Produk Baru',
        image_url: '   ',
      }),
    ).toBe(DEFAULT_PRODUCT_IMAGE_URL);

    expect(
      getProductImageUrl({
        kode_barang: 'NEW-999',
        nama_barang: 'Produk Baru',
      }),
    ).toBe(DEFAULT_PRODUCT_IMAGE_URL);

    const fallback = createProductIllustration('X-001', 'Barang Khusus Koperasi', '#ff5406');
    expect(fallback.startsWith('data:image/svg+xml;utf8,')).toBe(true);
  });
});
