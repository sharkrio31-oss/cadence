import React, { useEffect, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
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
    </div>
  );
};
