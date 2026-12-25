import React, { useEffect, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import { audioBus } from '@/services/audioBus';
import { perfMonitor } from '@/services/perfMonitor';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { computePlaybackPositionMs, findActiveLineIndex } from '@/utils/lyricsSync';
import { DEFAULT_SCENE_CONFIG } from '@/types';
import { WallpaperCanvas } from '@/features/wallpaper/WallpaperCanvas';
import { LyricLiveCanvas } from '@/features/lyric-live/LyricLiveCanvas';
import { LyricRenderer } from '@/features/lyrics/LyricRenderer';

export const WallpaperWindow: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const customWallpapers = useAppStore((s) => s.customWallpapers);
  const [fsPaused, setFsPaused] = useState(false);
  const [hud, setHud] = useState('');
  const showDiagHud = Boolean(settings.general.showDiagHud);

  // Only drive React-level playback clock when the legacy separate LyricRenderer is used.
  // LyricLiveCanvas advances its own clock internally with zero React re-renders.
  const lyricLiveActive = settings.lyricLive.enabled;
  const posMs = usePlaybackClock(lyricLiveActive ? null : playback.track, 90);

  // Check fullscreen games/apps at a calm 2.5s interval to save GPU/CPU
  useEffect(() => {
    if (!settings.wallpaper.pauseOnFullscreen) {
      setFsPaused(false);
      return;
    }
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const fs = await ipc.isFullscreenActive();
        setFsPaused(fs);
      } catch (e) {
        console.warn('isFullscreenActive check failed:', e);
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [settings.wallpaper.pauseOnFullscreen]);

  // Optional on-screen diagnostic HUD inside the actual WorkerW window (toggled in Diagnostics)
  useEffect(() => {
    if (!showDiagHud) {
      setHud('');
      return;
    }
    const id = window.setInterval(() => {
      const s = useAppStore.getState();
      const a = audioBus.get();
      const age = audioBus.getLastEventAgeMs();
      const tr = s.playback.track;
      const ly = s.lyrics;
      const pMs = computePlaybackPositionMs(tr, Date.now());
      const lines = ly?.lines ?? [];
      const idx = findActiveLineIndex(lines, pMs, ly?.offsetMs ?? 0);
      const sc = perfMonitor.getScenes().find((x) => x.id === 'desktop-lyric-live' || x.id === 'desktop-wallpaper');
      const txt =
        `[DIAG HUD] mode=${s.settings.lyricLive.enabled ? `LL:${s.settings.lyricLive.mode}` : `WP:${s.settings.wallpaper.activeId}`} ` +
        `hid=${document.hidden} fsP=${fsPaused} customN=${s.customWallpapers.length}\n` +
        `fps=${sc?.fps ?? 0} raf=${sc?.rafCallbacksPerSec ?? 0} q=${sc?.qualityScale ?? 1} susp=${sc?.suspended ?? false}\n` +
        `aud=${a.active ? (a.isSynthetic ? 'SYN' : 'WASAPI') : 'OFF'} ep='${a.endpointName ?? '-'}' age=${age >= 0 ? Math.round(age) : -1}ms ` +
        `rms=${a.rms.toFixed(2)} b=${a.bass.toFixed(2)} m=${a.mid.toFixed(2)} h=${a.high.toFixed(2)} beat=${a.beat ? 'Y' : 'n'}\n` +
        `trk='${tr?.title ?? '-'}' st=${tr?.status ?? '-'} pos=${Math.round(pMs)}/${tr?.durationMs ?? 0}ms\n` +
        `lyr=${ly?.status ?? 'null'} n=${lines.length} idx=${idx} txt='${lines[idx]?.text?.slice(0, 36) ?? ''}'`;
      setHud(txt);
    }, 500);
    return () => window.clearInterval(id);
  }, [fsPaused, showDiagHud]);

  const activeId = settings.wallpaper.activeId;
  const customItem = customWallpapers.find((c) => c.id === activeId);
  const sceneCfg = settings.wallpaper.perScene[activeId] ?? DEFAULT_SCENE_CONFIG;

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#05070d', overflow: 'hidden' }}>
      {lyricLiveActive ? (
        <LyricLiveCanvas
          track={playback.track}
          lyrics={lyrics}
          settings={settings.lyricLive}
          reducedMotion={settings.general.reducedMotion}
          paused={fsPaused}
          previewDemo={false}
          pauseWhenHidden={false}
          perfId="desktop-lyric-live"
        />
      ) : (
        <>
          {customItem ? (
            customItem.kind === 'video' ? (
              <video
                src={isTauri() ? convertFileSrc(customItem.filePath) : customItem.filePath}
                autoPlay
                loop
                muted
                playsInline
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  ipc.diagLog('WP_VIDEO', `loaded ${v.videoWidth}x${v.videoHeight} dur=${v.duration}s src='${customItem.filePath}'`);
                }}
                onError={(e) => {
                  ipc.diagLog('WP_VIDEO_ERR', `code=${e.currentTarget.error?.code} msg='${e.currentTarget.error?.message}' src='${customItem.filePath}'`);
                }}
                style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: sceneCfg.opacity }}
              />
            ) : (
              <img
                src={isTauri() ? convertFileSrc(customItem.filePath) : customItem.filePath}
                alt={customItem.name}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  opacity: sceneCfg.opacity,
                  filter: `brightness(${sceneCfg.brightness})`,
                }}
              />
            )
          ) : (
            <WallpaperCanvas
              sceneId={activeId}
              config={sceneCfg}
              albumPalette={playback.track?.palette}
              isPlaying={playback.track?.status === 'playing'}
              fpsLimit={settings.wallpaper.fpsLimit}
              adaptiveQuality={settings.wallpaper.adaptiveQuality}
              paused={fsPaused}
              reducedMotion={settings.general.reducedMotion}
              pauseWhenHidden={false}
              perfId="desktop-wallpaper"
            />
          )}

          {/* Optional synced lyrics layered inside the live wallpaper */}
          {settings.lyrics.showOnWallpaper && !fsPaused && playback.track && (
            <div
              style={{
                position: 'absolute',
                left: `${settings.lyrics.positionX}%`,
                top: `${settings.lyrics.positionY}%`,
                transform: 'translate(-50%, -50%)',
                width: '74vw',
                maxWidth: 980,
                height: 240,
                pointerEvents: 'none',
              }}
            >
              <LyricRenderer
                lyrics={lyrics}
                track={playback.track}
                positionMs={posMs}
                settings={{ ...settings.lyrics, backgroundMode: 'transparent' }}
                reducedMotion={settings.general.reducedMotion}
              />
            </div>
          )}
        </>
      )}

      {showDiagHud && hud && (
        <pre
          style={{
            position: 'fixed',
            top: 12,
            left: 12,
            margin: 0,
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(0,0,0,0.72)',
            color: '#6ee7b7',
            fontFamily: 'Consolas, monospace',
            fontSize: 12,
            lineHeight: 1.4,
            pointerEvents: 'none',
            zIndex: 9999,
            border: '1px solid rgba(110,231,183,0.35)',
          }}
        >
          {hud}
        </pre>
      )}
    </div>
  );
};
