import { describe, expect, it } from 'vitest';
import type { EnvironmentInfo } from '@/types';
import { buildSafeDiagnosticReport } from './diagnosticReport';

describe('buildSafeDiagnosticReport', () => {
  it('excludes song metadata, lyric text, and personal identifiers', () => {
    const env: EnvironmentInfo = {
      osName: 'Windows 11 24H2 Core',
      osVersion: '10.0.26100.1',
      buildNumber: 26100,
      ubr: 1,
      edition: 'Core',
      architecture: 'x86_64',
      isWindows11: true,
      appVersion: '1.2.2',
      tauriVersion: '2',
      webview2Version: '132.0.0.0',
      gpus: [{ name: 'NVIDIA RTX 4060', driverVersion: '32.0.15.6600' }],
      displays: [
        {
          id: 'DISPLAY1',
          deviceName: '\\\\.\\DISPLAY1',
          friendlyName: 'Laptop Panel',
          x: 0,
          y: 0,
          width: 1920,
          height: 1200,
          workX: 0,
          workY: 0,
          workWidth: 1920,
          workHeight: 1140,
          scaleFactor: 1.25,
          isPrimary: true,
          refreshRateHz: 120,
          brightnessSupported: false,
          brightnessMethod: 'unsupported',
          brightness: null,
        },
      ],
      audioEndpoints: [{ name: 'Speakers', isDefaultConsole: true, isDefaultMultimedia: true }],
      workerwTopology: 'win11-progman-child',
      wallpaperHostMode: 'workerw-progman-child',
      mediaSessionCount: 1,
      mediaApps: ['Spotify'],
      hasPlayingSession: true,
    };

    const report = buildSafeDiagnosticReport({
      env,
      proc: null,
      sync: {
        count: 5,
        avgErrorMs: 14,
        p95ErrorMs: 28,
        maxErrorMs: 35,
        lastErrorMs: 12,
        lastTargetMs: 10_000,
        lastActualMs: 10_012,
        lastLineIndex: 2,
        lastLineText: 'SECRET LYRIC LINE',
        mediaUpdateDelayMs: 40,
        audioCaptureLatencyMs: 24.7,
        renderLatencyMs: 0.5,
        lyricOffsetMs: 0,
        isStale: false,
      },
      lyricStatus: 'syncedLine',
      lyricSource: 'lrclibApi',
      lyricLineCount: 42,
      scenes: [],
    });

    const json = JSON.stringify(report);
    expect(json).not.toContain('SECRET LYRIC LINE');
    expect(json).not.toContain('DISPLAY1');
    expect(report.environment.displays[0].scalePercent).toBe(125);
    expect(report.environment.displays[0].refreshRateHz).toBe(120);
    expect(report.environment.workerwTopology).toBe('win11-progman-child');
    expect(report.clockAndSync.avgErrorMs).toBe(14);
  });
});
