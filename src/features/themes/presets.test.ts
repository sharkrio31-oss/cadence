import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/types';
import { applyThemePresetToSettings, THEME_PRESETS } from './presets';

describe('theme presets', () => {
  it('contains at least 12 unique complete theme presets', () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(12);
    const ids = new Set(THEME_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(THEME_PRESETS.length);
    for (const p of THEME_PRESETS) {
      expect(p.name.length).toBeGreaterThan(2);
      expect(p.license.length).toBeGreaterThan(0);
      expect([30, 60]).toContain(p.recommendedFps);
      expect(p.wallpaper.sceneId.length).toBeGreaterThan(0);
      expect(p.lyrics.style.length).toBeGreaterThan(0);
      expect(p.clock.style.length).toBeGreaterThan(0);
      expect(p.beatGlow.style.length).toBeGreaterThan(0);
    }
  });

  it('applies theme visuals without overwriting unrelated user preferences', () => {
    const customized = {
      ...DEFAULT_SETTINGS,
      weather: {
        ...DEFAULT_SETTINGS.weather,
        enabled: true,
        locationName: 'Tokyo',
        latitude: 35.68,
        longitude: 139.69,
      },
      keyboard: {
        ...DEFAULT_SETTINGS.keyboard,
        enabled: true,
        soundProfile: 'retro' as const,
      },
      general: {
        ...DEFAULT_SETTINGS.general,
        startWithWindows: true,
      },
      music: {
        ...DEFAULT_SETTINGS.music,
        recordDiary: false,
      },
      wallpaper: {
        ...DEFAULT_SETTINGS.wallpaper,
        monitorId: 'DISPLAY2',
      },
    };

    const preset = THEME_PRESETS.find((p) => p.id === 'neon-tokyo')!;
    const applied = applyThemePresetToSettings(customized, preset);

    // Theme-owned properties updated
    expect(applied.theme.activePresetId).toBe('neon-tokyo');
    expect(applied.wallpaper.activeId).toBe('vortex');
    expect(applied.lyrics.style).toBe('chrome');
    expect(applied.clock.style).toBe('brutalist');
    expect(applied.island.material).toBe('frosted');

    // Unrelated user preferences strictly preserved
    expect(applied.weather.locationName).toBe('Tokyo');
    expect(applied.weather.enabled).toBe(true);
    expect(applied.keyboard.enabled).toBe(true);
    expect(applied.keyboard.soundProfile).toBe('retro');
    expect(applied.general.startWithWindows).toBe(true);
    expect(applied.music.recordDiary).toBe(false);
    expect(applied.wallpaper.monitorId).toBe('DISPLAY2');
  });
});
