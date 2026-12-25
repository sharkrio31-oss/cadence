import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Disc3,
  Headphones,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { formatTemp, formatTimeMs, hexToRgba, weatherLabel } from '@/utils/format';
import { EqIndicator } from '@/components/ui';

type IslandPage = 'player' | 'weather' | 'devices' | 'mixer' | 'brightness';

export const IslandWindow: React.FC = () => {
  const playback = useAppStore((s) => s.playback);
  const settings = useAppStore((s) => s.settings);
  const audioSessions = useAppStore((s) => s.audioSessions);
  const bluetoothDevices = useAppStore((s) => s.bluetoothDevices);
  const monitors = useAppStore((s) => s.monitors);
  const weather = useAppStore((s) => s.weather);
  const refreshAudioSessions = useAppStore((s) => s.refreshAudioSessions);
  const refreshBluetooth = useAppStore((s) => s.refreshBluetooth);
  const refreshMonitors = useAppStore((s) => s.refreshMonitors);
  const refreshWeather = useAppStore((s) => s.refreshWeather);

  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [page, setPage] = useState<IslandPage>('player');

  const track = playback.track;
  const isPlaying = track?.status === 'playing';
  const posMs = usePlaybackClock(track, 120);
  const palette = track?.palette ?? {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#0a0d16',
    light: '#f1f5f9',
    isDark: true,
  };

  const isl = settings.island;

  // Dynamically resize the native frameless window so collapsed state never blocks desktop clicks
  useEffect(() => {
    const w = expanded ? isl.expandedWidth + 24 : isl.collapsedWidth + (hovered ? 48 : 24);
    const h = expanded ? isl.expandedHeight + 24 : isl.collapsedHeight + 16;
    ipc
      .resizeIsland({
        width: w,
        height: h,
        topOffset: isl.topOffset,
        positionAlign: isl.align,
        monitorId: isl.monitorId,
      })
      .catch(() => {});
  }, [expanded, hovered, isl.collapsedWidth, isl.collapsedHeight, isl.expandedWidth, isl.expandedHeight, isl.topOffset, isl.align, isl.monitorId]);

  // Collapse when window loses focus (click outside)
  useEffect(() => {
    const onBlur = () => setExpanded(false);
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  // Load page-specific live Windows data on demand
  useEffect(() => {
    if (!expanded) return;
    if (page === 'mixer') refreshAudioSessions();
    if (page === 'devices') refreshBluetooth();
    if (page === 'brightness') refreshMonitors();
    if (page === 'weather') refreshWeather(false);
  }, [expanded, page]);

  if (isl.hideWhenIdle && !track && !hovered && !expanded) {
    return (
      <div
        onMouseEnter={() => setHovered(true)}
        style={{ width: '100%', height: '100%', background: 'transparent' }}
      />
    );
  }

  const pct = track && track.durationMs > 0 ? Math.min(100, (posMs / track.durationMs) * 100) : 0;
  const animMs = Math.max(110, Math.round(240 / isl.animationSpeed));

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        paddingTop: 4,
        background: 'transparent',
      }}
    >
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => {
          if (!expanded) setExpanded(true);
        }}
        style={{
          width: expanded ? isl.expandedWidth : isl.collapsedWidth + (hovered ? 24 : 0),
          height: expanded ? isl.expandedHeight : isl.collapsedHeight,
          borderRadius: expanded ? 24 : 999,
          background: expanded
            ? `radial-gradient(circle at 18% 12%, ${hexToRgba(palette.dominant, 0.3)}, transparent 55%), rgba(9, 11, 18, 0.94)`
            : 'rgba(8, 10, 16, 0.92)',
          border: `1px solid ${expanded ? hexToRgba(palette.accent, 0.32) : 'rgba(255,255,255,0.14)'}`,
          boxShadow: expanded
            ? `0 22px 54px rgba(0,0,0,0.68), 0 0 28px ${hexToRgba(palette.dominant, 0.18)}`
            : '0 8px 26px rgba(0,0,0,0.52)',
          backdropFilter: 'blur(26px)',
          overflow: 'hidden',
          transition: `all ${animMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          cursor: expanded ? 'default' : 'pointer',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {!expanded ? (
          /* Collapsed Pill */
          <div
            style={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 12px 0 8px',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: Math.max(22, isl.collapsedHeight - 14),
                  height: Math.max(22, isl.collapsedHeight - 14),
                  borderRadius: '50%',
                  overflow: 'hidden',
                  flexShrink: 0,
                  background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {track?.artworkDataUrl ? (
                  <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <Disc3 size={14} color="#fff" />
                )}
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#f4f6fb' }}>
                {track?.title || 'Cadence'}
              </div>
            </div>
            {isl.showPlaybackWave && <EqIndicator playing={isPlaying} color={palette.accent} />}
          </div>
        ) : (
          /* Expanded Multi-Page Island */
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 14 }}>
            {/* Top page bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {(
                  [
                    { id: 'player', icon: Disc3, label: 'Now Playing' },
                    { id: 'weather', icon: Cloud, label: 'Weather' },
                    { id: 'devices', icon: Headphones, label: 'Devices' },
                    { id: 'mixer', icon: Sliders, label: 'Volume' },
                    { id: 'brightness', icon: Sun, label: 'Brightness' },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = page === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      title={tab.label}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPage(tab.id);
                      }}
                      style={{
                        width: 28,
                        height: 26,
                        borderRadius: 8,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: active ? hexToRgba(palette.accent, 0.25) : 'transparent',
                        color: active ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      <Icon size={14} />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(false);
                }}
                style={{ fontSize: 11, color: 'var(--text-muted)', padding: '3px 8px', borderRadius: 6 }}
              >
                Collapse
              </button>
            </div>

            {/* Active Page Body */}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              {page === 'player' && (
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
                  <div style={{ display: 'flex', gap: 13, alignItems: 'center' }}>
                    <div
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: 14,
                        overflow: 'hidden',
                        flexShrink: 0,
                        background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
                        boxShadow: `0 10px 26px ${hexToRgba(palette.dominant, 0.35)}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {track?.artworkDataUrl ? (
                        <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <Disc3 size={28} color="#fff" />
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {track?.title || 'No active media'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {track?.artist || 'Play Spotify, Apple Music, or browser audio'}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        <span className="badge" style={{ fontSize: 10 }}>{track?.sourceAppName || 'Idle'}</span>
                        {track?.album && (
                          <span className="badge" style={{ fontSize: 10, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {track.album}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Progress + seek */}
                  <div style={{ marginTop: 12 }}>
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                      <span>{formatTimeMs(posMs)}</span>
                      <span>{formatTimeMs(track?.durationMs || 0)}</span>
                    </div>
                  </div>

                  {/* Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 8 }}>
                    <button type="button" className="btn btn-icon" onClick={() => ipc.mediaPrevious()} disabled={!track?.canPrevious}>
                      <SkipBack size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-primary"
                      style={{ width: 42, height: 42, background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})` }}
                      onClick={() => ipc.mediaToggle()}
                      disabled={!track}
                    >
                      {isPlaying ? <Pause size={18} /> : <Play size={18} />}
                    </button>
                    <button type="button" className="btn btn-icon" onClick={() => ipc.mediaNext()} disabled={!track?.canNext}>
                      <SkipForward size={16} />
                    </button>
                  </div>
                </div>
              )}

              {page === 'weather' && (
                <div>
                  {!settings.weather.enabled ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '16px 4px', textAlign: 'center' }}>
                      Weather is disabled for privacy. Enable it in Settings → Weather.
                    </div>
                  ) : weather ? (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700 }}>{weather.locationName}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{weatherLabel(weather.currentSymbol)}</div>
                        </div>
                        <div style={{ fontSize: 28, fontWeight: 700 }}>
                          {formatTemp(weather.currentTempC, settings.weather.unit)}
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                        {weather.hours.slice(0, 6).map((h, i) => (
                          <div key={i} style={{ padding: '7px 4px', borderRadius: 10, background: 'rgba(255,255,255,0.05)', textAlign: 'center' }}>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                              {new Date(h.timeIso).getHours()}:00
                            </div>
                            <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 4 }}>
                              {formatTemp(h.temperatureC, settings.weather.unit)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 12, textAlign: 'center' }}>Loading forecast…</div>
                  )}
                </div>
              )}

              {page === 'devices' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {bluetoothDevices.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 14, textAlign: 'center' }}>
                      No connected Bluetooth audio devices detected.
                    </div>
                  ) : (
                    bluetoothDevices.map((d) => (
                      <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.045)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <Headphones size={15} color={palette.accent} />
                          <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {d.name}
                          </div>
                        </div>
                        <span className="badge" style={{ fontSize: 10 }}>
                          {d.batteryAvailable ? `${d.batteryPercent}%` : 'Connected'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {page === 'mixer' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {audioSessions.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 14, textAlign: 'center' }}>
                      No active audio sessions found.
                    </div>
                  ) : (
                    audioSessions.slice(0, 6).map((s) => (
                      <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            await ipc.setAudioSessionMute(s.id, !s.muted);
                            refreshAudioSessions();
                          }}
                          style={{ color: s.muted ? 'var(--danger)' : 'var(--text-secondary)' }}
                        >
                          {s.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        </button>
                        <div style={{ fontSize: 12, width: 105, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {s.name}
                        </div>
                        <input
                          type="range"
                          className="cadence-slider"
                          style={{ flex: 1 }}
                          min={0}
                          max={1}
                          step={0.02}
                          value={s.volume}
                          onChange={async (e) => {
                            const v = parseFloat(e.target.value);
                            await ipc.setAudioSessionVolume(s.id, v);
                            refreshAudioSessions();
                          }}
                        />
                        <span style={{ fontSize: 10.5, width: 32, textAlign: 'right', color: 'var(--text-muted)' }}>
                          {Math.round(s.volume * 100)}%
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {page === 'brightness' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {monitors.map((m) => (
                    <div key={m.id} style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.045)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                        <span style={{ fontWeight: 600 }}>{m.friendlyName}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                          {m.brightnessSupported ? `${m.brightness ?? 0}%` : 'Unsupported'}
                        </span>
                      </div>
                      {m.brightnessSupported ? (
                        <input
                          type="range"
                          className="cadence-slider"
                          style={{ width: '100%' }}
                          min={0}
                          max={100}
                          value={m.brightness ?? 50}
                          onChange={async (e) => {
                            const val = parseInt(e.target.value, 10);
                            await ipc.setMonitorBrightness(m.id, val).catch(() => {});
                            refreshMonitors();
                          }}
                        />
                      ) : (
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          DDC/CI hardware brightness unavailable on this display.
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {/* Tiny subtle progress hairline along bottom edge */}
            <div style={{ height: 2, background: 'rgba(255,255,255,0.06)', borderRadius: 99, marginTop: 8, overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: palette.accent, transition: 'width 150ms linear' }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
