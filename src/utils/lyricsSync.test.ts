import { describe, expect, it } from 'vitest';
import {
  computeLineProgress,
  computePlaybackPositionMs,
  describeLyricsSyncMode,
  findActiveLineIndex,
  findActiveWordIndex,
} from './lyricsSync';
import type { LyricLine, LyricsResult, Track } from '@/types';

const sampleLines: LyricLine[] = [
  { index: 0, timeMs: 1000, endTimeMs: 4000, text: 'First line', words: [], hasWordTiming: false },
  {
    index: 1,
    timeMs: 4000,
    endTimeMs: 7000,
    text: 'Hello world now',
    hasWordTiming: true,
    words: [
      { text: 'Hello', startMs: 4000, endMs: 4800 },
      { text: 'world', startMs: 4800, endMs: 5600 },
      { text: 'now', startMs: 5600, endMs: 7000 },
    ],
  },
  { index: 2, timeMs: 7000, endTimeMs: 10000, text: 'Final line', words: [], hasWordTiming: false },
];

const baseTrack: Track = {
  id: 't1',
  title: 'Test',
  artist: 'Artist',
  album: 'Album',
  durationMs: 180_000,
  positionMs: 10_000,
  positionUpdatedAtMs: 1000,
  playbackRate: 1.0,
  status: 'playing',
  sourceAppId: 'Spotify',
  sourceAppName: 'Spotify',
  artworkDataUrl: null,
  palette: {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#090b12',
    light: '#f1f5f9',
    isDark: true,
  },
  canSeek: true,
  canNext: true,
  canPrevious: true,
  canPlayPause: true,
};

describe('lyricsSync utilities', () => {
  it('interpolates playback position while playing and honors playback rate', () => {
    expect(computePlaybackPositionMs(baseTrack, 3000)).toBe(12_000);
    expect(computePlaybackPositionMs({ ...baseTrack, playbackRate: 1.5 }, 3000)).toBe(13_000);
    expect(computePlaybackPositionMs({ ...baseTrack, status: 'paused' }, 9000)).toBe(10_000);
    expect(computePlaybackPositionMs(baseTrack, 999_999)).toBe(180_000);
  });

  it('finds active line with binary search and offset adjustment', () => {
    expect(findActiveLineIndex(sampleLines, 500)).toBe(-1);
    expect(findActiveLineIndex(sampleLines, 1500)).toBe(0);
    expect(findActiveLineIndex(sampleLines, 4200)).toBe(1);
    expect(findActiveLineIndex(sampleLines, 3500, 600)).toBe(1);
    expect(findActiveLineIndex(sampleLines, 99_000)).toBe(2);
  });

  it('computes line progress within [0, 1]', () => {
    expect(computeLineProgress(sampleLines[0], 2500)).toBeCloseTo(0.5, 2);
    expect(computeLineProgress(sampleLines[0], 0)).toBe(0);
    expect(computeLineProgress(sampleLines[0], 9999)).toBe(1);
  });

  it('returns active word ONLY when genuine word timing exists', () => {
    expect(findActiveWordIndex(sampleLines[0], 2000)).toBe(-1);
    expect(findActiveWordIndex(sampleLines[1], 4200)).toBe(0);
    expect(findActiveWordIndex(sampleLines[1], 5000)).toBe(1);
    expect(findActiveWordIndex(sampleLines[1], 6200)).toBe(2);
  });

  it('never reports line-synced lyrics as word-synced', () => {
    const lineOnly: LyricsResult = {
      trackKey: 'k',
      lrclibId: 1,
      status: 'syncedWord',
      source: 'lrclibApi',
      hasWordSync: false,
      lines: [],
      plainLyrics: null,
      offsetMs: 0,
      rawLrc: null,
      errorMessage: null,
      fetchedAtMs: 0,
    };
    expect(describeLyricsSyncMode(lineOnly)).toBe('Line-synced');
  });
});
