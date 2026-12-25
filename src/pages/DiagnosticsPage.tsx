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
  const [loops, setLoops] = useState(0);

  const poll = async () => {
    try {
      const d = await ipc.getProcessDiagnostics();
      setDiag(d);
    } catch (e) {
      console.warn('getProcessDiagnostics failed:', e);
    }
    const summary = perfMonitor.getSummary();
    setScenes(summary.scenes);
    setLoops(summary.activeLoops);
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
            Real-time process memory, audio pipeline latency, active animation loops, and frame pacing telemetry.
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
            {diag?.activeWindows ?? 0} <span style={{ fontSize: 16, color: 'var(--text-muted)' }}>/ {loops} RAF</span>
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
          description="Never renders 240 wallpaper frames/sec automatically — keep at 30 or 60 FPS for cool, smooth operation"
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
            <option value={15}>15 FPS (Eco)</option>
            <option value={24}>24 FPS (Cinema)</option>
            <option value={30}>30 FPS (Low-Power)</option>
            <option value={60}>60 FPS (Balanced)</option>
            <option value={120}>120 FPS (Refresh-Aware Cap)</option>
          </select>
        </SettingRow>
        <SettingRow
          label="Adaptive Resolution Quality"
          description="Automatically steps canvas internal resolution down (1.0× → 0.85× → 0.65×) if render time exceeds frame budget"
        >
          <Toggle
            checked={settings.wallpaper.adaptiveQuality}
            onChange={(v) =>
              updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, adaptiveQuality: v } }), false)
            }
          />
        </SettingRow>
        <SettingRow
          label="Reduced Motion Mode"
          description="Lowers wallpaper speed & FPS cap to 12 FPS"
        >
          <Toggle
            checked={settings.general.reducedMotion}
            onChange={(v) => updateSettings((p) => ({ ...p, general: { ...p.general, reducedMotion: v } }), false)}
          />
        </SettingRow>
      </div>

      <div className="card">
        <div className="card-title">Active Scene Telemetry</div>
        {scenes.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0' }}>
            No animated wallpaper scenes are currently running in this window. Hover a theme/wallpaper preview or view Overview to sample frame pacing.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '8px 6px' }}>Scene ID</th>
                  <th style={{ padding: '8px 6px' }}>FPS</th>
                  <th style={{ padding: '8px 6px' }}>Avg Frame</th>
                  <th style={{ padding: '8px 6px' }}>Render</th>
                  <th style={{ padding: '8px 6px' }}>Jitter</th>
                  <th style={{ padding: '8px 6px' }}>Dropped</th>
                  <th style={{ padding: '8px 6px' }}>Scale</th>
                </tr>
              </thead>
              <tbody>
                {scenes.map((s) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', fontVariantNumeric: 'tabular-nums' }}>
                    <td style={{ padding: '8px 6px', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{s.id}</td>
                    <td style={{ padding: '8px 6px', fontWeight: 700 }}>{s.fps}</td>
                    <td style={{ padding: '8px 6px' }}>{s.avgFrameMs} ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.renderMs} ms</td>
                    <td style={{ padding: '8px 6px' }}>{s.jitterMs} ms</td>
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
