import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/types';
import { applyVisualizerManifest, BUILTIN_VISUALIZERS } from './builtinCatalog';

describe('BUILTIN_VISUALIZERS declarative catalog', () => {
  it('defines 8 unique schema v1 declarative visualizers', () => {
    expect(BUILTIN_VISUALIZERS).toHaveLength(8);
    const ids = new Set(BUILTIN_VISUALIZERS.map((v) => v.id));
    expect(ids.size).toBe(8);
    for (const v of BUILTIN_VISUALIZERS) {
      expect(v.schemaVersion).toBe(1);
      expect(v.license.length).toBeGreaterThan(0);
    }
  });

  it('applies manifest settings safely without dropping unrelated preferences', () => {
    const target = BUILTIN_VISUALIZERS.find((v) => v.baseMode === 'orbit')!;
    const out = applyVisualizerManifest(DEFAULT_SETTINGS.lyricLive, target);
    expect(out.mode).toBe('orbit');
    expect(out.activeVisualizerId).toBe(target.id);
    expect(out.fontFamily).toBe(DEFAULT_SETTINGS.lyricLive.fontFamily);
  });
});
