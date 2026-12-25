import type { LyricLine, LyricsResult, Track } from '@/types';

/**
 * Computes interpolated playback position in milliseconds taking into account
 * playback status, last GSMTC timeline update timestamp, and playbackRate.
 */
export function computePlaybackPositionMs(track: Track | null, nowMs: number = Date.now()): number {
  if (!track) return 0;
  let pos = track.positionMs;
  if (track.status === 'playing' && track.positionUpdatedAtMs > 0) {
    const elapsed = Math.max(0, nowMs - track.positionUpdatedAtMs);
    const rate = track.playbackRate > 0 && track.playbackRate < 4 ? track.playbackRate : 1;
    pos += elapsed * rate;
  }
  if (track.durationMs > 0) {
    return Math.min(Math.max(0, pos), track.durationMs);
  }
  return Math.max(0, pos);
}

/**
 * Binary-searches the active lyric line index for the given playback position + offset.
 * Returns -1 when before the first line or when there are no lines.
 */
export function findActiveLineIndex(
  lines: LyricLine[],
  positionMs: number,
  offsetMs: number = 0,
): number {
  if (!lines.length) return -1;
  const effectiveMs = positionMs + offsetMs;
  if (effectiveMs < lines[0].timeMs) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= effectiveMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Computes progress 0..1 within the active lyric line.
 */
export function computeLineProgress(
  line: LyricLine | undefined,
  positionMs: number,
  offsetMs: number = 0,
  fallbackDurationMs: number = 4000,
): number {
  if (!line) return 0;
  const eff = positionMs + offsetMs;
  const end = line.endTimeMs && line.endTimeMs > line.timeMs ? line.endTimeMs : line.timeMs + fallbackDurationMs;
  return Math.max(0, Math.min(1, (eff - line.timeMs) / (end - line.timeMs)));
}

/**
 * Returns the active word index ONLY when genuine word-level timestamps exist.
 * When `line.hasWordTiming` is false, returns -1 (never pretends line sync is word sync).
 */
export function findActiveWordIndex(
  line: LyricLine | undefined,
  positionMs: number,
  offsetMs: number = 0,
): number {
  if (!line || !line.hasWordTiming || !line.words.length) return -1;
  const eff = positionMs + offsetMs;
  for (let i = line.words.length - 1; i >= 0; i--) {
    if (eff >= line.words[i].startMs) return i;
  }
  return -1;
}

/**
 * Human-readable badge describing genuine sync fidelity of loaded lyrics.
 */
export function describeLyricsSyncMode(lyrics: LyricsResult | null): string {
  if (!lyrics) return 'Idle';
  switch (lyrics.status) {
    case 'syncedWord':
      return lyrics.hasWordSync ? 'Word-synced' : 'Line-synced';
    case 'syncedLine':
      return 'Line-synced';
    case 'plain':
      return 'Plain text';
    case 'instrumental':
      return 'Instrumental';
    case 'notFound':
      return 'No lyrics found';
    case 'loading':
      return 'Searching LRCLIB…';
    case 'error':
      return lyrics.errorMessage || 'Lookup error';
    default:
      return 'Idle';
  }
}

export function makeTrackKey(track: Track): string {
  const durBucket = Math.floor(Math.floor(track.durationMs / 1000) / 2) * 2;
  return `${track.title.trim().toLowerCase()}|${track.artist.trim().toLowerCase()}|${track.album.trim().toLowerCase()}|${durBucket}`;
}
