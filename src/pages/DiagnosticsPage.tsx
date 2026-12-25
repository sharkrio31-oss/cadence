import React, { useEffect, useState } from 'react';
import { Activity, Cpu, Gauge, Layers, RefreshCw } from 'lucide-react';
import { ipc } from '@/services/ipc';
import { perfMonitor, type ScenePerfSample } from '@/services/perfMonitor';
import { useAppStore } from '@/stores/appStore';
import type { ProcessDiagnostics } from '@/types';
import { SettingRow, Toggle } from '@/components/ui';

export const DiagnosticsPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [diag, setDiag] = useState<ProcessDiagnostics | null>(null);
  const [scenes, setScenes] = useState<ScenePerfSample[]>([]);
  const [loops, setLoops] = useState({ active: 0, suspended: 0 });

  const poll = async () => {
    if (document.hidden) return;
    try {
      const d = await ipc.getProcessDiagnostics();
      setDiag(d);
    } catch (e) {
      console.warn('getProcessDiagnostics failed:', e);
    }
    const summary = perfMonitor.getSummary();
    setScenes(summary.scenes);
    setLoops({ active: summary.activeLoops, suspended: summary.suspendedLoops });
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
        <button type="button" className="btn btn-sm" onClick={poll}>
          <RefreshCw size={13} />
          <span>Refresh Now</span>
        </button>
      </div>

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
            <Activity size={14} color="var(--success)" /> Audio FFT Latency
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
            {diag ? `${diag.audioProcessUs} µs` : '—'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
            Status: {diag?.audioActive ? 'Active' : 'Silent / Idle (IPC throttled)'}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">
          <Gauge size={15} color="var(--accent-2)" />
          <span>Frame-Rate &amp; Quality Controls</span>
        </div>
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
