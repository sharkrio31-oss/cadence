import React from 'react';
import {
  Activity,
  Disc3,
  Layers,
  MonitorPlay,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Tv2,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { formatTimeMs, hexToRgba } from '@/utils/format';
import { describeLyricsSyncMode } from '@/utils/lyricsSync';
import { Toggle } from '@/components/ui';
import { WallpaperCanvas } from '@/features/wallpaper/WallpaperCanvas';
import { DEFAULT_SCENE_CONFIG } from '@/types';

export const OverviewPage: React.FC = () => {
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const audio = useAppStore((s) => s.audio);
  const settings = useAppStore((s) => s.settings);
  const wallpaperStatus = useAppStore((s) => s.wallpaperStatus);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveNav = useAppStore((s) => s.setActiveNav);

  const track = playback.track;
  const isPlaying = track?.status === 'playing';
  const posMs = usePlaybackClock(track, 100);
  const palette = track?.palette ?? {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#090b12',
    light: '#f1f5f9',
    isDark: true,
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="page-subtitle">
            Real-time Windows media detection, audio-reactive visuals, and desktop overlays.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => ipc.mediaRefresh()}>
            <RefreshCw size={13} />
            <span>Refresh Media</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => ipc.setAmbientMode(true, settings.wallpaper.monitorId)}
          >
            <Tv2 size={13} />
            <span>Launch Ambient</span>
          </button>
        </div>
      </div>

      {/* Hero Now Playing Card */}
      <div
        className="card"
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: 24,
          marginBottom: 18,
          background: `radial-gradient(circle at 12% 30%, ${hexToRgba(palette.dominant, 0.32)}, transparent 52%), radial-gradient(circle at 90% 80%, ${hexToRgba(palette.accent, 0.2)}, transparent 54%), var(--bg-elevated)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 112,
              height: 112,
              borderRadius: 18,
              overflow: 'hidden',
              flexShrink: 0,
              background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
              boxShadow: `0 16px 38px ${hexToRgba(palette.dominant, 0.38)}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {track?.artworkDataUrl ? (
              <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Disc3 size={44} color="rgba(255,255,255,0.82)" />
            )}
          </div>

          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className={`badge ${isPlaying ? 'success' : ''}`}>
                {isPlaying ? 'Playing' : track ? 'Paused' : 'Standby'}
              </span>
              {track?.sourceAppName && <span className="badge accent">{track.sourceAppName}</span>}
              <span className="badge">{describeLyricsSyncMode(lyrics)}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {track?.title || 'No media session playing'}
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 3 }}>
              {track ? `${track.artist}${track.album ? ` · ${track.album}` : ''}` : 'Start Spotify, Apple Music, or browser media playback to begin.'}
            </div>

            <div style={{ marginTop: 14, maxWidth: 520 }}>
              <input
                type="range"
                className="cadence-slider"
                style={{ width: '100%' }}
                min={0}
                max={track?.durationMs || 100}
                value={Math.min(posMs, track?.durationMs || 100)}
                disabled={!track?.canSeek}
                onChange={(e) => ipc.mediaSeek(Number(e.target.value))}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                <span>{formatTimeMs(posMs)}</span>
                <span>{formatTimeMs(track?.durationMs || 0)}</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn btn-icon" onClick={() => ipc.mediaPrevious()} disabled={!track?.canPrevious}>
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-primary"
              style={{ width: 48, height: 48, background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})` }}
              onClick={() => ipc.mediaToggle()}
              disabled={!track}
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button type="button" className="btn btn-icon" onClick={() => ipc.mediaNext()} disabled={!track?.canNext}>
              <SkipForward size={16} />
            </button>
          </div>
        </div>

        {/* Active session picker when multiple apps exist */}
        {playback.sessions.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Media source:</span>
            <button
              type="button"
              className={`btn btn-sm ${settings.music.preferredSessionId === null ? 'btn-primary' : ''}`}
              onClick={() => updateSettings((p) => ({ ...p, music: { ...p.music, preferredSessionId: null } }), false)}
            >
              Auto
            </button>
            {playback.sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`btn btn-sm ${settings.music.preferredSessionId === s.id ? 'btn-primary' : ''}`}
                onClick={() => updateSettings((p) => ({ ...p, music: { ...p.music, preferredSessionId: s.id } }), false)}
              >
                {s.appName}
                {s.status === 'playing' ? ' ●' : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick Toggle Cards */}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="card-title">
            <Layers size={15} color="var(--accent)" />
            <span>Companion Modules</span>
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Floating Island</div>
              <div className="setting-desc">Top-edge compact pill expanding into multi-page controls</div>
            </div>
            <Toggle
              checked={settings.island.enabled}
              onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, enabled: v } }))}
            />
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Live Wallpaper Engine</div>
              <div className="setting-desc">
                Procedural animated scenes behind desktop icons ({wallpaperStatus})
              </div>
            </div>
            <Toggle
              checked={settings.wallpaper.enabled}
              onChange={(v) => updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, enabled: v } }))}
            />
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Desktop Player &amp; Clock Overlay</div>
              <div className="setting-desc">Turntable / Sleeve / Aura player + clock widget</div>
            </div>
            <Toggle
              checked={settings.desktop.overlayEnabled}
              onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, overlayEnabled: v } }))}
            />
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Beat Glow Perimeter</div>
              <div className="setting-desc">Flash-limited screen-edge glow reactive to WASAPI audio</div>
            </div>
            <Toggle
              checked={settings.beatGlow.enabled}
              onChange={(v) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, enabled: v } }))}
            />
          </div>
        </div>

        {/* Live Wallpaper + Audio Reactive Preview */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <MonitorPlay size={15} color="var(--accent-3)" />
              <span>Active Wallpaper Preview</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => setActiveNav('wallpapers')}>
              Open Gallery
            </button>
          </div>
          <div style={{ height: 152, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
            <WallpaperCanvas
              sceneId={settings.wallpaper.activeId}
              config={settings.wallpaper.perScene[settings.wallpaper.activeId] ?? DEFAULT_SCENE_CONFIG}
              audio={audio}
              albumPalette={track?.palette}
              isPlaying={isPlaying}
              fpsLimit={24}
              reducedMotion={settings.general.reducedMotion}
            />
          </div>

          {/* Compact live spectrum readout */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Activity size={12} color="var(--accent)" />
                {audio.isSynthetic ? 'Synthetic Test Signal' : audio.active ? 'WASAPI Loopback Live' : 'Audio Idle'}
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                Bass {Math.round(audio.bass * 100)}% · Mid {Math.round(audio.mid * 100)}% · High {Math.round(audio.high * 100)}%
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 34, padding: '4px 6px', borderRadius: 8, background: 'rgba(255,255,255,0.03)' }}>
              {audio.spectrum.map((v, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: `${Math.max(8, Math.round(v * 100))}%`,
                    borderRadius: 4,
                    background: `linear-gradient(to top, ${palette.dominant}, ${palette.accent})`,
                    transition: 'height 70ms linear',
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Quick shortcut footer */}
      <div className="grid-3">
        <button type="button" className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setActiveNav('lyrics')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Sparkles size={15} color="var(--accent-2)" />
            <span>14 Lyric Styles</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            LRCLIB synced lyrics, word-timing support, manual offset &amp; LRC import.
          </div>
        </button>
        <button type="button" className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setActiveNav('system')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Activity size={15} color="var(--success)" />
            <span>Windows Integration</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Per-app volume mixer, DDC/CI brightness, Bluetooth battery &amp; weather.
          </div>
        </button>
        <button type="button" className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setActiveNav('diary')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Disc3 size={15} color="var(--accent-3)" />
            <span>Local Listening Diary</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            100% local SQLite history with weekly recap, search &amp; JSON/CSV export.
          </div>
        </button>
      </div>
    </div>
  );
};
