export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface LivePaletteRGB {
  bg: RGB;
  primary: RGB;
  accent: RGB;
  secondary: RGB;
  text: RGB;
}

export function parseHex(hex: string, fallback: RGB): RGB {
  const c = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  if (c.length !== 6) return fallback;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return { r, g, b };
}

export function rgbCss(c: RGB, alpha = 1): string {
  const a = alpha >= 1 ? 1 : alpha <= 0 ? 0 : Math.round(alpha * 100) / 100;
  if (a >= 1) {
    return `rgb(${c.r | 0},${c.g | 0},${c.b | 0})`;
  }
  return `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${a})`;
}

export function lerpRgb(cur: RGB, target: RGB, k: number) {
  cur.r += (target.r - cur.r) * k;
  cur.g += (target.g - cur.g) * k;
  cur.b += (target.b - cur.b) * k;
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: a.r + (b.r - a.r) * clamped,
    g: a.g + (b.g - a.g) * clamped,
    b: a.b + (b.b - a.b) * clamped,
  };
}

/**
 * Smoothly morphs between album palettes on track changes with zero per-frame hex parsing
 * and zero abrupt flashes.
 */
export class PaletteMorpher {
  current: LivePaletteRGB;
  target: LivePaletteRGB;
  private lastKey = '';

  constructor() {
    const def: LivePaletteRGB = {
      bg: { r: 6, g: 8, b: 18 },
      primary: { r: 99, g: 102, b: 241 },
      accent: { r: 167, g: 139, b: 250 },
      secondary: { r: 34, g: 211, b: 238 },
      text: { r: 244, g: 246, b: 251 },
    };
    this.current = clonePal(def);
    this.target = clonePal(def);
  }

  setTargetHex(bg: string, primary: string, accent: string, secondary: string, text = '#f6f8fd') {
    const key = `${bg}|${primary}|${accent}|${secondary}|${text}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.target = {
      bg: parseHex(bg, { r: 6, g: 8, b: 18 }),
      primary: parseHex(primary, { r: 99, g: 102, b: 241 }),
      accent: parseHex(accent, { r: 167, g: 139, b: 250 }),
      secondary: parseHex(secondary, { r: 34, g: 211, b: 238 }),
      text: parseHex(text, { r: 244, g: 246, b: 251 }),
    };
  }

  step(dtSec: number) {
    // ~1.4s smooth exponential crossfade between album color palettes
    const k = 1 - Math.exp(-Math.min(0.1, dtSec) / 0.55);
    lerpRgb(this.current.bg, this.target.bg, k);
    lerpRgb(this.current.primary, this.target.primary, k);
    lerpRgb(this.current.accent, this.target.accent, k);
    lerpRgb(this.current.secondary, this.target.secondary, k);
    lerpRgb(this.current.text, this.target.text, k);
  }
}

function clonePal(p: LivePaletteRGB): LivePaletteRGB {
  return {
    bg: { ...p.bg },
    primary: { ...p.primary },
    accent: { ...p.accent },
    secondary: { ...p.secondary },
    text: { ...p.text },
  };
}
