import { describe, expect, it } from 'vitest';
import { LYRIC_LIVE_MODES, MOOD_PROFILES, resolveMoodScalar } from './types';
import { mixRgb, PaletteMorpher, parseHex, rgbCss } from './colorMorph';

describe('LyricLive types and mood profiles', () => {
  it('defines 8 unique original visual modes', () => {
    expect(LYRIC_LIVE_MODES).toHaveLength(8);
    const ids = new Set(LYRIC_LIVE_MODES.map((m) => m.id));
    expect(ids.size).toBe(8);
    for (const expected of [
      'constellation',
      'flow',
      'kinetic',
      'particle',
      'spiral',
      'ink',
      'horizon',
      'orbit',
    ]) {
      expect(ids.has(expected as any)).toBe(true);
    }
  });

  it('defines 5 mood profiles with bounded measurable scalars', () => {
    expect(MOOD_PROFILES).toHaveLength(5);
    for (const p of MOOD_PROFILES) {
      const low = resolveMoodScalar(p.id, 0, 0, 0);
      const high = resolveMoodScalar(p.id, 1, 1, 1);
      expect(low.energyBias).toBeGreaterThan(0);
      expect(high.energyBias).toBeLessThanOrEqual(2);
      expect(low.speedMult).toBeGreaterThan(0);
      expect(high.speedMult).toBeLessThanOrEqual(2);
      expect(low.particleMult).toBeGreaterThan(0);
      expect(high.particleMult).toBeLessThanOrEqual(2);
      expect(low.glowMult).toBeGreaterThan(0);
      expect(high.glowMult).toBeLessThanOrEqual(2);
    }
  });

  it('scales auto-energy monotonically with measured audio input', () => {
    const calm = resolveMoodScalar('auto-energy', 0.05, 0.02, 0.01);
    const loud = resolveMoodScalar('auto-energy', 0.9, 0.85, 0.7);
    expect(loud.energyBias).toBeGreaterThan(calm.energyBias);
    expect(loud.speedMult).toBeGreaterThan(calm.speedMult);
    expect(loud.particleMult).toBeGreaterThan(calm.particleMult);
    expect(loud.label).toBe('High Energy');
    expect(calm.label).toBe('Calm');
  });
});

describe('PaletteMorpher and color helpers', () => {
  it('parses valid hex and returns fallback for malformed strings', () => {
    const fb = { r: 1, g: 2, b: 3 };
    expect(parseHex('#ff8000', fb)).toEqual({ r: 255, g: 128, b: 0 });
    expect(parseHex('00ff44', fb)).toEqual({ r: 0, g: 255, b: 68 });
    expect(parseHex('#xyz', fb)).toEqual(fb);
    expect(parseHex('short', fb)).toEqual(fb);
  });

  it('formats rgbCss cleanly and clamps alpha', () => {
    expect(rgbCss({ r: 12.7, g: 34.2, b: 56.9 })).toBe('rgb(12,34,56)');
    expect(rgbCss({ r: 10, g: 20, b: 30 }, 0.5)).toBe('rgba(10,20,30,0.5)');
    expect(rgbCss({ r: 10, g: 20, b: 30 }, 1.5)).toBe('rgb(10,20,30)');
    expect(rgbCss({ r: 10, g: 20, b: 30 }, -0.5)).toBe('rgba(10,20,30,0)');
  });

  it('mixes RGB values with clamping', () => {
    expect(mixRgb({ r: 0, g: 0, b: 0 }, { r: 100, g: 200, b: 50 }, 0.5)).toEqual({
      r: 50,
      g: 100,
      b: 25,
    });
    expect(mixRgb({ r: 10, g: 20, b: 30 }, { r: 90, g: 80, b: 70 }, 2)).toEqual({
      r: 90,
      g: 80,
      b: 70,
    });
  });

  it('morphs palette smoothly over time without abrupt jumps', () => {
    const morpher = new PaletteMorpher();
    morpher.setTargetHex('#000000', '#ff0000', '#00ff00', '#0000ff', '#ffffff');
    const before = morpher.current.primary.r;
    morpher.step(0.05);
    const mid = morpher.current.primary.r;
    expect(mid).toBeGreaterThan(before);
    expect(mid).toBeLessThan(255);

    for (let i = 0; i < 120; i++) {
      morpher.step(0.05);
    }
    expect(morpher.current.primary.r).toBeGreaterThan(253);
    expect(morpher.current.accent.g).toBeGreaterThan(253);
    expect(morpher.current.secondary.b).toBeGreaterThan(253);
  });
});
