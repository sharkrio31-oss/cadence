import type { EnvironmentInfo, ProcessDiagnostics } from '@/types';
import type { ScenePerfSample } from '@/services/perfMonitor';
import type { SyncErrorStats } from '@/services/syncTelemetry';

export interface DiagnosticReportPayload {
  schemaVersion: 1;
  generatedAtIso: string;
  privacyNote: string;
  environment: Omit<EnvironmentInfo, 'displays'> & {
    displays: Array<{
      width: number;
      height: number;
      refreshRateHz: number;
      scalePercent: number;
      isPrimary: boolean;
      brightnessSupported: boolean;
    }>;
  };
  process: Pick<
    ProcessDiagnostics,
    'mainWorkingSetMb' | 'mainCpuTimeMs' | 'activeWindows' | 'windowLabels' | 'audioProcessUs' | 'audioActive' | 'audioEndpoint' | 'audioCaptureLatencyMs'
  > | null;
  clockAndSync: {
    hasSyncedLyrics: boolean;
    lyricLineCount: number;
    lyricStatus: string;
    lyricSource: string;
    transitionCount: number;
    avgErrorMs: number;
    p95ErrorMs: number;
    maxErrorMs: number;
    mediaUpdateDelayMs: number;
    audioCaptureLatencyMs: number;
    renderLatencyMs: number;
    lyricOffsetMs: number;
    isStale: boolean;
  };
  rendering: Array<{
    id: string;
    requestedFps: number;
    fps: number;
    rafCallbacksPerSec: number;
    avgRenderMs: number;
    p95FrameMs: number;
    droppedFrames: number;
    qualityScale: number;
    suspended: boolean;
  }>;
}

/**
 * Builds a strictly privacy-safe diagnostic JSON report for comparing two Cadence installs
 * (e.g., Windows 10 vs Windows 11).
 * NEVER includes song titles, artists, albums, lyric text, account credentials, usernames,
 * or personal filesystem paths.
 */
export function buildSafeDiagnosticReport(input: {
  env: EnvironmentInfo;
  proc: ProcessDiagnostics | null;
  sync: SyncErrorStats;
  lyricStatus: string;
  lyricSource: string;
  lyricLineCount: number;
  scenes: ScenePerfSample[];
}): DiagnosticReportPayload {
  return {
    schemaVersion: 1,
    generatedAtIso: new Date().toISOString(),
    privacyNote: 'No song titles, artists, albums, lyric text, credentials, or personal file paths are included.',
    environment: {
      ...input.env,
      displays: input.env.displays.map((d) => ({
        width: d.width,
        height: d.height,
        refreshRateHz: d.refreshRateHz ?? 0,
        scalePercent: Math.round(d.scaleFactor * 100),
        isPrimary: d.isPrimary,
        brightnessSupported: d.brightnessSupported,
      })),
    },
    process: input.proc
      ? {
          mainWorkingSetMb: input.proc.mainWorkingSetMb,
          mainCpuTimeMs: input.proc.mainCpuTimeMs,
          activeWindows: input.proc.activeWindows,
          windowLabels: input.proc.windowLabels,
          audioProcessUs: input.proc.audioProcessUs,
          audioActive: input.proc.audioActive,
          audioEndpoint: input.proc.audioEndpoint,
          audioCaptureLatencyMs: input.proc.audioCaptureLatencyMs,
        }
      : null,
    clockAndSync: {
      hasSyncedLyrics: input.lyricLineCount > 0,
      lyricLineCount: input.lyricLineCount,
      lyricStatus: input.lyricStatus,
      lyricSource: input.lyricSource,
      transitionCount: input.sync.count,
      avgErrorMs: input.sync.avgErrorMs,
      p95ErrorMs: input.sync.p95ErrorMs,
      maxErrorMs: input.sync.maxErrorMs,
      mediaUpdateDelayMs: input.sync.mediaUpdateDelayMs,
      audioCaptureLatencyMs: input.sync.audioCaptureLatencyMs,
      renderLatencyMs: input.sync.renderLatencyMs,
      lyricOffsetMs: input.sync.lyricOffsetMs,
      isStale: input.sync.isStale,
    },
    rendering: input.scenes.map((s) => ({
      id: s.id,
      requestedFps: s.requestedFps,
      fps: s.fps,
      rafCallbacksPerSec: s.rafCallbacksPerSec,
      avgRenderMs: s.renderMs,
      p95FrameMs: s.p95FrameMs,
      droppedFrames: s.droppedFrames,
      qualityScale: s.qualityScale,
      suspended: s.suspended,
    })),
  };
}
