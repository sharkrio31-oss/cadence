import React, { useEffect, useState } from 'react';
import { Activity, Clock, Cpu, Download, Gauge, Layers, Monitor, RefreshCw } from 'lucide-react';
import { ipc } from '@/services/ipc';
import { audioBus } from '@/services/audioBus';
import { buildSafeDiagnosticReport } from '@/services/diagnosticReport';
import { perfMonitor, type ScenePerfSample } from '@/services/perfMonitor';
import { sharedPlaybackClock } from '@/services/playbackClock';
import { syncTelemetry, type SyncErrorStats } from '@/services/syncTelemetry';
import { useAppStore } from '@/stores/appStore';
import type { EnvironmentInfo, ProcessDiagnostics } from '@/types';
import { downloadTextFile, formatTimeMs } from '@/utils/format';
import { SettingRow, Toggle } from '@/components/ui';

export const DiagnosticsPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);
  const [diag, setDiag] = useState<ProcessDiagnostics | null>(null);
  const [envInfo, setEnvInfo] = useState<EnvironmentInfo | null>(null);
  const [scenes, setScenes] = useState<ScenePerfSample[]>([]);
  const [loops, setLoops] = useState({ active: 0, suspended: 0 });
  const [syncStats, setSyncStats] = useState<SyncErrorStats>(() => syncTelemetry.getStats());
  const [audInfo, setAudInfo] = useState({ endpoint: '', latencyMs: 0, beat: false, active: false });
  const [clockPos, setClockPos] = useState({ posMs: 0, stale: false, mediaDelayMs: 0 });

  const poll = async () => {
    if (document.hidden) return;
    try {
      const [d, e] = await Promise.all([
        ipc.getProcessDiagnostics(),
        ipc.getEnvironmentInfo(),
      ]);
      setDiag(d);
      setEnvInfo(e);
    } catch (err) {
      console.warn('diagnostics poll failed:', err);
    }
    const summary = perfMonitor.getSummary();
    setScenes(summary.scenes);
    setLoops({ active: summary.activeLoops, suspended: summary.suspendedLoops });
    const a = audioBus.get();
    setAudInfo({
      endpoint: a.endpointName || 'Default output',
      latencyMs: a.captureLatencyMs ?? 0,
      beat: a.beat || a.beatStrength > 0.45,
      active: a.active,
    });
    const t = useAppStore.getState().playback.track;
    sharedPlaybackClock.sync(t);
    const snap = sharedPlaybackClock.sample();
    setClockPos({ posMs: snap.positionMs, stale: snap.isStale, mediaDelayMs: Math.round(snap.mediaUpdateDelayMs) });
    setSyncStats(syncTelemetry.getStats());
  };

  useEffect(() => {
    poll();
    const id = window.setInterval(poll, 1200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Performance Diagnostics</h1>
          <p className="page-subtitle">
            Separates scheduler RAF wakeups from actual rendered frames — verify no 240Hz skip-loop waste.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const e = envInfo ?? (await ipc.getEnvironmentInfo());
              const payload = buildSafeDiagnosticReport({
                env: e,
                proc: diag,
                sync: syncTelemetry.getStats(),
                lyricStatus: lyrics?.status ?? 'idle',
                lyricSource: lyrics?.source ?? 'none',
                lyricLineCount: lyrics?.lines.length ?? 0,
                scenes: perfMonitor.getScenes(),
              });
              const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
              downloadTextFile(
                `cadence-diagnostics-${e.isWindows11 ? 'win11' : 'win10'}-${stamp}.json`,
                JSON.stringify(payload, null, 2),
                'application/json',
              );
              showToast('Exported privacy-safe diagnostic report', 'success');
            }}
          >
            <Download size={13} />
            <span>Export Report</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={poll}>
            <RefreshCw size={13} />
            <span>Refresh Now</span>
          </button>
        </div>
      </div>

      {/* Windows 10 / 11 Environment Matrix */}
      {envInfo && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="card-title">
            <Monitor size={15} color="var(--accent-3)" />
            <span>System Environment &amp; Windows Compatibility</span>
            <span className={`badge ${envInfo.isWindows11 ? 'accent' : 'success'}`} style={{ marginLeft: 'auto' }}>
              {envInfo.isWindows11 ? 'Windows 11' : 'Windows 10'} · Build {envInfo.buildNumber}.{envInfo.ubr}
            </span>
          </div>
          <div className="grid-3" style={{ gap: 12, fontSize: 12 }}>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>OS / Runtime / App</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{envInfo.osName} ({envInfo.architecture})</div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Cadence {envInfo.appVersion} · Tauri {envInfo.tauriVersion} · WebView2 {envInfo.webview2Version}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>GPUs &amp; WorkerW Topology</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>
                {envInfo.gpus.map((g) => `${g.name} (${g.driverVersion})`).join(', ') || 'Unknown GPU'}
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Topology: {envInfo.workerwTopology} · Host: {envInfo.wallpaperHostMode}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Displays, Audio &amp; Media</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>
                {envInfo.displays.map((d) => `${d.width}×${d.height}@${d.refreshRateHz || '?'}Hz ${Math.round(d.scaleFactor * 100)}%`).join(' | ') || '—'}
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                {envInfo.audioEndpoints.length} outputs · {envInfo.mediaSessionCount} session(s) ({envInfo.mediaApps.join(', ') || 'none'})
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid-3" style={{ marginBottom: 18 }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--text-muted)' }}>
            <Cpu size={14} color="var(--accent)" /> Main Process RAM
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
            {diag ? `${diag.mainWorkingSetMb.toFixed(1)} MiB` : '—'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
            Total CPU time: {diag ? `${(diag.mainCpuTimeMs / 1000).toFixed(2)}s` : '—'}
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--text-muted)' }}>
            <Layers size={14} color="var(--accent-3)" /> Active Windows / Loops
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
            {diag?.activeWindows ?? 0} <span style={{ fontSize: 15, color: 'var(--text-muted)' }}>/ {loops.active} live · {loops.suspended} paused</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {diag?.windowLabels.join(', ') || 'main'}
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--text-muted)' }}>
            <Activity size={14} color="var(--success)" /> Audio Capture &amp; Endpoint
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
            {diag ? `${diag.audioProcessUs} µs` : '—'} <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>FFT · {audInfo.latencyMs.toFixed(1)} ms cap</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {audInfo.endpoint} · {audInfo.active ? (audInfo.beat ? 'Beat ON' : 'Active') : 'Silent / Idle'}
          </div>
        </div>
      </div>

      {/* Authoritative Clock & Lyric Sync Accuracy */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">
          <Clock size={15} color="var(--accent)" />
          <span>Authoritative Playback Clock &amp; Lyric Sync Error</span>
          <span className={`badge ${clockPos.stale ? 'warning' : 'success'}`} style={{ marginLeft: 'auto' }}>
            {clockPos.stale ? 'Stale GSMTC' : 'Locked'}
          </span>
        </div>
        <div className="grid-3" style={{ gap: 12, fontSize: 12.5 }}>
          <div>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Track &amp; Position</div>
            <div style={{ fontWeight: 600, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {playback.track?.title || 'None'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
              {formatTimeMs(clockPos.posMs)} / {formatTimeMs(playback.track?.durationMs ?? 0)} · lag {clockPos.mediaDelayMs}ms
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Sync Error (Avg / P95 / Max)</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {syncStats.count > 0
                ? `${syncStats.avgErrorMs} / ${syncStats.p95ErrorMs} / ${syncStats.maxErrorMs} ms`
                : 'No transitions yet'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {syncStats.count} transitions · offset {syncStats.lyricOffsetMs}ms
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Lyrics Cache &amp; Last Cue</div>
            <div style={{ fontWeight: 600, marginTop: 2 }}>
              {lyrics?.status ?? 'idle'} ({lyrics?.source ?? 'none'}) · {lyrics?.lines.length ?? 0} lines
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
              {syncStats.count > 0
                ? `Target ${formatTimeMs(syncStats.lastTargetMs)} → Actual ${formatTimeMs(syncStats.lastActualMs)} (${syncStats.lastErrorMs >= 0 ? '+' : ''}${syncStats.lastErrorMs}ms)`
                : 'Waiting for lyric transition'}
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">
          <Gauge size={15} color="var(--accent-2)" />
          <span>Frame-Rate &amp; Quality Controls</span>
        </div>
        <SettingRow label="Show WorkerW Diagnostic HUD" description="Display the compact live telemetry overlay at top-left of the desktop wallpaper">
          <Toggle
            checked={Boolean(settings.general.showDiagHud)}
            onChange={(v) => updateSettings((p) => ({ ...p, general: { ...p.general, showDiagHud: v } }), false)}
          />
        </SettingRow>
        <SettingRow
          label="Wallpaper Frame Rate Cap"
          description="Timer-gated scheduler wakes only near frame deadlines (never polls at 240Hz when capped)"
        >
          <select
            value={settings.wallpaper.fpsLimit}
            onChange={(e) =>
              updateSettings(
                (p) => ({ ...p, wallpaper: { ...p.wallpaper, fpsLimit: Number(e.target.value) as any } }),
                false,
              )
            }
          >
            <option value={30}>30 FPS (Eco)</option>
            <option value={60}>60 FPS (Balanced — Recommended)</option>
            <option value={120}>120 FPS (High)</option>
          </select>
        </SettingRow>
        <SettingRow
          label="Adaptive Resolution Quality"
          description="Steps internal resolution down only when renderMs / actual FPS indicate genuine rendering overload"
        >
          <Toggle
            checked={settings.wallpaper.adaptiveQuality}
            onChange={(v) =>
              updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, adaptiveQuality: v } }), false)
            }
          />
        </SettingRow>
        <SettingRow label="Reduced Motion Mode" description="Limits animation to calm 12 FPS with minimal glow transitions">
          <Toggle
            checked={settings.general.reducedMotion}
            onChange={(v) => updateSettings((p) => ({ ...p, general: { ...p.general, reducedMotion: v } }), false)}
          />
        </SettingRow>
      </div>

      <div className="card">
        <div className="card-title">Scheduler &amp; Frame-Pacing Telemetry (This Window)</div>
        {scenes.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0' }}>
            No animated loops currently active in this window. Visit Overview or hover a gallery preview to sample frame pacing.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '8px 6px' }}>Consumer</th>
                  <th style={{ padding: '8px 6px' }}>Req / Actual FPS</th>
                  <th style={{ padding: '8px 6px' }}>RAF /s</th>
                  <th style={{ padding: '8px 6px' }}>Avg</th>
                  <th style={{ padding: '8px 6px' }}>P50 / P95 / P99</th>
                  <th style={{ padding: '8px 6px' }}>Max</th>
                  <th style={{ padding: '8px 6px' }}>Jitter</th>
                  <th style={{ padding: '8px 6px' }}>Render</th>
                  <th style={{ padding: '8px 6px' }}>Lat</th>
                  <th style={{ padding: '8px 6px' }}>Drop</th>
                  <th style={{ padding: '8px 6px' }}>Scale</th>
                </tr>
              </thead>
              <tbody>
                {scenes.map((s) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', fontVariantNumeric: 'tabular-nums' }}>
                    <td style={{ padding: '8px 6px', fontFamily: 'var(--font-mono)', fontSize: 11 }}>{s.id}</td>
                    <td style={{ padding: '8px 6px', fontWeight: 700 }}>{s.requestedFps} / {s.fps}</td>
                    <td style={{ padding: '8px 6px', color: s.rafCallbacksPerSec <= s.requestedFps * 1.25 ? 'var(--success)' : 'var(--warning)' }}>
                      {s.rafCallbacksPerSec}
                    </td>
                    <td style={{ padding: '8px 6px' }}>{s.avgFrameMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.p50FrameMs} / {s.p95FrameMs} / {s.p99FrameMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.maxFrameMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.jitterMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.renderMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.timerToRafLatencyMs}ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.droppedFrames}</td>
                    <td style={{ padding: '8px 6px' }}>{Math.round(s.qualityScale * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
