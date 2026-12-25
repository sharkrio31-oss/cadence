import React, { useMemo } from 'react';
import type {
  AppSettings,
  AudioFrame,
  ColorPalette,
  LyricLine,
  LyricsResult,
  Track,
} from '@/types';
import {
  computeLineProgress,
  findActiveLineIndex,
  findActiveWordIndex,
} from '@/utils/lyricsSync';
import { hexToRgba } from '@/utils/format';

interface LyricRendererProps {
  lyrics: LyricsResult | null;
  track: Track | null;
  audio: AudioFrame;
  positionMs: number;
  settings: AppSettings['lyrics'];
  previewMode?: boolean;
  styleOverride?: AppSettings['lyrics']['style'];
  compact?: boolean;
  reducedMotion?: boolean;
}

const DEMO_LINES: LyricLine[] = [
  { index: 0, timeMs: 0, endTimeMs: 2800, text: 'Midnight neon fades to blue', words: [], hasWordTiming: false },
  { index: 1, timeMs: 2800, endTimeMs: 5600, text: 'Every frequency pulls us through', words: [], hasWordTiming: false },
  { index: 2, timeMs: 5600, endTimeMs: 8400, text: 'Hold the rhythm in the light', words: [], hasWordTiming: false },
  { index: 3, timeMs: 8400, endTimeMs: 11200, text: 'Chasing echoes through the night', words: [], hasWordTiming: false },
];

export const LyricRenderer: React.FC<LyricRendererProps> = ({
  lyrics,
  track,
  audio,
  positionMs,
  settings,
  previewMode = false,
  styleOverride,
  compact = false,
  reducedMotion = false,
}) => {
  const styleId = styleOverride ?? settings.style;
  const palette: ColorPalette = track?.palette ?? {
    dominant: '#6366f1',
    accent: '#a78bfa',
    secondary: '#22d3ee',
    dark: '#090b12',
    light: '#f1f5f9',
    isDark: true,
  };

  const lines = useMemo(() => {
    if (previewMode) return DEMO_LINES;
    if (!lyrics || !lyrics.lines.length) return [];
    return lyrics.lines;
  }, [previewMode, lyrics]);

  const effectivePos = previewMode ? (Date.now() % 11200) : positionMs;
  const offsetMs = previewMode ? 0 : (lyrics?.offsetMs ?? 0);
  const activeIdx = findActiveLineIndex(lines, effectivePos, offsetMs);
  const safeIdx = activeIdx >= 0 ? activeIdx : 0;
  const activeLine = lines[safeIdx];
  const progress = computeLineProgress(activeLine, effectivePos, offsetMs);
  const activeWordIdx = activeLine ? findActiveWordIndex(activeLine, effectivePos, offsetMs) : -1;

  const isLightBg = settings.backgroundMode === 'white';
  const textColor = settings.useAlbumColors
    ? isLightBg
      ? '#0f172a'
      : '#f8fafc'
    : settings.customTextColor;
  const accentColor = settings.useAlbumColors ? palette.accent : settings.customAccentColor;
  const secondaryColor = settings.useAlbumColors ? palette.secondary : palette.dominant;

  const beatBoost = reducedMotion ? 0 : (audio.beatStrength || 0) * settings.animationIntensity;
  const fontSize = compact ? Math.max(12, Math.round(settings.fontSize * 0.54)) : settings.fontSize;

  const bgStyle: React.CSSProperties = useMemo(() => {
    switch (settings.backgroundMode) {
      case 'black':
        return { background: '#040509' };
      case 'white':
        return { background: '#f8fafc' };
      case 'artwork':
        return track?.artworkDataUrl
          ? {
              backgroundImage: `linear-gradient(rgba(5,7,14,0.68), rgba(5,7,14,0.8)), url(${track.artworkDataUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : { background: palette.dark };
      case 'aura':
        return {
          background: `radial-gradient(circle at 28% 35%, ${hexToRgba(palette.dominant, 0.52)}, transparent 58%), radial-gradient(circle at 75% 68%, ${hexToRgba(palette.accent, 0.44)}, transparent 62%), ${palette.dark}`,
        };
      default:
        return { background: 'transparent' };
    }
  }, [settings.backgroundMode, track?.artworkDataUrl, palette]);

  // Empty / non-synced honest states
  if (!previewMode) {
    if (!track || !track.title) {
      return (
        <div style={{ ...containerBase, ...bgStyle, opacity: settings.opacity }}>
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No active track detected</div>
        </div>
      );
    }
    if (lyrics?.status === 'instrumental') {
      return (
        <div style={{ ...containerBase, ...bgStyle, opacity: settings.opacity }}>
          <div style={{ fontSize: fontSize * 0.65, color: accentColor, fontWeight: 600 }}>♪ Instrumental</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{track.title}</div>
        </div>
      );
    }
    if (lyrics?.status === 'plain' && lyrics.plainLyrics) {
      return (
        <div
          style={{
            ...containerBase,
            ...bgStyle,
            opacity: settings.opacity,
            alignItems: settings.alignment === 'left' ? 'flex-start' : settings.alignment === 'right' ? 'flex-end' : 'center',
            overflowY: 'auto',
            justifyContent: 'flex-start',
            padding: 20,
          }}
        >
          <span className="badge" style={{ marginBottom: 10 }}>Plain lyrics (unsynced)</span>
          <div
            style={{
              whiteSpace: 'pre-wrap',
              textAlign: settings.alignment,
              fontFamily: settings.fontFamily,
              fontWeight: Math.min(settings.fontWeight, 500),
              fontSize: Math.max(13, fontSize * 0.62),
              lineHeight: settings.lineSpacing,
              color: textColor,
              maxWidth: '90%',
            }}
          >
            {lyrics.plainLyrics}
          </div>
        </div>
      );
    }
    if (!lines.length) {
      const msg =
        lyrics?.status === 'loading'
          ? 'Fetching lyrics from LRCLIB…'
          : lyrics?.status === 'error'
          ? lyrics.errorMessage || 'Lyrics lookup unavailable'
          : 'No synced lyrics found for this track';
      return (
        <div style={{ ...containerBase, ...bgStyle, opacity: settings.opacity }}>
          <div style={{ fontSize: 13, color: isLightBg ? '#475569' : 'var(--text-secondary)' }}>{msg}</div>
        </div>
      );
    }
  }

  const renderWords = (line: LyricLine, isActive: boolean, extraWordStyle?: React.CSSProperties) => {
    // True word-level sync
    if (line.hasWordTiming && line.words.length > 0) {
      return line.words.map((w, idx) => {
        const active = isActive && idx === activeWordIdx;
        const past = isActive && activeWordIdx >= 0 && idx < activeWordIdx;
        return (
          <span
            key={idx}
            style={{
              display: 'inline-block',
              marginRight: `${settings.wordSpacing + 0.22}em`,
              color: active || past ? accentColor : textColor,
              opacity: isActive ? (active ? 1 : past ? 0.92 : 0.48) : 0.36,
              transform: active && !reducedMotion ? 'scale(1.06)' : 'scale(1)',
              transition: 'opacity 120ms ease, color 120ms ease, transform 160ms ease',
              ...extraWordStyle,
            }}
          >
            {w.text}
          </span>
        );
      });
    }

    // Optional explicitly-approximate line sweep (never claims to be real word sync)
    if (isActive && settings.approximateWordMotion) {
      const words = line.text.split(/\s+/);
      const approxIdx = Math.floor(progress * words.length);
      return words.map((w, idx) => (
        <span
          key={idx}
          style={{
            display: 'inline-block',
            marginRight: `${settings.wordSpacing + 0.22}em`,
            color: idx <= approxIdx ? textColor : hexToRgba(textColor, 0.45),
            textShadow: idx === approxIdx ? `0 0 18px ${hexToRgba(accentColor, 0.65)}` : undefined,
            transition: 'color 180ms ease',
            ...extraWordStyle,
          }}
        >
          {w}
        </span>
      ));
    }

    return line.text;
  };

  const baseTextStyle: React.CSSProperties = {
    fontFamily: settings.fontFamily,
    fontWeight: settings.fontWeight,
    fontSize,
    lineHeight: settings.lineSpacing,
    textAlign: settings.alignment,
    color: textColor,
    wordSpacing: `${settings.wordSpacing}em`,
    textShadow: isLightBg ? 'none' : '0 4px 24px rgba(0,0,0,0.45)',
  };

  const alignItems =
    settings.alignment === 'left'
      ? 'flex-start'
      : settings.alignment === 'right'
      ? 'flex-end'
      : 'center';

  const windowLines = (before: number, after: number) => {
    const start = Math.max(0, safeIdx - before);
    const end = Math.min(lines.length, safeIdx + after + 1);
    return lines.slice(start, end);
  };

  let body: React.ReactNode = null;

  switch (styleId) {
    case 'big-words': {
      const phrase = activeLine
        ? activeLine.hasWordTiming && activeWordIdx >= 0
          ? activeLine.words[activeWordIdx].text
          : activeLine.text.split(/\s+/).slice(0, 3).join(' ')
        : '';
      body = (
        <div
          style={{
            ...baseTextStyle,
            fontSize: fontSize * (compact ? 1.4 : 1.95),
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: accentColor,
            transform: `scale(${1 + beatBoost * 0.08})`,
            transition: `transform ${Math.max(80, 180 / settings.animationSpeed)}ms ease`,
            textShadow: `0 0 36px ${hexToRgba(accentColor, 0.52)}`,
            maxWidth: '92%',
          }}
        >
          {phrase || activeLine?.text}
        </div>
      );
      break;
    }

    case 'lens': {
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems, gap: compact ? 4 : 10, maxWidth: '90%' }}>
          {windowLines(compact ? 1 : 2, compact ? 1 : 2).map((line) => {
            const dist = Math.abs(line.index - safeIdx);
            const active = dist === 0;
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  fontSize: active ? fontSize * 1.15 : fontSize * Math.max(0.72, 0.96 - dist * 0.14),
                  opacity: active ? 1 : Math.max(0.2, 0.62 - dist * 0.2),
                  filter: active ? 'blur(0px)' : `blur(${dist * (compact ? 1.4 : 2.6)}px)`,
                  transform: `scale(${active ? 1 + beatBoost * 0.03 : 0.96 - dist * 0.04})`,
                  transition: `all ${Math.max(120, 360 / settings.animationSpeed)}ms cubic-bezier(0.22,1,0.36,1)`,
                }}
              >
                {renderWords(line, active)}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case 'stars': {
      body = (
        <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {!compact &&
            Array.from({ length: 24 }).map((_, i) => (
              <span
                key={i}
                style={{
                  position: 'absolute',
                  left: `${(i * 37 + 11) % 96}%`,
                  top: `${(i * 53 + 7) % 92}%`,
                  width: 2 + (i % 3),
                  height: 2 + (i % 3),
                  borderRadius: '50%',
                  background: i % 3 === 0 ? accentColor : '#ffffff',
                  opacity: 0.28 + (i % 4) * 0.15 + beatBoost * 0.2,
                  boxShadow: `0 0 ${8 + beatBoost * 10}px ${accentColor}`,
                }}
              />
            ))}
          <div style={{ ...baseTextStyle, position: 'relative', zIndex: 1, textShadow: `0 0 28px ${hexToRgba(accentColor, 0.72)}`, maxWidth: '88%' }}>
            {activeLine && renderWords(activeLine, true)}
          </div>
        </div>
      );
      break;
    }

    case 'terminal': {
      const shown = activeLine ? activeLine.text.slice(0, Math.max(1, Math.floor(activeLine.text.length * Math.min(1, progress * 1.65)))) : '';
      body = (
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: Math.max(11, fontSize * 0.78),
            color: isLightBg ? '#0f172a' : '#86efac',
            textAlign: 'left',
            maxWidth: '90%',
            padding: compact ? '6px 10px' : '14px 20px',
            borderRadius: 10,
            background: isLightBg ? 'rgba(15,23,42,0.06)' : 'rgba(2, 10, 8, 0.72)',
            border: `1px solid ${hexToRgba('#34d399', 0.35)}`,
          }}
        >
          <div style={{ opacity: 0.55, fontSize: '0.78em', marginBottom: 4 }}>
            cadence@lyrics:~$ track --sync
          </div>
          <div>
            <span style={{ color: '#34d399' }}>&gt; </span>
            {previewMode ? activeLine?.text : shown}
            <span
              style={{
                display: 'inline-block',
                width: '0.55em',
                height: '1.05em',
                marginLeft: 3,
                verticalAlign: 'text-bottom',
                background: '#34d399',
                opacity: Math.floor(effectivePos / 450) % 2 === 0 ? 1 : 0.25,
              }}
            />
          </div>
        </div>
      );
      break;
    }

    case 'chrome': {
      body = (
        <div
          style={{
            ...baseTextStyle,
            fontSize: fontSize * 1.24,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            backgroundImage: `linear-gradient(120deg, #f8fafc 0%, ${accentColor} 32%, #ffffff 50%, ${secondaryColor} 72%, #cbd5e1 100%)`,
            backgroundSize: '200% auto',
            backgroundPosition: `${Math.round(progress * 100)}% 50%`,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            textShadow: 'none',
            filter: `drop-shadow(0 6px 24px ${hexToRgba(accentColor, 0.38)})`,
            maxWidth: '92%',
          }}
        >
          {activeLine?.text}
        </div>
      );
      break;
    }

    case 'fly-through': {
      body = (
        <div style={{ perspective: 540, width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
          {windowLines(1, 2).map((line) => {
            const rel = line.index - safeIdx;
            const z = rel === 0 ? progress * 60 : -rel * 160;
            const opacity = rel === 0 ? 1 : Math.max(0.14, 0.6 - Math.abs(rel) * 0.24);
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  position: 'absolute',
                  opacity,
                  transform: `translateZ(${z}px) translateY(${rel * (compact ? 18 : 34)}px)`,
                  transition: `transform ${Math.max(120, 320 / settings.animationSpeed)}ms ease, opacity 260ms ease`,
                  maxWidth: '88%',
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case 'tunnel': {
      const rings = compact ? [0, 1, 2] : [0, 1, 2, 3];
      body = (
        <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {rings.map((r) => (
            <div
              key={r}
              style={{
                ...baseTextStyle,
                position: 'absolute',
                transform: `scale(${1 + r * 0.28 + beatBoost * 0.04})`,
                opacity: r === 0 ? 1 : 0.22 - r * 0.05,
                color: r === 0 ? textColor : accentColor,
                whiteSpace: 'nowrap',
              }}
            >
              {activeLine?.text}
            </div>
          ))}
        </div>
      );
      break;
    }

    case 'spiral': {
      body = (
        <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {windowLines(compact ? 1 : 2, compact ? 1 : 2).map((line) => {
            const rel = line.index - safeIdx;
            const active = rel === 0;
            const xOff = Math.sin(rel * 0.9 + progress * 1.4) * (compact ? 18 : 42);
            const rot = rel * 6;
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  position: 'absolute',
                  opacity: active ? 1 : Math.max(0.2, 0.55 - Math.abs(rel) * 0.2),
                  transform: `translate(${xOff}px, ${rel * (compact ? 22 : 42)}px) rotate(${rot}deg) scale(${active ? 1.06 : 0.84})`,
                  color: active ? textColor : accentColor,
                  transition: 'all 340ms cubic-bezier(0.22,1,0.36,1)',
                  maxWidth: '86%',
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case 'globe': {
      body = (
        <div
          style={{
            position: 'relative',
            perspective: 420,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: compact ? 3 : 8,
          }}
        >
          {windowLines(compact ? 1 : 2, compact ? 1 : 2).map((line) => {
            const rel = line.index - safeIdx;
            const active = rel === 0;
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  opacity: active ? 1 : 0.42 - Math.abs(rel) * 0.12,
                  transform: `rotateX(${-rel * 22}deg) scale(${active ? 1.08 : 0.86})`,
                  transformOrigin: 'center',
                  transition: 'all 320ms ease',
                  maxWidth: '88%',
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case 'zoom': {
      body = (
        <div
          style={{
            ...baseTextStyle,
            fontSize: fontSize * 1.18,
            fontWeight: Math.max(700, settings.fontWeight),
            transform: `scale(${0.92 + Math.min(0.26, progress * 0.2) + beatBoost * 0.08})`,
            transition: 'transform 120ms ease-out',
            maxWidth: '90%',
          }}
        >
          {activeLine && renderWords(activeLine, true)}
        </div>
      );
      break;
    }

    case 'waveform': {
      const bars = compact ? 12 : 24;
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: compact ? 8 : 16, width: '92%' }}>
          <div style={{ ...baseTextStyle, maxWidth: '100%' }}>
            {activeLine && renderWords(activeLine, true)}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: compact ? 3 : 5, height: compact ? 22 : 42 }}>
            {Array.from({ length: bars }).map((_, i) => {
              const raw = audio.spectrum[i % audio.spectrum.length] ?? 0.08;
              const fallback = 0.18 + 0.14 * Math.sin(effectivePos * 0.006 + i * 0.7);
              const val = audio.active ? Math.max(0.08, raw) : fallback;
              return (
                <div
                  key={i}
                  style={{
                    width: compact ? 3 : 5,
                    height: `${Math.round(val * 100)}%`,
                    borderRadius: 99,
                    background: `linear-gradient(to top, ${accentColor}, ${secondaryColor})`,
                    transition: 'height 70ms linear',
                  }}
                />
              );
            })}
          </div>
        </div>
      );
      break;
    }

    case 'collage': {
      body = (
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: compact ? 4 : 10, maxWidth: '92%' }}>
          {windowLines(1, 1).map((line, i) => {
            const active = line.index === safeIdx;
            const tilt = active ? -1.5 : i === 0 ? 2.5 : -2.8;
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  fontSize: active ? fontSize : fontSize * 0.68,
                  padding: compact ? '3px 9px' : '7px 16px',
                  borderRadius: 8,
                  background: active ? accentColor : hexToRgba(palette.dark, 0.75),
                  color: active ? '#06070c' : textColor,
                  fontWeight: active ? 800 : 600,
                  transform: `rotate(${tilt}deg) scale(${active ? 1.04 : 0.94})`,
                  boxShadow: active ? `0 12px 32px ${hexToRgba(accentColor, 0.4)}` : 'none',
                  border: active ? 'none' : '1px solid rgba(255,255,255,0.14)',
                  textShadow: 'none',
                  transition: 'all 280ms cubic-bezier(0.22,1,0.36,1)',
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case 'wave': {
      const words = (activeLine?.text || '').split(/\s+/);
      body = (
        <div style={{ ...baseTextStyle, display: 'flex', flexWrap: 'wrap', justifyContent: settings.alignment === 'left' ? 'flex-start' : settings.alignment === 'right' ? 'flex-end' : 'center', maxWidth: '92%' }}>
          {words.map((w, i) => {
            const waveY = reducedMotion ? 0 : Math.sin(effectivePos * 0.0042 + i * 0.85) * (compact ? 4 : 9 + beatBoost * 6);
            return (
              <span
                key={i}
                style={{
                  display: 'inline-block',
                  marginRight: `${settings.wordSpacing + 0.24}em`,
                  transform: `translateY(${waveY}px)`,
                  color: i % 2 === 0 ? textColor : accentColor,
                  transition: 'transform 80ms linear',
                }}
              >
                {w}
              </span>
            );
          })}
        </div>
      );
      break;
    }

    case 'lines':
    default: {
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems, gap: compact ? 4 : 10, maxWidth: '92%' }}>
          {windowLines(compact ? 1 : 2, compact ? 1 : 2).map((line) => {
            const dist = Math.abs(line.index - safeIdx);
            const active = dist === 0;
            return (
              <div
                key={line.index}
                style={{
                  ...baseTextStyle,
                  fontSize: active ? fontSize : fontSize * (compact ? 0.78 : 0.84),
                  opacity: active ? 1 : Math.max(0.22, 0.56 - dist * 0.16),
                  color: active ? textColor : hexToRgba(textColor, 0.72),
                  transform: active && !reducedMotion ? `scale(${1 + beatBoost * 0.025})` : 'scale(1)',
                  transition: `all ${Math.max(120, 320 / settings.animationSpeed)}ms cubic-bezier(0.22,1,0.36,1)`,
                }}
              >
                {renderWords(line, active)}
              </div>
            );
          })}
        </div>
      );
      break;
    }
  }

  return (
    <div
      style={{
        ...containerBase,
        ...bgStyle,
        alignItems,
        opacity: settings.opacity,
        padding: compact ? 12 : 24,
      }}
    >
      {body}
    </div>
  );
};

const containerBase: React.CSSProperties = {
  width: '100%',
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
  overflow: 'hidden',
  position: 'relative',
  borderRadius: 'inherit',
};
