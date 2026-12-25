import React, { useEffect, useRef } from 'react';
import type { AppSettings, AudioFrame, ColorPalette } from '@/types';
import { audioBus } from '@/services/audioBus';
import { hexToRgba } from '@/utils/format';

/**
 * Safety-limited music-reactive screen perimeter glow.
 * Hard-clamps alpha & applies soft attack/release smoothing to prevent harsh full-screen flashes.
 * Reads directly from audioBus inside RAF — zero React re-renders.
 */
export const BeatGlowOverlay: React.FC<{
  settings: AppSettings['beatGlow'];
  audio?: AudioFrame;
  albumPalette?: ColorPalette;
  preview?: boolean;
}> = ({ settings, audio, albumPalette, preview = false }) => {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const smoothRef = useRef(0);
  const audioRef = useRef(audio);
  const cfgRef = useRef(settings);
  audioRef.current = audio;
  cfgRef.current = settings;

  const primary = settings.useAlbumColors && albumPalette ? albumPalette.dominant : settings.primaryColor;
  const secondary = settings.useAlbumColors && albumPalette ? albumPalette.accent : settings.secondaryColor;

  useEffect(() => {
    let raf = 0;
    const step = () => {
      raf = requestAnimationFrame(step);
      if (document.hidden) return;
      const a = audioBus.getLastEventAgeMs() >= 0 ? audioBus.get() : (audioRef.current ?? audioBus.get());
      const cfg = cfgRef.current;
      // Combine bass + gentle beat pulse, clamped tightly to avoid harsh flashes
      const raw = Math.min(1, ((a.bass || 0) * 0.72 + (a.beatStrength || 0) * 0.55) * cfg.sensitivity);
      const target = Math.min(0.88, raw * cfg.intensity);
      const k = target > smoothRef.current ? 0.22 : 0.08; // smooth limiter
      smoothRef.current += (target - smoothRef.current) * k;

      const el = glowRef.current;
      if (el) {
        el.style.setProperty('--glow-a', smoothRef.current.toFixed(3));
        el.style.setProperty('--glow-spread', `${Math.round(cfg.thickness * (0.65 + smoothRef.current * 0.8))}px`);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const spread = preview ? Math.max(12, Math.round(settings.thickness * 0.45)) : settings.thickness;

  let bgStyle: React.CSSProperties = {};
  switch (settings.style) {
    case 'corners':
      bgStyle = {
        background: `
          radial-gradient(circle at 0% 0%, ${hexToRgba(primary, 0.85)}, transparent 34%),
          radial-gradient(circle at 100% 0%, ${hexToRgba(secondary, 0.85)}, transparent 34%),
          radial-gradient(circle at 0% 100%, ${hexToRgba(secondary, 0.85)}, transparent 34%),
          radial-gradient(circle at 100% 100%, ${hexToRgba(primary, 0.85)}, transparent 34%)
        `,
        opacity: 'calc(var(--glow-a, 0.35) * 0.78)' as any,
      };
      break;
    case 'aurora':
      bgStyle = {
        boxShadow: `inset 0 0 var(--glow-spread, ${spread}px) ${hexToRgba(primary, 0.95)}, inset 0 0 calc(var(--glow-spread, ${spread}px) * 1.9) ${hexToRgba(secondary, 0.65)}`,
        background: `linear-gradient(125deg, ${hexToRgba(primary, 0.25)}, transparent 38%, transparent 62%, ${hexToRgba(secondary, 0.25)})`,
        opacity: 'var(--glow-a, 0.45)' as any,
      };
      break;
    case 'pulse':
      bgStyle = {
        boxShadow: `inset 0 0 var(--glow-spread, ${spread}px) ${Math.round(spread * 0.22)}px ${hexToRgba(primary, 0.95)}`,
        border: `2px solid ${hexToRgba(secondary, 0.55)}`,
        opacity: 'var(--glow-a, 0.42)' as any,
      };
      break;
    case 'perimeter':
    default:
      bgStyle = {
        boxShadow: `
          inset ${spread}px 0 ${spread * 1.4}px -${spread * 0.7}px ${hexToRgba(primary, 0.9)},
          inset -${spread}px 0 ${spread * 1.4}px -${spread * 0.7}px ${hexToRgba(secondary, 0.9)},
          inset 0 ${spread}px ${spread * 1.4}px -${spread * 0.7}px ${hexToRgba(primary, 0.78)},
          inset 0 -${spread}px ${spread * 1.4}px -${spread * 0.7}px ${hexToRgba(secondary, 0.78)}
        `,
        opacity: 'var(--glow-a, 0.45)' as any,
      };
      break;
  }

  return (
    <div
      ref={glowRef}
      style={{
        position: preview ? 'relative' : 'fixed',
        inset: preview ? undefined : 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        borderRadius: settings.cornerRadius,
        ...bgStyle,
      }}
    />
  );
};
