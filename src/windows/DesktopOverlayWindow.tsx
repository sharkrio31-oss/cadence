import React from 'react';
import { useAppStore } from '@/stores/appStore';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { ClockWidget } from '@/features/clock/ClockWidget';
import { DesktopPlayer } from '@/features/visualizer/DesktopPlayer';
import { LyricRenderer } from '@/features/lyrics/LyricRenderer';
import { MichaelWidget } from '@/features/keyboard/MichaelWidget';

export const DesktopOverlayWindow: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const audio = useAppStore((s) => s.audio);
  const keyboardStats = useAppStore((s) => s.keyboardStats);
  const posMs = usePlaybackClock(playback.track, 90);

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: 'transparent' }}>
      {/* Clock Widget */}
      {settings.desktop.overlayEnabled && settings.clock.enabled && (
        <div
          style={{
            position: 'absolute',
            left: `${settings.clock.x}%`,
            top: `${settings.clock.y}%`,
          }}
        >
          <ClockWidget settings={settings.clock} />
        </div>
      )}

      {/* Desktop Player (Turntable / Sleeve / Aura) */}
      {settings.desktop.overlayEnabled && settings.desktop.playerMode !== 'none' && (
        <div
          style={{
            position: 'absolute',
            left: `${settings.desktop.playerX}%`,
            top: `${settings.desktop.playerY}%`,
          }}
        >
          <DesktopPlayer
            mode={settings.desktop.playerMode}
            track={playback.track}
            lyrics={lyrics}
            audio={audio}
            positionMs={posMs}
            lyricSettings={settings.lyrics}
            scale={settings.desktop.playerScale}
            opacity={settings.desktop.playerOpacity}
          />
        </div>
      )}

      {/* Standalone Desktop Lyrics Overlay */}
      {settings.lyrics.overlayEnabled && (
        <div
          style={{
            position: 'absolute',
            left: `${settings.lyrics.positionX}%`,
            top: `${settings.lyrics.positionY}%`,
            transform: 'translate(-50%, -50%)',
            width: '72vw',
            maxWidth: 920,
            height: 220,
            borderRadius: 20,
            overflow: 'hidden',
          }}
        >
          <LyricRenderer
            lyrics={lyrics}
            track={playback.track}
            audio={audio}
            positionMs={posMs}
            settings={settings.lyrics}
            reducedMotion={settings.general.reducedMotion}
          />
        </div>
      )}

      {/* Michael Typing Companion */}
      {settings.keyboard.showMichael && (
        <div
          style={{
            position: 'absolute',
            left: `${settings.keyboard.michaelX}%`,
            top: `${settings.keyboard.michaelY}%`,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <MichaelWidget stats={keyboardStats} enabled={settings.keyboard.enabled} />
        </div>
      )}
    </div>
  );
};
