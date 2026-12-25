import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type AudioFrame, type LyricsResult, type Track } from '@/types';
import { LYRIC_LIVE_MODES, MOOD_PROFILES, resolveMoodScalar } from './types';
import { mixRgb, PaletteMorpher, parseHex, rgbCss } from './colorMorph';
import { LyricLiveEngine } from './engine';

function makeMockCtx() {
  const grad = { addColorStop: () => {} };
  const calls: string[] = [];
  const ctx: any = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    globalAlpha: 1,
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    clip: () => {},
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: () => calls.push('fillRect'),
    clearRect: () => {},
    fillText: (t: string) => calls.push(`text:${t}`),
    strokeText: (t: string) => calls.push(`strokeText:${t}`),
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    drawImage: () => {},
    measureText: (t: string) => ({ width: t.length * 10 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
  };
  return { ctx: ctx as CanvasRenderingContext2D, calls };
}

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'track-1',
    title: 'Midnight Drive',
    artist: 'Synth Wave',
    album: 'Neon LP',
    durationMs: 20_000,
    positionMs: 0,
    positionUpdatedAtMs: 1_000,
    playbackRate: 1,
    status: 'playing',
    sourceAppId: 'Spotify.exe',
    sourceAppName: 'Spotify',
    artworkDataUrl: null,
    palette: {
      dominant: '#6366f1',
      accent: '#f43f5e',
      secondary: '#22d3ee',
      dark: '#090b16',
      light: '#f8fafc',
      isDark: true,
    },
    canSeek: true,
    canNext: true,
    canPrevious: true,
    canPlayPause: true,
    ...overrides,
  };
}

function makeLyrics(): LyricsResult {
  return {
    trackKey: 'midnight drive|synth wave|neon lp|20',
    lrclibId: 123,
    status: 'syncedLine',
    source: 'lrclibApi',
    hasWordSync: false,
    offsetMs: 0,
    rawLrc: null,
    plainLyrics: null,
    errorMessage: null,
    fetchedAtMs: 1_000,
    lines: [
      { index: 0, timeMs: 1_000, endTimeMs: 5_000, text: 'First line here', words: [], hasWordTiming: false },
      { index: 1, timeMs: 5_000, endTimeMs: 10_000, text: 'Second line rising', words: [], hasWordTiming: false },
      { index: 2, timeMs: 10_000, endTimeMs: 15_000, text: 'Third line glowing', words: [], hasWordTiming: false },
      { index: 3, timeMs: 15_000, endTimeMs: 20_000, text: 'Fourth final echo', words: [], hasWordTiming: false },
    ],
  };
}

function makeAudio(rms: number, bass: number, mid: number, high: number, beat: boolean): AudioFrame {
  return {
    rms,
    bass,
    mid,
    high,
    beat,
    beatStrength: beat ? 0.85 : 0.1,
    spectrum: new Array(24).fill(rms),
    isSynthetic: true,
    active: true,
    error: null,
    processUs: 100,
  };
}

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

describe('LyricLiveEngine playback, seeking, audio reactivity & all 8 modes', () => {
  it('advances through multiple lyric lines chronologically and handles forward/backward seeking', () => {
    const engine = new LyricLiveEngine();
    const { ctx } = makeMockCtx();
    const lyrics = makeLyrics();
    const settings = { ...DEFAULT_SETTINGS.lyricLive, mode: 'horizon' as const };
    const track = makeTrack({ positionMs: 0, positionUpdatedAtMs: 1_000, status: 'playing' });
    const audio = makeAudio(0.4, 0.5, 0.3, 0.2, false);

    // Before first line
    engine.render(ctx, 1280, 720, 0.016, { track, lyrics, settings, audio, nowMs: 1_200, reducedMotion: false, previewDemo: false });
    expect(engine.getTelemetry().activeLineIdx).toBe(-1);

    // Line 0 (at 2.0s)
    const line0Track = makeTrack({ positionMs: 2_000, positionUpdatedAtMs: 3_000, status: 'playing' });
    engine.render(ctx, 1280, 720, 0.016, { track: line0Track, lyrics, settings, audio, nowMs: 3_000, reducedMotion: false, previewDemo: false });
    expect(engine.getTelemetry().activeLineIdx).toBe(0);
    expect(engine.getTelemetry().activeLineText).toBe('First line here');

    // Line 2 (at 11.0s)
    const line2Track = makeTrack({ positionMs: 11_000, positionUpdatedAtMs: 12_000, status: 'playing' });
    engine.render(ctx, 1280, 720, 0.016, { track: line2Track, lyrics, settings, audio, nowMs: 12_000, reducedMotion: false, previewDemo: false });
    expect(engine.getTelemetry().activeLineIdx).toBe(2);
    expect(engine.getTelemetry().activeLineText).toBe('Third line glowing');

    // Seek backward to line 1 (6.5s)
    const rewound = makeTrack({ positionMs: 6_500, positionUpdatedAtMs: 12_000, status: 'playing' });
    engine.render(ctx, 1280, 720, 0.016, { track: rewound, lyrics, settings, audio, nowMs: 12_000, reducedMotion: false, previewDemo: false });
    expect(engine.getTelemetry().activeLineIdx).toBe(1);
    expect(engine.getTelemetry().activeLineText).toBe('Second line rising');

    // Pause freezes position cleanly
    const paused = makeTrack({ positionMs: 16_000, positionUpdatedAtMs: 12_000, status: 'paused' });
    engine.render(ctx, 1280, 720, 0.016, { track: paused, lyrics, settings, audio, nowMs: 30_000, reducedMotion: false, previewDemo: false });
    expect(engine.getTelemetry().posMs).toBe(16_000);
    expect(engine.getTelemetry().activeLineIdx).toBe(3);
  });

  it('responds to continuously changing audio input and beat events', () => {
    const engine = new LyricLiveEngine();
    const { ctx } = makeMockCtx();
    const settings = { ...DEFAULT_SETTINGS.lyricLive, mode: 'constellation' as const };
    const track = makeTrack();

    const t0 = engine.getTelemetry().simTimeSec;
    engine.render(ctx, 1280, 720, 0.05, {
      track,
      lyrics: null,
      settings,
      audio: makeAudio(0.02, 0.01, 0.01, 0.01, false),
      nowMs: 2_000,
      reducedMotion: false,
      previewDemo: false,
    });
    const calmBass = engine.getTelemetry().bass;

    engine.render(ctx, 1280, 720, 0.05, {
      track,
      lyrics: null,
      settings,
      audio: makeAudio(0.8, 0.9, 0.6, 0.5, true),
      nowMs: 2_050,
      reducedMotion: false,
      previewDemo: false,
    });
    const hit = engine.getTelemetry();
    expect(hit.framesRendered).toBe(2);
    expect(hit.simTimeSec).toBeGreaterThan(t0);
    expect(hit.bass).toBeGreaterThan(calmBass);
    expect(hit.beatCount).toBe(1);
  });

  it('renders all 8 LyricLive modes cleanly with and without lyrics and across track changes', () => {
    const engine = new LyricLiveEngine();
    const { ctx } = makeMockCtx();
    const lyrics = makeLyrics();
    const audio = makeAudio(0.5, 0.65, 0.4, 0.35, true);

    for (const mode of LYRIC_LIVE_MODES) {
      const settings = { ...DEFAULT_SETTINGS.lyricLive, mode: mode.id };
      const trackA = makeTrack({ id: `track-a-${mode.id}`, positionMs: 6_000, positionUpdatedAtMs: 5_000 });
      engine.render(ctx, 1280, 720, 0.033, {
        track: trackA,
        lyrics,
        settings,
        audio,
        nowMs: 5_500,
        reducedMotion: false,
        previewDemo: false,
      });
      expect(engine.getTelemetry().lineCount).toBe(4);

      const trackB = makeTrack({ id: `track-b-${mode.id}`, positionMs: 0, positionUpdatedAtMs: 6_000 });
      engine.render(ctx, 1280, 720, 0.033, {
        track: trackB,
        lyrics: null,
        settings,
        audio,
        nowMs: 6_200,
        reducedMotion: false,
        previewDemo: false,
      });
      expect(engine.getTelemetry().lineCount).toBe(0);
    }
  });
});
