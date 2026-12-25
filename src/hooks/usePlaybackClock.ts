import { useEffect, useState } from 'react';
import type { Track } from '@/types';
import { sharedPlaybackClock } from '@/services/playbackClock';

/**
 * React hook backed by the single authoritative monotonic `sharedPlaybackClock`.
 * Guarantees LyricsPage, DesktopOverlay, Island, and LyricLive all agree on song position.
 */
export function usePlaybackClock(track: Track | null, intervalMs = 50): number {
  const [pos, setPos] = useState<number>(() => {
    sharedPlaybackClock.sync(track);
    return sharedPlaybackClock.sample().positionMs;
  });

  useEffect(() => {
    sharedPlaybackClock.sync(track);
    setPos(sharedPlaybackClock.sample().positionMs);
    if (!track || track.status !== 'playing') {
      return;
    }
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setPos(sharedPlaybackClock.sample().positionMs);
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
