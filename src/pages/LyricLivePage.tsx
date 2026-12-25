import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Eye, Monitor, Pause, Play, Sparkles, Square } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import type {
  LyricLiveModeId,
  LyricLiveMoodProfile,
  LyricLiveSettings,
  WallpaperSceneId,
} from '@/types';
import { audioBus } from '@/services/audioBus';
import { WALLPAPER_SCENES } from '@/features/wallpaper/registry';
import { LYRIC_LIVE_MODES, MOOD_PROFILES } from '@/features/lyric-live/types';
import { LyricLiveCanvas } from '@/features/lyric-live/LyricLiveCanvas';
import { VisualizerBrowser } from '@/features/visualizers/VisualizerBrowser';
import { ColorField, SettingRow, SliderField, Toggle } from '@/components/ui';
import {
  computePlaybackPositionMs,
  describeLyricsSyncMode,
  findActiveLineIndex,
} from '@/utils/lyricsSync';
import { formatTimeMs } from '@/utils/format';

const FONT_OPTIONS = [
  { label: 'Inter / Segoe UI Variable', value: 'Inter, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif' },
  { label: 'Geometric Sans (Poppins / Century)', value: 'Poppins, Century Gothic, Segoe UI, sans-serif' },
  { label: 'Editorial Serif (Georgia)', value: 'Georgia, Cambria, Times New Roman, serif' },
  { label: 'Tech Monospace (Cascadia / Consolas)', value: 'Cascadia Code, Consolas, ui-monospace, monospace' },
];

export const LyricLivePage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const monitors = useAppStore((s) => s.monitors);
  const wallpaperStatus = useAppStore((s) => s.wallpaperStatus);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);

  const ll = settings.lyricLive;
  const [tab, setTab] = useState<'studio' | 'browser'>('studio');
  const [previewOverride, setPreviewOverride] = useState<LyricLiveSettings | null>(null);
  const [forceDemo, setForceDemo] = useState(false);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [diag, setDiag] = useState({
    posMs: 0,
    audioActive: false,
    audioSynthetic: false,
    audioAgeMs: -1,
    rms: 0,
    bass: 0,
    mid: 0,
    high: 0,
    beat: false,
  });

  // Throttled 350ms diagnostic sampler (never drives Canvas frames or causes 30–60Hz re-renders)
  useEffect(() => {
    const id = window.setInterval(() => {
      const a = audioBus.get();
      const t = useAppStore.getState().playback.track;
      setDiag({
        posMs: computePlaybackPositionMs(t, Date.now()),
        audioActive: a.active,
        audioSynthetic: a.isSynthetic,
        audioAgeMs: audioBus.getLastEventAgeMs(),
        rms: a.rms,
        bass: a.bass,
        mid: a.mid,
        high: a.high,
        beat: a.beat || a.beatStrength > 0.45,
      });
    }, 350);
    return () => window.clearInterval(id);
  }, []);

  const lineCount = lyrics?.lines.length ?? 0;
  const firstLineMs = lineCount > 0 ? lyrics!.lines[0].timeMs : null;
  const lastLineMs = lineCount > 0 ? lyrics!.lines[lineCount - 1].timeMs : null;
  const activeIdx = findActiveLineIndex(lyrics?.lines ?? [], diag.posMs, lyrics?.offsetMs ?? 0);
  const activeText = activeIdx >= 0 && lyrics?.lines[activeIdx] ? lyrics.lines[activeIdx].text : '';

  const hasLiveSyncedLyrics = Boolean(
    playback.track &&
      lyrics &&
      lyrics.lines.length > 0 &&
      (lyrics.status === 'syncedWord' || lyrics.status === 'syncedLine'),
  );
  const effectiveDemo = forceDemo || !hasLiveSyncedLyrics;

  const activeModeMeta = useMemo(
    () => LYRIC_LIVE_MODES.find((m) => m.id === ll.mode) ?? LYRIC_LIVE_MODES[0],
    [ll.mode],
  );

  const patchLyricLive = (patch: Partial<LyricLiveSettings>, syncWindows = false) => {
    updateSettings(
      (p) => ({
        ...p,
        lyricLive: { ...p.lyricLive, ...patch },
      }),
      syncWindows,
    );
  };

  const toggleDesktop = () => {
    const nextEnabled = !ll.enabled;
    patchLyricLive({ enabled: nextEnabled }, true);
    showToast(
      nextEnabled
        ? `LyricLive (${activeModeMeta.name}) applied to desktop`
        : 'LyricLive stopped — standard wallpaper restored',
      'info',
    );
  };

  const timingLabel = effectiveDemo
    ? 'Demo Sequence'
    : lyrics?.hasWordSync
      ? 'Word-Synced'
      : lyrics?.status === 'syncedLine'
        ? 'Line-Synced'
        : 'Environment Only';

  const timingBadgeClass = effectiveDemo
    ? ''
    : lyrics?.hasWordSync
      ? 'success'
      : 'accent';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">LyricLive</h1>
          <p className="page-subtitle">
            Unified single-canvas music wallpaper where lyrics, particles, lighting, and waves react together behind desktop icons.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`badge ${ll.enabled ? 'success' : ''}`}>
            Desktop: {ll.enabled ? wallpaperStatus : 'off'}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setForceDemo((v) => !v)}
            title="Switch preview between live track lyrics and built-in word-synced demo"
          >
            <Eye size={13} />
            <span>{forceDemo ? 'Use Live Track' : 'Preview Demo'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${ll.enabled ? 'btn-danger' : 'btn-primary'}`}
            onClick={toggleDesktop}
          >
            {ll.enabled ? <Square size={12} /> : <Play size={12} />}
            <span>{ll.enabled ? 'Stop LyricLive' : 'Apply to Desktop'}</span>
          </button>
        </div>
      </div>

      {/* Unified Live Composition Preview */}
      <div
        className="card"
        style={{
          padding: 0,
          overflow: 'hidden',
          marginBottom: 18,
          position: 'relative',
          aspectRatio: '16 / 9',
          maxHeight: 420,
          width: '100%',
          background: '#05070d',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <LyricLiveCanvas
          track={playback.track}
          lyrics={lyrics}
          settings={previewOverride ?? ll}
          reducedMotion={settings.general.reducedMotion}
          paused={previewPaused}
          previewDemo={effectiveDemo}
          perfId="lyric-live-preview"
        />

        {/* Top subtle status pills */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              className="badge"
              style={{
                background: 'rgba(5, 7, 13, 0.72)',
                backdropFilter: 'blur(8px)',
                borderColor: 'rgba(255,255,255,0.14)',
              }}
            >
              <Sparkles size={11} style={{ marginRight: 4, color: activeModeMeta.accentHint }} />
              {activeModeMeta.name}
            </span>
            <span
              className={`badge ${timingBadgeClass}`}
              style={{
                background: 'rgba(5, 7, 13, 0.72)',
                backdropFilter: 'blur(8px)',
              }}
            >
              {timingLabel}
            </span>
            <span
              className="badge"
              style={{
                background: 'rgba(5, 7, 13, 0.72)',
                backdropFilter: 'blur(8px)',
                borderColor: 'rgba(255,255,255,0.12)',
              }}
            >
              {ll.fpsLimit} FPS{ll.adaptiveQuality ? ' · Adaptive' : ''}
            </span>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            style={{
              pointerEvents: 'auto',
              background: 'rgba(5, 7, 13, 0.72)',
              backdropFilter: 'blur(8px)',
              borderColor: 'rgba(255,255,255,0.16)',
            }}
            onClick={() => setPreviewPaused((v) => !v)}
          >
            {previewPaused ? <Play size={12} /> : <Pause size={12} />}
            <span>{previewPaused ? 'Resume' : 'Pause'}</span>
          </button>
        </div>

        {/* Bottom notice when showing demo fallback */}
        {effectiveDemo && (
          <div
            style={{
              position: 'absolute',
              bottom: 10,
              right: 12,
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 11,
              color: 'rgba(255,255,255,0.78)',
              background: 'rgba(5, 7, 13, 0.68)',
              border: '1px solid rgba(255,255,255,0.12)',
              pointerEvents: 'none',
            }}
          >
            {forceDemo
              ? 'Showing demo word-synced lyrics'
              : playback.track
                ? 'No synced lyrics for current track — previewing demo sequence'
                : 'No track playing — previewing demo sequence'}
          </div>
        )}
      </div>

      {ll.enabled && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            borderColor: 'rgba(124, 157, 255, 0.28)',
            background: 'rgba(124, 157, 255, 0.06)',
            fontSize: 12.5,
            color: 'var(--text-secondary)',
          }}
        >
          <Monitor size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
          <span>
            LyricLive is driving the single <strong>WorkerW</strong> desktop wallpaper window directly — no extra floating lyrics window is spawned. Disable LyricLive anytime to return to your standard wallpaper scene.
          </span>
        </div>
      )}

      {/* Studio vs Visualizer Browser Sub-tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'studio' ? 'btn-primary' : ''}`}
          onClick={() => {
            setTab('studio');
            setPreviewOverride(null);
          }}
        >
          Studio Controls
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'browser' ? 'btn-primary' : ''}`}
          onClick={() => setTab('browser')}
        >
          Visualizer Browser
        </button>
        {previewOverride && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPreviewOverride(null)}
          >
            Clear Preview ({previewOverride.mode})
          </button>
        )}
      </div>

      {tab === 'browser' ? (
        <VisualizerBrowser onPreview={(cfg) => setPreviewOverride(cfg)} />
      ) : (
      <>
      {/* 8 Original Visual Modes */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
          Visual Modes (8)
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
            gap: 10,
          }}
        >
          {LYRIC_LIVE_MODES.map((m) => {
            const active = ll.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className="card"
                onClick={() => patchLyricLive({ mode: m.id as LyricLiveModeId })}
                style={{
                  textAlign: 'left',
                  padding: '12px 14px',
                  cursor: 'pointer',
                  transition: 'border-color 140ms ease, background 140ms ease, transform 140ms ease',
                  borderColor: active ? m.accentHint : 'var(--border-subtle)',
                  background: active
                    ? 'linear-gradient(180deg, rgba(255,255,255,0.065), rgba(255,255,255,0.02))'
                    : 'var(--bg-card)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text-primary)' }}>
                    {m.name}
                  </span>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: m.accentHint,
                      boxShadow: active ? `0 0 10px ${m.accentHint}` : 'none',
                    }}
                  />
                </div>
                <div style={{ fontSize: 11.5, color: m.accentHint, marginBottom: 5, fontWeight: 500 }}>
                  {m.tagline}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {m.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Controls */}
      <div className="grid-2" style={{ gap: 16 }}>
        {/* Left: Environment & Audio Reactivity */}
        <div className="card">
          <div style={{ fontSize: 14, fontWeight: 650, marginBottom: 10 }}>Environment &amp; Reactivity</div>

          <SettingRow
            label="Background Layer"
            description="Blend integrated mode art or layer inside any of the 10 procedural scenes"
          >
            <select
              className="cadence-select"
              value={ll.backgroundScene}
              onChange={(e) =>
                patchLyricLive({
                  backgroundScene: e.target.value as 'integrated' | WallpaperSceneId,
                })
              }
            >
              <option value="integrated">Integrated Mode Backdrop</option>
              {WALLPAPER_SCENES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </SettingRow>

          <SettingRow
            label="Mood Profile"
            description="Adjusts visual pacing using measurable audio energy (no fake emotion detection)"
          >
            <select
              className="cadence-select"
              value={ll.moodProfile}
              onChange={(e) =>
                patchLyricLive({ moodProfile: e.target.value as LyricLiveMoodProfile })
              }
            >
              {MOOD_PROFILES.map((mp) => (
                <option key={mp.id} value={mp.id}>
                  {mp.name}
                </option>
              ))}
            </select>
          </SettingRow>

          <SettingRow label="Animation Intensity" description="Motion range of glyphs, waves, and camera drift">
            <SliderField
              value={ll.animationIntensity}
              min={0.2}
              max={1.5}
              step={0.05}
              display={`${Math.round(ll.animationIntensity * 100)}%`}
              onChange={(v) => patchLyricLive({ animationIntensity: v })}
            />
          </SettingRow>

          <SettingRow label="Audio Sensitivity" description="How strongly WASAPI bass, mids, treble &amp; beats drive visuals">
            <SliderField
              value={ll.audioSensitivity}
              min={0.2}
              max={2.0}
              step={0.05}
              display={`${ll.audioSensitivity.toFixed(2)}×`}
              onChange={(v) => patchLyricLive({ audioSensitivity: v })}
            />
          </SettingRow>

          <SettingRow label="Environmental Intensity" description="Contrast and visibility of background rings, horizon, and ink">
            <SliderField
              value={ll.environmentalIntensity}
              min={0.2}
              max={1.5}
              step={0.05}
              display={`${Math.round(ll.environmentalIntensity * 100)}%`}
              onChange={(v) => patchLyricLive({ environmentalIntensity: v })}
            />
          </SettingRow>

          <SettingRow label="Particle Density" description="Stars, sparks, and glyph-assembling dust count">
            <SliderField
              value={ll.particleDensity}
              min={0.3}
              max={1.5}
              step={0.05}
              display={`${Math.round(ll.particleDensity * 100)}%`}
              onChange={(v) => patchLyricLive({ particleDensity: v })}
            />
          </SettingRow>

          <SettingRow label="Word Transition Speed" description="How rapidly words pop, glide, and settle">
            <SliderField
              value={ll.wordTransitionSpeed}
              min={0.5}
              max={1.8}
              step={0.05}
              display={`${ll.wordTransitionSpeed.toFixed(2)}×`}
              onChange={(v) => patchLyricLive({ wordTransitionSpeed: v })}
            />
          </SettingRow>

          {monitors.length > 0 && (
            <SettingRow label="Desktop Monitor" description="Target display for the WorkerW wallpaper host">
              <select
                className="cadence-select"
                value={settings.wallpaper.monitorId ?? ''}
                onChange={(e) =>
                  updateSettings(
                    (p) => ({
                      ...p,
                      wallpaper: {
                        ...p.wallpaper,
                        monitorId: e.target.value || null,
                      },
                    }),
                    ll.enabled,
                  )
                }
              >
                <option value="">Primary Monitor</option>
                {monitors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.friendlyName} ({m.width}×{m.height})
                  </option>
                ))}
              </select>
            </SettingRow>
          )}
        </div>

        {/* Right: Typography, Palette & Performance */}
        <div className="card">
          <div style={{ fontSize: 14, fontWeight: 650, marginBottom: 10 }}>Typography, Palette &amp; Performance</div>

          <SettingRow label="Font Family" description="Rendered cleanly on the shared Canvas2D layer">
            <select
              className="cadence-select"
              value={ll.fontFamily}
              onChange={(e) => patchLyricLive({ fontFamily: e.target.value })}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </SettingRow>

          <SettingRow label="Font Weight" description="400 regular up to 800 bold">
            <SliderField
              value={ll.fontWeight}
              min={400}
              max={800}
              step={100}
              display={`${ll.fontWeight}`}
              onChange={(v) => patchLyricLive({ fontWeight: v })}
            />
          </SettingRow>

          <SettingRow label="Base Font Size" description="Auto-scales to keep long lines inside viewport">
            <SliderField
              value={ll.fontSize}
              min={26}
              max={68}
              step={1}
              display={`${ll.fontSize}px`}
              onChange={(v) => patchLyricLive({ fontSize: v })}
            />
          </SettingRow>

          <SettingRow label="Vertical Position" description="Anchor point on screen (20% top to 80% lower)">
            <SliderField
              value={ll.positionY}
              min={20}
              max={80}
              step={1}
              display={`${ll.positionY}%`}
              onChange={(v) => patchLyricLive({ positionY: v })}
            />
          </SettingRow>

          <SettingRow label="Composition Scale" description="Overall typography &amp; focal-element scale">
            <SliderField
              value={ll.scale}
              min={0.65}
              max={1.35}
              step={0.05}
              display={`${Math.round(ll.scale * 100)}%`}
              onChange={(v) => patchLyricLive({ scale: v })}
            />
          </SettingRow>

          <SettingRow label="Use Album Artwork Colors" description="Smoothly crossfades palette (~1.4s) when tracks change">
            <Toggle
              checked={ll.useAlbumColors}
              onChange={(v) => patchLyricLive({ useAlbumColors: v })}
              ariaLabel="Use album artwork colors"
            />
          </SettingRow>

          {!ll.useAlbumColors && (
            <SettingRow label="Custom Palette" description="Primary, Accent, and Secondary colors">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <ColorField
                  value={ll.customPrimaryColor}
                  onChange={(c) => patchLyricLive({ customPrimaryColor: c })}
                />
                <ColorField
                  value={ll.customAccentColor}
                  onChange={(c) => patchLyricLive({ customAccentColor: c })}
                />
                <ColorField
                  value={ll.customSecondaryColor}
                  onChange={(c) => patchLyricLive({ customSecondaryColor: c })}
                />
              </div>
            </SettingRow>
          )}

          <SettingRow label="Show Track Caption" description="Subtle bottom-left song title &amp; artist metadata">
            <Toggle
              checked={ll.showTrackInfo}
              onChange={(v) => patchLyricLive({ showTrackInfo: v })}
              ariaLabel="Show track caption"
            />
          </SettingRow>

          <SettingRow label="Show Artwork Core" description="Render album cover inside Orbit mode&apos;s energy core">
            <Toggle
              checked={ll.showArtworkCore}
              onChange={(v) => patchLyricLive({ showArtworkCore: v })}
              ariaLabel="Show artwork core"
            />
          </SettingRow>

          <SettingRow label="Target Frame Rate" description="Deadline-based scheduler (avoids 240Hz RAF polling)">
            <select
              className="cadence-select"
              value={ll.fpsLimit}
              onChange={(e) =>
                patchLyricLive({ fpsLimit: parseInt(e.target.value, 10) as 30 | 60 | 120 })
              }
            >
              <option value={30}>30 FPS (Eco)</option>
              <option value={60}>60 FPS (Balanced)</option>
              <option value={120}>120 FPS (High)</option>
            </select>
          </SettingRow>

          <SettingRow label="Adaptive Resolution" description="Scales render buffer down only if real render time spikes">
            <Toggle
              checked={ll.adaptiveQuality}
              onChange={(v) => patchLyricLive({ adaptiveQuality: v })}
              ariaLabel="Adaptive resolution"
            />
          </SettingRow>
        </div>
      </div>

      {/* Live Pipeline Diagnostics */}
      <div className="card" style={{ marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={15} color="var(--accent)" />
            <span style={{ fontSize: 14, fontWeight: 650 }}>Pipeline Diagnostics</span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className={`badge ${diag.audioActive ? 'success' : ''}`}>
              Audio: {diag.audioActive ? (diag.audioSynthetic ? 'Synthetic Test' : 'WASAPI Loopback') : 'Inactive'}
            </span>
            <span className={`badge ${lyrics?.hasWordSync ? 'success' : lineCount > 0 ? 'accent' : ''}`}>
              Lyrics: {describeLyricsSyncMode(lyrics)}
            </span>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 14, fontSize: 12.5 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ color: 'var(--text-secondary)', fontWeight: 600, fontSize: 11.5, textTransform: 'uppercase' }}>
              Lyric Timeline &amp; Sync
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>Parsed Lines</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{lineCount}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>First / Last Timestamp</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {firstLineMs !== null && lastLineMs !== null
                  ? `${formatTimeMs(firstLineMs)} → ${formatTimeMs(lastLineMs)}`
                  : '—'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>Playback Position</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatTimeMs(diag.posMs)} / {formatTimeMs(playback.track?.durationMs ?? 0)} ({playback.track?.status ?? 'none'})
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>Active Index</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {lineCount === 0 ? '—' : activeIdx >= 0 ? `${activeIdx + 1} / ${lineCount}` : 'Before line 1'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>Source / Offset</span>
              <span>{lyrics?.source ?? 'none'} · {(lyrics?.offsetMs ?? 0) >= 0 ? `+${lyrics?.offsetMs ?? 0}` : lyrics?.offsetMs}ms</span>
            </div>
            <div
              style={{
                marginTop: 2,
                padding: '6px 9px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.035)',
                border: '1px solid var(--border-subtle)',
                color: activeText ? 'var(--text-primary)' : 'var(--text-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={activeText || 'No active lyric line'}
            >
              {activeText || (lineCount > 0 ? '(Waiting / instrumental gap)' : 'No synchronized lyrics loaded')}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600, fontSize: 11.5, textTransform: 'uppercase' }}>
                Real-Time Audio Bus
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {diag.audioAgeMs >= 0 ? `Updated ${Math.round(diag.audioAgeMs)}ms ago` : 'No frames yet'}
              </span>
            </div>
            {[
              { label: 'RMS', val: diag.rms, color: '#94a3b8' },
              { label: 'Bass', val: diag.bass, color: '#f43f5e' },
              { label: 'Mid', val: diag.mid, color: '#a78bfa' },
              { label: 'High', val: diag.high, color: '#22d3ee' },
            ].map((m) => (
              <div key={m.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 34, color: 'var(--text-muted)', fontSize: 11.5 }}>{m.label}</span>
                <div style={{ flex: 1, height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, Math.round(m.val * 100))}%`,
                      background: m.color,
                      transition: 'width 140ms linear',
                    }}
                  />
                </div>
                <span style={{ width: 34, textAlign: 'right', fontSize: 11, fontVariantNumeric: 'tabular-nums', color: 'var(--text-secondary)' }}>
                  {Math.round(m.val * 100)}%
                </span>
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 99,
                  background: diag.beat ? '#fb7185' : 'rgba(255,255,255,0.18)',
                  boxShadow: diag.beat ? '0 0 10px #fb7185' : 'none',
                  transition: 'background 100ms ease',
                }}
              />
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                {diag.beat ? 'Beat / onset detected' : 'Listening for beat onset'}
              </span>
            </div>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
