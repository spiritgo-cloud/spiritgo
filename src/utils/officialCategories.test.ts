import { describe, expect, it } from 'vitest';
import {
  ADMIN_NAV_ICON_COLORS,
  ALL_PRODUCTS_ICON_COLOR,
  CURATED_ACCENT_COLORS,
  MEMBER_NAV_ICON_COLORS,
  OFFICIAL_POS_CATEGORIES,
  resolveCategoryIconColor,
} from './officialCategories';

describe('officialCategories & curated outline icon palette', () => {
  it('defines the 12 curated accent colors and distinct nav/filter icon colors', () => {
    expect(CURATED_ACCENT_COLORS).toEqual([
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
    ]);

    expect(MEMBER_NAV_ICON_COLORS).toEqual({
      home: '#ff5406',
      cart: '#00b33f',
      orders: '#0284c7',
      profile: '#5856de',
      adminSwitch: '#7c3aed',
    });

    expect(ADMIN_NAV_ICON_COLORS).toEqual({
      orders: '#ff5406',
      memberView: '#00b33f',
      catalog: '#0284c7',
      members: '#5856de',
      logs: '#0d9488',
      settings: '#945300',
      logout: '#e11d48',
    });

    expect(ALL_PRODUCTS_ICON_COLOR).toBe('#5856de');
  });

  it('upgrades cat-lainnya to Plum (#bd4be5) and maps legacy dull gray hexes', () => {
    const lainnya = OFFICIAL_POS_CATEGORIES.find((cat) => cat.id === 'cat-lainnya');
    expect(lainnya?.accent_color).toBe('#bd4be5');

    expect(resolveCategoryIconColor('#6b7280')).toBe('#bd4be5');
    expect(resolveCategoryIconColor(' #6B7280 ')).toBe('#bd4be5');
    expect(resolveCategoryIconColor('#595959')).toBe('#bd4be5');
    expect(resolveCategoryIconColor('')).toBe('#bd4be5');
    expect(resolveCategoryIconColor(undefined)).toBe('#bd4be5');

    expect(resolveCategoryIconColor('#ff5406')).toBe('#ff5406');
    expect(resolveCategoryIconColor('#00b33f')).toBe('#00b33f');
  });
});
