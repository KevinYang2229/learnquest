import { describe, expect, it } from 'vitest';
import { hexToNumber, readPhaserTheme, toCssHex } from './phaser-theme';

describe('phaser theme mapping', () => {
  it('converts #rrggbb tokens to Phaser numbers and back', () => {
    expect(hexToNumber(' #6254b5')).toBe(0x6254b5);
    expect(toCssHex(0x18794e)).toBe('#18794e');
  });

  it('rejects missing or malformed tokens instead of silently using black', () => {
    expect(() => hexToNumber('')).toThrow();
    expect(() => hexToNumber('rgb(0,0,0)')).toThrow();
  });

  it('reads token CSS variables from the document', () => {
    const el = document.createElement('div');
    el.style.setProperty('--lp-brand', '#6254b5');
    el.style.setProperty('--lp-text', '#20243b');
    el.style.setProperty('--lp-surface', '#f7f7fc');
    el.style.setProperty('--lp-success', '#18794e');
    document.body.append(el);
    expect(readPhaserTheme(el)).toEqual({
      brand: 0x6254b5,
      ink: 0x20243b,
      surface: 0xf7f7fc,
      success: 0x18794e,
    });
    el.remove();
  });
});
