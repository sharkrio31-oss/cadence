import React, { useEffect } from 'react';
import { Disc3, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { formatTimeMs, hexToRgba } from '@/utils/format';
import { ClockWidget } from '@/features/clock/ClockWidget';
import { LyricRenderer } from '@/features/lyrics/LyricRenderer';

/**
 * In-session Ambient Full-Screen Experience.
 * Note: Windows prohibits third-party apps from replacing the secure Winlogon lock screen.
 */
export const AmbientWindow: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const audio = useAppStore((s) => s.audio);
  const track = playback.track;
  const posMs = usePlaybackClock(track, 90);

  const palette = track?.palette ?? {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#060812',
    light: '#f8fafc',
    isDark: true,
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        ipc.setAmbientMode(false, null);
      } else if (e.key === ' ') {
        e.preventDefault();
        ipc.mediaToggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pct = track && track.durationMs > 0 ? Math.min(100, (posMs / track.durationMs) * 100) : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: settings.ambient.showAlbumGlow
          ? `radial-gradient(circle at 22% 28%, ${hexToRgba(palette.dominant, 0.42)}, transparent 58%), radial-gradient(circle at 78% 72%, ${hexToRgba(palette.accent, 0.34)}, transparent 60%), #05070d`
          : '#05070d',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '44px 64px',
        color: '#f8fafc',
      }}
    >
      {/* Top bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <ClockWidget
          settings={{
            ...settings.clock,
            use24Hour: settings.ambient.use24Hour,
            glassEffect: false,
            scale: 1.15,
          }}
          styleOverride={settings.ambient.clockStyle}
        />

        <button
          type="button"
          className="btn"
          onClick={() => ipc.setAmbientMode(false, null)}
          style={{ borderRadius: 999, padding: '8px 16px' }}
        >
          <X size={15} />
          <span>Exit Ambient (Esc)</span>
        </button>
      </div>

      {/* Center lyrics */}
      {settings.ambient.showLyrics && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '20px 0' }}>
          <div style={{ width: '100%', maxWidth: 960, height: 280 }}>
            <LyricRenderer
              lyrics={lyrics}
              track={track}
              audio={audio}
              positionMs={posMs}
              settings={{ ...settings.lyrics, backgroundMode: 'transparent', fontSize: 38 }}
            />
          </div>
        </div>
      )}

      {/* Bottom Now Playing */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: 88,
              height: 88,
              borderRadius: 18,
              overflow: 'hidden',
              background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
              boxShadow: `0 18px 46px ${hexToRgba(palette.dominant, 0.4)}`,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {track?.artworkDataUrl ? (
              <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Disc3 size={38} color="rgba(255,255,255,0.75)" />
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 24, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {track?.title || 'Ambient Standby'}
            </div>
            <div style={{ fontSize: 15, color: 'rgba(255,255,255,0.68)', marginTop: 4 }}>
              {track?.artist || 'In-session ambient display (Windows secure lock screen untouched)'}
            </div>
            <div style={{ marginTop: 12, maxWidth: 460 }}>
              <div style={{ height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: palette.accent }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, opacity: 0.6, marginTop: 5, fontVariantNumeric: 'tabular-nums' }}>
                <span>{formatTimeMs(posMs)}</span>
                <span>{formatTimeMs(track?.durationMs || 0)}</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button type="button" className="btn btn-icon" style={{ width: 46, height: 46 }} onClick={() => ipc.mediaPrevious()} disabled={!track?.canPrevious}>
            <SkipBack size={20} />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-primary"
            style={{ width: 58, height: 58, background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})` }}
            onClick={() => ipc.mediaToggle()}
            disabled={!track}
          >
            {track?.status === 'playing' ? <Pause size={24} /> : <Play size={24} />}
          </button>
          <button type="button" className="btn btn-icon" style={{ width: 46, height: 46 }} onClick={() => ipc.mediaNext()} disabled={!track?.canNext}>
            <SkipForward size={20} />
          </button>
        </div>
      </div>
    </div>
  );
};
