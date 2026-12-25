import { describe, expect, it } from 'vitest';
import type { Track } from '@/types';
import { AuthoritativePlaybackClock } from './playbackClock';

function trackStub(overrides: Partial<Track> = {}): Track {
  return {
    id: 'sp::song-1',
    title: 'Song 1',
    artist: 'Artist',
    album: 'Album',
    durationMs: 180_000,
    positionMs: 10_000,
    positionUpdatedAtMs: Date.now(),
    playbackRate: 1,
    status: 'playing',
    sourceAppId: 'Spotify.exe',
    sourceAppName: 'Spotify',
    artworkDataUrl: null,
    palette: {
      dominant: '#6366f1',
      accent: '#a78bfa',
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

describe('AuthoritativePlaybackClock', () => {
  it('advances monotonically without drift, handles pause/resume/seek, and flags stale updates', () => {
    const clk = new AuthoritativePlaybackClock();
    const t0 = 1_000;
    clk.sync(trackStub({ positionMs: 10_000, positionUpdatedAtMs: Date.now() }), t0);

    const s1 = clk.sample(t0 + 2_500);
    expect(s1.positionMs).toBeGreaterThanOrEqual(12_450);
    expect(s1.positionMs).toBeLessThan(12_700);
    expect(s1.isStale).toBe(false);

    // Beyond 6s without fresh GSMTC update marks stale honestly
    const sStale = clk.sample(t0 + 7_000);
    expect(sStale.isStale).toBe(true);

    // Seek backward snaps immediately and clears stale flag
    clk.sync(trackStub({ positionMs: 4_000, positionUpdatedAtMs: Date.now() }), t0 + 7_000);
    const sSeek = clk.sample(t0 + 7_200);
    expect(sSeek.positionMs).toBeGreaterThanOrEqual(4_150);
    expect(sSeek.positionMs).toBeLessThan(4_400);
    expect(sSeek.isStale).toBe(false);

    // Pause freezes cleanly
    clk.sync(trackStub({ status: 'paused', positionMs: 25_000, positionUpdatedAtMs: Date.now() }), t0 + 8_000);
    expect(clk.sample(t0 + 20_000).positionMs).toBe(25_000);
  });

  it('resets cleanly when track becomes null', () => {
    const clk = new AuthoritativePlaybackClock();
    clk.sync(trackStub(), 500);
    clk.sync(null, 1_000);
    const s = clk.sample(2_000);
    expect(s.positionMs).toBe(0);
    expect(s.status).toBe('none');
  });
});
