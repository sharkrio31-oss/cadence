import React, { useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { DesktopPlayer } from '@/features/visualizer/DesktopPlayer';
import { CLOCK_STYLES, ClockWidget } from '@/features/clock/ClockWidget';
import { BeatGlowOverlay } from '@/features/beat-glow/BeatGlowOverlay';
import { ColorField, SettingRow, SliderField, Toggle } from '@/components/ui';
import type { BeatGlowStyle, DesktopPlayerMode } from '@/types';

export const DesktopPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const monitors = useAppStore((s) => s.monitors);
  const capabilities = useAppStore((s) => s.capabilities);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);

  const posMs = usePlaybackClock(playback.track, 100);
  const [taskbarNote, setTaskbarNote] = useState<string | null>(null);

  const isl = settings.island;
  const dk = settings.desktop;
  const clk = settings.clock;
  const bg = settings.beatGlow;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Island, Desktop &amp; Glow</h1>
          <p className="page-subtitle">
            Configure the Floating Island, desktop player modes, 7 clock styles, Beat Glow, and experimental taskbar appearance.
          </p>
        </div>
      </div>

      {/* Floating Island */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">Floating Island / Top Player</div>
        <div className="grid-2">
          <div>
            <SettingRow label="Enable Floating Island">
              <Toggle
                checked={isl.enabled}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, enabled: v } }))}
              />
            </SettingRow>
            <SettingRow label="Always on Top">
              <Toggle
                checked={isl.alwaysOnTop}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, alwaysOnTop: v } }))}
              />
            </SettingRow>
            <SettingRow label="Hide When Idle">
              <Toggle
                checked={isl.hideWhenIdle}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, hideWhenIdle: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Island Material">
              <select
                value={isl.material}
                onChange={(e) => updateSettings((p) => ({ ...p, island: { ...p.island, material: e.target.value as any } }), false)}
              >
                <option value="glass">Glass</option>
                <option value="frosted">Frosted Blur</option>
                <option value="solid">Solid Dark</option>
                <option value="album-tint">Album Tint</option>
              </select>
            </SettingRow>
            <SettingRow label="Playback Wave Indicator">
              <Toggle
                checked={isl.showPlaybackWave}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, showPlaybackWave: v } }), false)}
              />
            </SettingRow>
          </div>
          <div>
            <SettingRow label="Target Monitor">
              <select
                value={isl.monitorId ?? ''}
                onChange={(e) => updateSettings((p) => ({ ...p, island: { ...p.island, monitorId: e.target.value || null } }))}
              >
                <option value="">Primary Display</option>
                {monitors.map((m) => (
                  <option key={m.id} value={m.id}>{m.friendlyName}</option>
                ))}
              </select>
            </SettingRow>
            <SettingRow label="Horizontal Position">
              <select
                value={isl.align}
                onChange={(e) => updateSettings((p) => ({ ...p, island: { ...p.island, align: e.target.value as any } }))}
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </SettingRow>
            <SettingRow label="Top Offset">
              <SliderField
                value={isl.topOffset}
                min={0}
                max={80}
                step={2}
                display={`${isl.topOffset}px`}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, topOffset: v } }))}
              />
            </SettingRow>
            <SettingRow label="Pill Width / Height">
              <SliderField
                value={isl.collapsedWidth}
                min={160}
                max={340}
                step={10}
                width={78}
                display={`${isl.collapsedWidth}w`}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, collapsedWidth: v } }))}
              />
              <SliderField
                value={isl.collapsedHeight}
                min={30}
                max={58}
                step={2}
                width={70}
                display={`${isl.collapsedHeight}h`}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, collapsedHeight: v } }))}
              />
            </SettingRow>
            <SettingRow label="Animation Speed">
              <SliderField
                value={isl.animationSpeed}
                min={0.5}
                max={2.0}
                step={0.1}
                display={`${isl.animationSpeed.toFixed(1)}×`}
                onChange={(v) => updateSettings((p) => ({ ...p, island: { ...p.island, animationSpeed: v } }), false)}
              />
            </SettingRow>
          </div>
        </div>
      </div>

      {/* Desktop Player Visualizations */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>Desktop Player Presentations</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['turntable', 'sleeve', 'aura', 'none'] as DesktopPlayerMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`btn btn-sm ${dk.playerMode === m ? 'btn-primary' : ''}`}
                onClick={() => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, playerMode: m } }), false)}
              >
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            minHeight: 210,
            borderRadius: 16,
            background: 'radial-gradient(circle at 20% 20%, rgba(124,157,255,0.12), rgba(5,7,13,0.9))',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            marginBottom: 14,
            overflow: 'hidden',
          }}
        >
          {dk.playerMode === 'none' ? (
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Desktop player hidden</span>
          ) : (
            <DesktopPlayer
              mode={dk.playerMode}
              track={playback.track}
              lyrics={lyrics}
              positionMs={posMs}
              lyricSettings={settings.lyrics}
              scale={dk.playerMode === 'aura' ? 0.78 : 0.9}
              opacity={dk.playerOpacity}
            />
          )}
        </div>

        <div className="grid-2">
          <div>
            <SettingRow label="Enable Desktop Overlay">
              <Toggle
                checked={dk.overlayEnabled}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, overlayEnabled: v } }))}
              />
            </SettingRow>
            <SettingRow label="Click-Through Overlay" description="Pass mouse clicks straight through to desktop icons">
              <Toggle
                checked={dk.clickThrough}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, clickThrough: v } }))}
              />
            </SettingRow>
            <SettingRow label="Keep Above Normal Windows">
              <Toggle
                checked={dk.alwaysOnTop}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, alwaysOnTop: v } }))}
              />
            </SettingRow>
          </div>
          <div>
            <SettingRow label="Horizontal Position">
              <SliderField
                value={dk.playerX}
                min={0}
                max={80}
                step={1}
                display={`${dk.playerX}%`}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, playerX: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Vertical Position">
              <SliderField
                value={dk.playerY}
                min={0}
                max={82}
                step={1}
                display={`${dk.playerY}%`}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, playerY: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Scale / Opacity">
              <SliderField
                value={dk.playerScale}
                min={0.5}
                max={1.5}
                step={0.05}
                width={78}
                display={`${dk.playerScale.toFixed(2)}×`}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, playerScale: v } }), false)}
              />
              <SliderField
                value={dk.playerOpacity}
                min={0.25}
                max={1.0}
                step={0.05}
                width={78}
                display={`${Math.round(dk.playerOpacity * 100)}%`}
                onChange={(v) => updateSettings((p) => ({ ...p, desktop: { ...p.desktop, playerOpacity: v } }), false)}
              />
            </SettingRow>
          </div>
        </div>
      </div>

      {/* Clock System (7 styles) */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">Clock System (7 Styles)</div>
        <div className="grid-auto" style={{ marginBottom: 14 }}>
          {CLOCK_STYLES.map((st) => {
            const active = clk.style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => updateSettings((p) => ({ ...p, clock: { ...p.clock, style: st.id } }), false)}
                style={{
                  borderRadius: 12,
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                  background: active ? 'rgba(124,157,255,0.1)' : 'rgba(255,255,255,0.03)',
                  padding: '10px 8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 112,
                  cursor: 'pointer',
                }}
              >
                <div style={{ height: 74, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ClockWidget settings={clk} styleOverride={st.id} preview />
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 600 }}>{st.name}</span>
              </button>
            );
          })}
        </div>
        <div className="grid-2">
          <div>
            <SettingRow label="Show Clock on Desktop">
              <Toggle
                checked={clk.enabled}
                onChange={(v) => updateSettings((p) => ({ ...p, clock: { ...p.clock, enabled: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="24-Hour Format">
              <Toggle
                checked={clk.use24Hour}
                onChange={(v) => updateSettings((p) => ({ ...p, clock: { ...p.clock, use24Hour: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Show Date">
              <Toggle
                checked={clk.showDate}
                onChange={(v) => updateSettings((p) => ({ ...p, clock: { ...p.clock, showDate: v } }), false)}
              />
            </SettingRow>
          </div>
          <div>
            <SettingRow label="Glass Backdrop">
              <Toggle
                checked={clk.glassEffect}
                onChange={(v) => updateSettings((p) => ({ ...p, clock: { ...p.clock, glassEffect: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Scale">
              <SliderField
                value={clk.scale}
                min={0.5}
                max={1.8}
                step={0.05}
                display={`${clk.scale.toFixed(2)}×`}
                onChange={(v) => updateSettings((p) => ({ ...p, clock: { ...p.clock, scale: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Color">
              <ColorField
                value={clk.color}
                onChange={(hex) => updateSettings((p) => ({ ...p, clock: { ...p.clock, color: hex } }), false)}
              />
            </SettingRow>
          </div>
        </div>
      </div>

      {/* Beat Glow & Taskbar */}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">Beat Glow Perimeter</div>
          <div style={{ height: 92, borderRadius: 14, overflow: 'hidden', background: '#05070c', border: '1px solid var(--border-subtle)', marginBottom: 12 }}>
            <BeatGlowOverlay settings={bg} albumPalette={playback.track?.palette} preview />
          </div>
          <SettingRow label="Enable Beat Glow" description="Music-reactive edge glow with soft flash limiter">
            <Toggle
              checked={bg.enabled}
              onChange={(v) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, enabled: v } }))}
            />
          </SettingRow>
          <SettingRow label="Glow Style">
            <select
              value={bg.style}
              onChange={(e) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, style: e.target.value as BeatGlowStyle } }), false)}
            >
              <option value="perimeter">Perimeter</option>
              <option value="corners">Corners</option>
              <option value="aurora">Aurora</option>
              <option value="pulse">Pulse Frame</option>
            </select>
          </SettingRow>
          <SettingRow label="Intensity">
            <SliderField
              value={bg.intensity}
              min={0.1}
              max={1.0}
              step={0.05}
              display={`${Math.round(bg.intensity * 100)}%`}
              onChange={(v) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, intensity: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Thickness">
            <SliderField
              value={bg.thickness}
              min={16}
              max={96}
              step={2}
              display={`${bg.thickness}px`}
              onChange={(v) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, thickness: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Use Album Colors">
            <Toggle
              checked={bg.useAlbumColors}
              onChange={(v) => updateSettings((p) => ({ ...p, beatGlow: { ...p.beatGlow, useAlbumColors: v } }), false)}
            />
          </SettingRow>
        </div>

        <div className="card">
          <div className="card-title">
            <span>Taskbar Appearance</span>
            <span className="badge warning">Experimental</span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 12 }}>
            {capabilities?.taskbarNote ||
              'Uses non-invasive DWM accent policy without DLL injection. Restores cleanly to default on exit.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['default', 'clear', 'blur', 'tint'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn btn-sm ${dk.taskbarMode === mode ? 'btn-primary' : ''}`}
                onClick={async () => {
                  const res = await ipc.setTaskbarAppearance(mode);
                  setTaskbarNote(res.note);
                  updateSettings((p) => ({ ...p, desktop: { ...p.desktop, taskbarMode: mode } }), false);
                  showToast(res.supported ? `Taskbar set to ${mode}` : res.note, res.supported ? 'info' : 'error');
                }}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
          {taskbarNote && (
            <div style={{ marginTop: 12, fontSize: 11.5, color: 'var(--text-secondary)', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.04)' }}>
              {taskbarNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
