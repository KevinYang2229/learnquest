/**
 * Explicit token mapping for Phaser. Values are read at runtime from packages/ui tokens.css
 * (the single colour source) instead of being duplicated here.
 */
export interface PhaserTheme {
  brand: number;
  ink: number;
  surface: number;
  success: number;
}

const TOKEN_VARS: Record<keyof PhaserTheme, string> = {
  brand: '--lp-brand',
  ink: '--lp-text',
  surface: '--lp-surface',
  success: '--lp-success',
};

export function hexToNumber(value: string): number {
  const hex = value.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) {
    throw new Error(`Expected a #rrggbb colour token, got "${value}"`);
  }
  return Number.parseInt(hex, 16);
}

export function readPhaserTheme(root: Element = document.documentElement): PhaserTheme {
  const style = getComputedStyle(root);
  const read = (key: keyof PhaserTheme) => hexToNumber(style.getPropertyValue(TOKEN_VARS[key]));
  return {
    brand: read('brand'),
    ink: read('ink'),
    surface: read('surface'),
    success: read('success'),
  };
}

/** Neutral card fill; not a brand colour (Tailwind `white` equivalent). */
export const PAPER = 0xffffff;

export function toCssHex(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}
