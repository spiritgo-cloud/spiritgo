import { describe, expect, it, vi } from 'vitest';
import { CartItem, Product, StoreSettings } from '../types/spiritgo';
import { evaluateMiniCartCheckoutState, triggerFlyToCart } from './cartMotion';
import { normalizeStoreSettings } from './formatters';

function buildProduct(overrides: Partial<Product> = {}): Product {
  return {
    kode_barang: 'SMB-001',
    category_id: 'cat-sembako',
    nama_barang: 'Minyak Goreng Bimoli 2L',
    deskripsi: 'Minyak goreng sawit',
    harga_satuan: 35000,
    stok_tersedia: 10,
    image_url: '',
    is_active: true,
    updated_at: '2026-11-28T08:00:00Z',
    ...overrides,
  };
}

function buildSettings(overrides: Partial<StoreSettings> = {}): StoreSettings {
  return {
    ...normalizeStoreSettings({
      opening_time: '08:00',
      closing_time: '17:00',
      checkout_start_time: '07:00',
      checkout_end_time: '16:30',
      is_preorder_open: true,
      operating_days: [0, 1, 2, 3, 4, 5, 6],
      pickup_location_note: 'Loket Koperasi',
    }),
    ...overrides,
  };
}

const OPEN_WITA_MS = Date.parse('2026-11-28T10:00:00+08:00');

describe('cartMotion helpers (Opsi A + D checkout synergy)', () => {
  it('hides mini-cart bar when cart is empty and shows ready checkout state when eligible', () => {
    const prod = buildProduct();
    const map = new Map([[prod.kode_barang, prod]]);
    const settings = buildSettings();

    const empty = evaluateMiniCartCheckoutState({
      cart: [],
      productsByCode: map,
      settings,
      activeMemberOrdersCount: 0,
      cartCount: 0,
      cartTotal: 0,
      nowMs: OPEN_WITA_MS,
    });
    expect(empty.visible).toBe(false);

    const ready = evaluateMiniCartCheckoutState({
      cart: [{ kode_barang: 'SMB-001', qty: 2 }],
      productsByCode: map,
      settings,
      activeMemberOrdersCount: 0,
      cartCount: 2,
      cartTotal: 70000,
      nowMs: OPEN_WITA_MS,
    });
    expect(ready).toMatchObject({
      visible: true,
      cartCount: 2,
      cartTotal: 70000,
      canCheckoutDirectly: true,
      statusTone: 'ready',
      ctaLabel: 'Lanjut Checkout',
    });
    expect(ready.detailText).toContain('Loket Koperasi');
  });

  it('stays synergistic with checkout limits: window closed, stock shortage, min order, and active limit', () => {
    const prod = buildProduct({ stok_tersedia: 3 });
    const map = new Map([[prod.kode_barang, prod]]);
    const cart: CartItem[] = [{ kode_barang: 'SMB-001', qty: 2 }];

    const closed = evaluateMiniCartCheckoutState({
      cart,
      productsByCode: map,
      settings: buildSettings({ is_preorder_open: false }),
      activeMemberOrdersCount: 0,
      cartCount: 2,
      cartTotal: 70000,
      nowMs: OPEN_WITA_MS,
    });
    expect(closed.canCheckoutDirectly).toBe(false);
    expect(closed.statusTone).toBe('blocked');
    expect(closed.ctaLabel).toBe('Lihat Keranjang');

    const beforeHours = evaluateMiniCartCheckoutState({
      cart,
      productsByCode: map,
      settings: buildSettings({ checkout_start_time: '09:00', checkout_end_time: '16:30' }),
      activeMemberOrdersCount: 0,
      cartCount: 2,
      cartTotal: 70000,
      nowMs: Date.parse('2026-11-28T07:30:00+08:00'),
    });
    expect(beforeHours.canCheckoutDirectly).toBe(false);
    expect(beforeHours.statusTone).toBe('blocked');
    expect(beforeHours.detailText).toContain('09:00');

    const overStock = evaluateMiniCartCheckoutState({
      cart: [{ kode_barang: 'SMB-001', qty: 5 }],
      productsByCode: map,
      settings: buildSettings(),
      activeMemberOrdersCount: 0,
      cartCount: 5,
      cartTotal: 175000,
      nowMs: OPEN_WITA_MS,
    });
    expect(overStock.canCheckoutDirectly).toBe(false);
    expect(overStock.statusTone).toBe('warning');
    expect(overStock.ctaLabel).toBe('Sesuaikan Stok');

    const belowMin = evaluateMiniCartCheckoutState({
      cart: [{ kode_barang: 'SMB-001', qty: 1 }],
      productsByCode: map,
      settings: buildSettings({ min_order_amount: 50000 }),
      activeMemberOrdersCount: 0,
      cartCount: 1,
      cartTotal: 35000,
      nowMs: OPEN_WITA_MS,
    });
    expect(belowMin.canCheckoutDirectly).toBe(false);
    expect(belowMin.statusTone).toBe('warning');
    expect(belowMin.detailText).toContain('15.000');

    const capped = evaluateMiniCartCheckoutState({
      cart,
      productsByCode: map,
      settings: buildSettings({ max_active_orders_per_member: 1 }),
      activeMemberOrdersCount: 1,
      cartCount: 2,
      cartTotal: 70000,
      nowMs: OPEN_WITA_MS,
    });
    expect(capped.canCheckoutDirectly).toBe(false);
    expect(capped.statusTone).toBe('blocked');
    expect(capped.detailText).toContain('Maks. 1');
  });

  it('triggers onArrive safely and marks target cart icon with wiggle class in JSDOM fallback', () => {
    const scope = document.createElement('div');
    const sourceBtn = document.createElement('button');
    const cartIcon = document.createElement('svg');
    cartIcon.setAttribute('data-cart-target', 'member');
    scope.appendChild(sourceBtn);
    scope.appendChild(cartIcon);

    const onArrive = vi.fn();
    triggerFlyToCart(sourceBtn, { scopeRoot: scope, onArrive });

    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(cartIcon.classList.contains('spirit-wiggle')).toBe(true);
  });
});
