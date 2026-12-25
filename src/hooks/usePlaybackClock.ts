import { useEffect, useState } from 'react';
import type { Track } from '@/types';
import { computePlaybackPositionMs } from '@/utils/lyricsSync';

/**
 * Low-overhead interpolated playback clock.
 * Only schedules updates while actively playing, and stops immediately on pause/idle.
 */
export function usePlaybackClock(track: Track | null, intervalMs = 80): number {
  const [pos, setPos] = useState<number>(() => computePlaybackPositionMs(track));

  useEffect(() => {
    setPos(computePlaybackPositionMs(track));
    if (!track || track.status !== 'playing') {
      return;
    }
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setPos(computePlaybackPositionMs(track));
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    track?.id,
    track?.status,
    track?.positionMs,
    track?.positionUpdatedAtMs,
    track?.playbackRate,
    track?.durationMs,
    intervalMs,
  ]);

  return pos;
}
