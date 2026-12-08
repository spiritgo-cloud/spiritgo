import { CartItem, Product, StoreSettings } from '../types/spiritgo';
import {
  findCartStockIssues,
  formatRupiah,
  validateCheckoutEligibility,
  validateCheckoutWindow,
} from './formatters';

export type MiniCartStatusTone = 'ready' | 'warning' | 'blocked';

export interface MiniCartCheckoutSummary {
  visible: boolean;
  cartCount: number;
  cartTotal: number;
  canCheckoutDirectly: boolean;
  statusTone: MiniCartStatusTone;
  detailText: string;
  ctaLabel: string;
}

/**
 * Evaluates live checkout readiness for the floating Mini-Cart bar (Opsi D)
 * using the exact same window, stock, min-order, and active-limit checks as CartView.
 */
export function evaluateMiniCartCheckoutState(params: {
  cart: readonly CartItem[];
  productsByCode: Map<string, Product>;
  settings: StoreSettings;
  activeMemberOrdersCount: number;
  cartCount: number;
  cartTotal: number;
  nowMs?: number;
}): MiniCartCheckoutSummary {
  const {
    cart,
    productsByCode,
    settings,
    activeMemberOrdersCount,
    cartCount,
    cartTotal,
    nowMs = Date.now(),
  } = params;

  if (cartCount <= 0 || cart.length === 0) {
    return {
      visible: false,
      cartCount: 0,
      cartTotal: 0,
      canCheckoutDirectly: false,
      statusTone: 'blocked',
      detailText: '',
      ctaLabel: 'Lihat Keranjang',
    };
  }

  const windowCheck = validateCheckoutWindow(settings, nowMs);
  if (!windowCheck.allowed) {
    const detailText =
      windowCheck.reason === 'CLOSED_MANUAL'
        ? 'Pre-order tutup sementara'
        : windowCheck.reason === 'HOLIDAY'
          ? 'Koperasi sedang libur hari ini'
          : `Jadwal checkout ${windowCheck.earliestHhmm}–${windowCheck.latestHhmm} WITA`;
    return {
      visible: true,
      cartCount,
      cartTotal,
      canCheckoutDirectly: false,
      statusTone: 'blocked',
      detailText,
      ctaLabel: 'Lihat Keranjang',
    };
  }

  const stockIssues = findCartStockIssues([...cart], productsByCode);
  if (stockIssues.length > 0) {
    return {
      visible: true,
      cartCount,
      cartTotal,
      canCheckoutDirectly: false,
      statusTone: 'warning',
      detailText: `${stockIssues.length} item melebihi stok tersisa`,
      ctaLabel: 'Sesuaikan Stok',
    };
  }

  const eligibility = validateCheckoutEligibility(settings, activeMemberOrdersCount, cartTotal);
  if (!eligibility.allowed) {
    const maxActive = Math.max(0, Math.floor(settings.max_active_orders_per_member ?? 0));
    if (maxActive > 0 && activeMemberOrdersCount >= maxActive) {
      return {
        visible: true,
        cartCount,
        cartTotal,
        canCheckoutDirectly: false,
        statusTone: 'blocked',
        detailText: `Maks. ${maxActive} pesanan aktif tercapai`,
        ctaLabel: 'Lihat Keranjang',
      };
    }
    const minAmount = Math.max(0, Math.floor(settings.min_order_amount ?? 0));
    const remaining = Math.max(0, minAmount - cartTotal);
    return {
      visible: true,
      cartCount,
      cartTotal,
      canCheckoutDirectly: false,
      statusTone: 'warning',
      detailText: `Kurang ${formatRupiah(remaining)} (min. ${formatRupiah(minAmount)})`,
      ctaLabel: 'Lihat Keranjang',
    };
  }

  const pickupPlace = settings.pickup_location_note?.trim() || 'Loket Koperasi';
  return {
    visible: true,
    cartCount,
    cartTotal,
    canCheckoutDirectly: true,
    statusTone: 'ready',
    detailText: `Siap checkout · ambil di ${pickupPlace}`,
    ctaLabel: 'Lanjut Checkout',
  };
}

function replayWiggle(targetEl: Element | null) {
  if (!targetEl) return;
  targetEl.classList.remove('spirit-wiggle');
  if (targetEl instanceof HTMLElement) {
    void targetEl.offsetWidth;
  }
  targetEl.classList.add('spirit-wiggle');
}

function resolveVisibleCartTarget(scopeRoot?: ParentNode | null): Element | null {
  const root = scopeRoot ?? document;
  const candidates = Array.from(root.querySelectorAll('[data-cart-target]'));
  if (candidates.length === 0) return null;

  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return candidates[0];
}

/**
 * Triggers the Opsi A parabolic fly-to-cart dot animation toward the visible Cart icon,
 * falling back cleanly when reduced-motion is enabled or in headless test environments.
 */
export function triggerFlyToCart(
  sourceEl: HTMLElement | null | undefined,
  options?: { scopeRoot?: ParentNode | null; color?: string; onArrive?: () => void },
): void {
  const targetEl = resolveVisibleCartTarget(options?.scopeRoot);
  const finish = () => {
    replayWiggle(targetEl);
    options?.onArrive?.();
  };

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    finish();
    return;
  }

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !sourceEl || !targetEl) {
    finish();
    return;
  }

  const startRect = sourceEl.getBoundingClientRect();
  const endRect = targetEl.getBoundingClientRect();
  const canAnimate =
    typeof Element !== 'undefined' &&
    typeof Element.prototype.animate === 'function' &&
    startRect.width > 0 &&
    startRect.height > 0 &&
    endRect.width > 0 &&
    endRect.height > 0;

  if (!canAnimate) {
    finish();
    return;
  }

  const startX = startRect.left + startRect.width / 2;
  const startY = startRect.top + startRect.height / 2;
  const endX = endRect.left + endRect.width / 2;
  const endY = endRect.top + endRect.height / 2;

  const dot = document.createElement('span');
  dot.setAttribute('aria-hidden', 'true');
  dot.style.position = 'fixed';
  dot.style.left = `${startX - 9}px`;
  dot.style.top = `${startY - 9}px`;
  dot.style.width = '18px';
  dot.style.height = '18px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = options?.color ?? '#ff5406';
  dot.style.border = '2px solid #ffffff';
  dot.style.pointerEvents = 'none';
  dot.style.zIndex = '9999';
  document.body.appendChild(dot);

  const dx = endX - startX;
  const dy = endY - startY;
  const midX = dx * 0.45;
  const midY = Math.min(dy * 0.4, -44);

  const anim = dot.animate(
    [
      { transform: 'translate3d(0px, 0px, 0) scale(1)', opacity: 1 },
      {
        transform: `translate3d(${midX}px, ${midY}px, 0) scale(1.15)`,
        opacity: 0.96,
        offset: 0.45,
      },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.42)`, opacity: 0.2 },
    ],
    {
      duration: 380,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  );

  let completed = false;
  const finalize = () => {
    if (completed) return;
    completed = true;
    dot.remove();
    finish();
  };
  anim.onfinish = finalize;
  anim.oncancel = finalize;
}
