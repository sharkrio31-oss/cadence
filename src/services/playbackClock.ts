import type { Track } from '@/types';

export interface PlaybackClockSnapshot {
  positionMs: number;
  mediaUpdateDelayMs: number;
  isStale: boolean;
  status: Track['status'] | 'none';
  trackId: string;
  durationMs: number;
}

const STALE_THRESHOLD_MS = 6_000;

/**
 * Single authoritative monotonic playback clock.
 * Anchors to GSMTC updates using `performance.now()` so long playback sessions
 * never drift from wall-clock adjustments (`Date.now()`).
 *
 * Separately tracks `mediaUpdateDelayMs` (delay since last GSMTC timeline anchor)
 * instead of hiding it inside arbitrary hardcoded offsets.
 */
export class AuthoritativePlaybackClock {
  private trackId = '';
  private status: Track['status'] | 'none' = 'none';
  private anchorPosMs = 0;
  private anchorPerfMs = 0;
  private lastAnchorWallMs = 0;
  private lastTrackSignature = '';
  private durationMs = 0;
  private playbackRate = 1;

  private nowPerf(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  /**
   * Synchronizes the clock anchor from a GSMTC `Track` snapshot.
   * Safe to call repeatedly with unchanged objects (deduped via signature).
   */
  sync(track: Track | null, perfNow: number = this.nowPerf(), wallNow: number = Date.now()): void {
    if (!track) {
      this.trackId = '';
      this.status = 'none';
      this.anchorPosMs = 0;
      this.anchorPerfMs = perfNow;
      this.lastAnchorWallMs = 0;
      this.lastTrackSignature = '';
      this.durationMs = 0;
      this.playbackRate = 1;
      return;
    }

    const sig = `${track.id}|${track.status}|${track.positionMs}|${track.positionUpdatedAtMs}|${track.playbackRate}|${track.durationMs}`;
    if (sig === this.lastTrackSignature) return;
    this.lastTrackSignature = sig;

    const rate = track.playbackRate > 0 && track.playbackRate < 4 ? track.playbackRate : 1;
    // Compensate only for genuine recent GSMTC update lag (clamped strictly to 0..2500ms)
    const updateLagMs =
      track.status === 'playing' && track.positionUpdatedAtMs > 0
        ? Math.max(0, Math.min(2_500, wallNow - track.positionUpdatedAtMs))
        : 0;

    this.trackId = track.id;
    this.status = track.status;
    this.durationMs = track.durationMs;
    this.playbackRate = rate;
    this.anchorPosMs =
      track.durationMs > 0
        ? Math.min(Math.max(0, track.positionMs + updateLagMs * rate), track.durationMs)
        : Math.max(0, track.positionMs + updateLagMs * rate);
    this.anchorPerfMs = perfNow;
    this.lastAnchorWallMs = track.positionUpdatedAtMs > 0 ? track.positionUpdatedAtMs : wallNow;
  }

  /**
   * Computes current song position in milliseconds using monotonic `performance.now()`.
   */
  sample(perfNow: number = this.nowPerf()): PlaybackClockSnapshot {
    if (this.status === 'none' || !this.trackId) {
      return {
        positionMs: 0,
        mediaUpdateDelayMs: 0,
        isStale: false,
        status: 'none',
        trackId: '',
        durationMs: 0,
      };
    }

    const elapsedMs = Math.max(0, perfNow - this.anchorPerfMs);
    let pos = this.anchorPosMs;
    if (this.status === 'playing') {
      pos += elapsedMs * this.playbackRate;
    }
    if (this.durationMs > 0) {
      pos = Math.min(Math.max(0, pos), this.durationMs);
    } else {
      pos = Math.max(0, pos);
    }

    const mediaUpdateDelayMs = this.lastAnchorWallMs > 0 ? Math.max(0, elapsedMs) : 0;
    const isStale = this.status === 'playing' && mediaUpdateDelayMs > STALE_THRESHOLD_MS;

    return {
      positionMs: pos,
      mediaUpdateDelayMs,
      isStale,
      status: this.status,
      trackId: this.trackId,
      durationMs: this.durationMs,
    };
  }
}

export const sharedPlaybackClock = new AuthoritativePlaybackClock();
