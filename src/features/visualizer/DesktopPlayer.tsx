import React from 'react';
import { Disc3 } from 'lucide-react';
import type { AppSettings, AudioFrame, DesktopPlayerMode, LyricsResult, Track } from '@/types';
import { formatTimeMs, hexToRgba } from '@/utils/format';
import { LyricRenderer } from '@/features/lyrics/LyricRenderer';

interface DesktopPlayerProps {
  mode: DesktopPlayerMode;
  track: Track | null;
  lyrics: LyricsResult | null;
  audio?: AudioFrame;
  positionMs: number;
  lyricSettings: AppSettings['lyrics'];
  scale?: number;
  opacity?: number;
}

export const DesktopPlayer: React.FC<DesktopPlayerProps> = ({
  mode,
  track,
  lyrics,
  audio,
  positionMs,
  lyricSettings,
  scale = 1,
  opacity = 0.96,
}) => {
  if (mode === 'none') return null;

  const isPlaying = track?.status === 'playing';
  const duration = track?.durationMs || 1;
  const pct = track ? Math.max(0, Math.min(100, (positionMs / duration) * 100)) : 0;
  const palette = track?.palette ?? {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#090b12',
    light: '#f1f5f9',
    isDark: true,
  };
  const pulse = isPlaying ? 1 + (audio?.beatStrength ?? 0) * 0.035 : 1;

  if (mode === 'turntable') {
    return (
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          opacity,
          width: 320,
          padding: 16,
          borderRadius: 22,
          background: `linear-gradient(145deg, ${hexToRgba(palette.dark, 0.88)}, rgba(8,10,16,0.92))`,
          border: '1px solid rgba(255,255,255,0.1)',
          backdropFilter: 'blur(22px)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative' }}>
          {/* Album sleeve */}
          <div
            style={{
              width: 112,
              height: 112,
              borderRadius: 12,
              overflow: 'hidden',
              flexShrink: 0,
              background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
              boxShadow: '0 10px 28px rgba(0,0,0,0.5)',
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {track?.artworkDataUrl ? (
              <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Disc3 size={38} color="rgba(255,255,255,0.8)" />
            )}
          </div>

          {/* Spinning vinyl record */}
          <div
            className={`spin-vinyl ${isPlaying ? '' : 'paused'}`}
            style={{
              width: 108,
              height: 108,
              marginLeft: -52,
              borderRadius: '50%',
              background:
                'repeating-radial-gradient(circle at center, #111319 0px, #111319 2px, #1b1f29 3px, #0c0e14 4px)',
              border: '1px solid rgba(255,255,255,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: `0 0 ${16 + (audio?.bass ?? 0) * 24}px ${hexToRgba(palette.accent, 0.35)}`,
              transform: `scale(${pulse})`,
              position: 'relative',
              zIndex: 1,
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                overflow: 'hidden',
                border: '2px solid rgba(255,255,255,0.2)',
                background: palette.accent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {track?.artworkDataUrl && (
                <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
              <div
                style={{
                  position: 'absolute',
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: '#08090e',
                }}
              />
            </div>
          </div>

          {/* Track details */}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {track?.title || 'Nothing Playing'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {track?.artist || 'Start music to begin'}
            </div>
            <div style={{ marginTop: 8 }}>
              <span className="badge" style={{ fontSize: 10 }}>
                {track?.sourceAppName || 'Standby'}
              </span>
            </div>
          </div>
        </div>

        {/* Progress */}
        <div>
          <div style={{ height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                borderRadius: 99,
                background: `linear-gradient(90deg, ${palette.dominant}, ${palette.accent})`,
                transition: 'width 120ms linear',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', marginTop: 5, fontVariantNumeric: 'tabular-nums' }}>
            <span>{formatTimeMs(positionMs)}</span>
            <span>{formatTimeMs(track?.durationMs || 0)}</span>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'sleeve') {
    return (
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          opacity,
          width: 280,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ position: 'relative', width: 200, height: 200 }}>
          {/* Record sliding smoothly out when playing */}
          <div
            className={`spin-vinyl ${isPlaying ? '' : 'paused'}`}
            style={{
              position: 'absolute',
              top: 8,
              left: isPlaying ? 74 : 26,
              width: 184,
              height: 184,
              borderRadius: '50%',
              background:
                'repeating-radial-gradient(circle at center, #0e1016 0px, #0e1016 2px, #1d212c 3.5px, #0b0d12 5px)',
              border: '1px solid rgba(255,255,255,0.14)',
              transition: 'left 650ms cubic-bezier(0.22, 1, 0.36, 1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 14px 36px rgba(0,0,0,0.55)',
            }}
          >
            <div style={{ width: 58, height: 58, borderRadius: '50%', background: palette.accent, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#07090f' }} />
            </div>
          </div>

          {/* Square Sleeve */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              width: 200,
              height: 200,
              borderRadius: 16,
              overflow: 'hidden',
              background: `linear-gradient(135deg, ${palette.dominant}, ${palette.dark})`,
              boxShadow: '0 18px 46px rgba(0,0,0,0.6)',
              border: '1px solid rgba(255,255,255,0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {track?.artworkDataUrl ? (
              <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Disc3 size={60} color="rgba(255,255,255,0.5)" />
            )}
          </div>
        </div>

        <div
          style={{
            background: 'rgba(10,12,18,0.72)',
            backdropFilter: 'blur(18px)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 14,
            padding: '10px 14px',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {track?.title || 'Nothing Playing'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            {track?.artist || 'Idle'}
          </div>
          <div style={{ height: 3, borderRadius: 99, background: 'rgba(255,255,255,0.12)', marginTop: 9, overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: palette.accent }} />
          </div>
        </div>
      </div>
    );
  }

  // Aura Mode — Large cover + dynamic glow + synced lyrics beside cover
  return (
    <div
      style={{
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        opacity,
        width: 580,
        padding: 20,
        borderRadius: 26,
        background: `radial-gradient(circle at 22% 50%, ${hexToRgba(palette.dominant, 0.48)}, transparent 58%), radial-gradient(circle at 78% 50%, ${hexToRgba(palette.accent, 0.34)}, transparent 62%), rgba(8,10,18,0.88)`,
        border: '1px solid rgba(255,255,255,0.12)',
        backdropFilter: 'blur(26px)',
        boxShadow: `0 24px 64px ${hexToRgba(palette.dominant, 0.25)}`,
        display: 'grid',
        gridTemplateColumns: '164px 1fr',
        gap: 20,
        alignItems: 'center',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            width: 164,
            height: 164,
            borderRadius: 18,
            overflow: 'hidden',
            background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
            boxShadow: `0 12px 34px ${hexToRgba(palette.accent, 0.36)}`,
            transform: `scale(${pulse})`,
            transition: 'transform 160ms ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {track?.artworkDataUrl ? (
            <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <Disc3 size={48} color="rgba(255,255,255,0.65)" />
          )}
        </div>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {track?.title || 'Nothing Playing'}
          </div>
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.68)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {track?.artist || '—'}
          </div>
        </div>
      </div>

      <div style={{ height: 190, borderRadius: 16, overflow: 'hidden' }}>
        <LyricRenderer
          lyrics={lyrics}
          track={track}
          audio={audio}
          positionMs={positionMs}
          settings={{ ...lyricSettings, backgroundMode: 'transparent', alignment: 'left' }}
          styleOverride="lens"
          compact
        />
      </div>
    </div>
  );
};
