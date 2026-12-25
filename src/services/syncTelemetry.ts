export interface LyricTransitionRecord {
  trackId: string;
  lineIndex: number;
  lineText: string;
  targetTimestampMs: number;
  actualPositionMs: number;
  errorMs: number; // actualPositionMs - targetTimestampMs
  recordedAtMs: number;
}

export interface SyncErrorStats {
  count: number;
  avgErrorMs: number;
  p95ErrorMs: number;
  maxErrorMs: number;
  lastErrorMs: number;
  lastTargetMs: number;
  lastActualMs: number;
  lastLineIndex: number;
  lastLineText: string;
  mediaUpdateDelayMs: number;
  audioCaptureLatencyMs: number;
  renderLatencyMs: number;
  lyricOffsetMs: number;
  isStale: boolean;
}

const MAX_RECORDS = 120;

/**
 * Tracks actual lyric transition synchronization accuracy without affecting React render loops.
 * Separates media-update delay, audio capture latency, render latency, and declared lyric offset.
 */
class SyncTelemetry {
  private records: LyricTransitionRecord[] = [];
  private activeTrackId = '';
  private mediaUpdateDelayMs = 0;
  private audioCaptureLatencyMs = 0;
  private renderLatencyMs = 0;
  private lyricOffsetMs = 0;
  private isStale = false;

  resetForTrack(trackId: string) {
    if (trackId === this.activeTrackId) return;
    this.activeTrackId = trackId;
    this.records = [];
  }

  recordLatencies(params: {
    mediaUpdateDelayMs: number;
    audioCaptureLatencyMs: number;
    renderLatencyMs: number;
    lyricOffsetMs: number;
    isStale: boolean;
  }) {
    this.mediaUpdateDelayMs = params.mediaUpdateDelayMs;
    this.audioCaptureLatencyMs = params.audioCaptureLatencyMs;
    this.renderLatencyMs = params.renderLatencyMs;
    this.lyricOffsetMs = params.lyricOffsetMs;
    this.isStale = params.isStale;
  }

  recordTransition(rec: Omit<LyricTransitionRecord, 'errorMs' | 'recordedAtMs'>) {
    if (rec.trackId !== this.activeTrackId) {
      this.resetForTrack(rec.trackId);
    }
    const rawErr = rec.actualPositionMs - rec.targetTimestampMs;
    // Ignore huge jumps caused by manual seeking (>3s) so seek events don't poison sync metrics
    if (Math.abs(rawErr) > 3_000) return;
    this.records.push({
      ...rec,
      errorMs: rawErr,
      recordedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    });
    if (this.records.length > MAX_RECORDS) {
      this.records.shift();
    }
  }

  getStats(): SyncErrorStats {
    if (this.records.length === 0) {
      return {
        count: 0,
        avgErrorMs: 0,
        p95ErrorMs: 0,
        maxErrorMs: 0,
        lastErrorMs: 0,
        lastTargetMs: 0,
        lastActualMs: 0,
        lastLineIndex: -1,
        lastLineText: '',
        mediaUpdateDelayMs: Math.round(this.mediaUpdateDelayMs),
        audioCaptureLatencyMs: Math.round(this.audioCaptureLatencyMs * 10) / 10,
        renderLatencyMs: Math.round(this.renderLatencyMs * 100) / 100,
        lyricOffsetMs: this.lyricOffsetMs,
        isStale: this.isStale,
      };
    }

    const absErrors = this.records.map((r) => Math.abs(r.errorMs)).sort((a, b) => a - b);
    const sum = absErrors.reduce((a, b) => a + b, 0);
    const p95Idx = Math.min(absErrors.length - 1, Math.floor(absErrors.length * 0.95));
    const last = this.records[this.records.length - 1];
    return {
      count: this.records.length,
      avgErrorMs: Math.round((sum / absErrors.length) * 10) / 10,
      p95ErrorMs: Math.round(absErrors[p95Idx] * 10) / 10,
      maxErrorMs: Math.round(absErrors[absErrors.length - 1] * 10) / 10,
      lastErrorMs: Math.round(last.errorMs * 10) / 10,
      lastTargetMs: Math.round(last.targetTimestampMs),
      lastActualMs: Math.round(last.actualPositionMs),
      lastLineIndex: last.lineIndex,
      lastLineText: last.lineText,
      mediaUpdateDelayMs: Math.round(this.mediaUpdateDelayMs),
      audioCaptureLatencyMs: Math.round(this.audioCaptureLatencyMs * 10) / 10,
      renderLatencyMs: Math.round(this.renderLatencyMs * 100) / 100,
      lyricOffsetMs: this.lyricOffsetMs,
      isStale: this.isStale,
    };
  }
}

export const syncTelemetry = new SyncTelemetry();
