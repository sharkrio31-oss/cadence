import React, { useEffect, useMemo, useRef } from 'react';
import type { AppSettings, AudioFrame, ColorPalette } from '@/types';
import { audioBus } from '@/services/audioBus';
import { hexToRgba } from '@/utils/format';

/**
 * Safety-limited music-reactive screen perimeter glow.
 *
 * Cadence 1.2 architecture:
 * - ZERO unthrottled requestAnimationFrame loops (no 240Hz callbacks!).
 * - Event-driven via `audioBus.subscribe()` with elapsed-time exponential smoothing.
 * - Static `box-shadow` / gradient geometry; animates ONLY GPU-composited `opacity`
 *   with a smooth CSS transition (zero full-screen repaint of large blur radii!).
 * - Decays cleanly back to 0 when audio becomes silent/stale and pauses when hidden.
 */
export const BeatGlowOverlay: React.FC<{
  settings: AppSettings['beatGlow'];
  audio?: AudioFrame;
  albumPalette?: ColorPalette;
  preview?: boolean;
  reducedMotion?: boolean;
}> = ({ settings, audio, albumPalette, preview = false, reducedMotion = false }) => {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const smoothRef = useRef(preview ? 0.35 : 0);
  const lastUpdateRef = useRef(performance.now());
  const fadeTimerRef = useRef<number | null>(null);
  const cfgRef = useRef({ settings, reducedMotion, preview });
  cfgRef.current = { settings, reducedMotion, preview };

  const primary = settings.useAlbumColors && albumPalette ? albumPalette.dominant : settings.primaryColor;
  const secondary = settings.useAlbumColors && albumPalette ? albumPalette.accent : settings.secondaryColor;
  const spread = preview ? Math.max(14, Math.round(settings.thickness * 0.48)) : settings.thickness;

  // Static GPU-composited background geometry — NEVER recalculated on audio frames
  const staticStyle = useMemo<React.CSSProperties>(() => {
    switch (settings.style) {
      case 'corners':
        return {
          background: `
            radial-gradient(circle at 0% 0%, ${hexToRgba(primary, 0.85)}, transparent 36%),
            radial-gradient(circle at 100% 0%, ${hexToRgba(secondary, 0.85)}, transparent 36%),
            radial-gradient(circle at 0% 100%, ${hexToRgba(secondary, 0.85)}, transparent 36%),
            radial-gradient(circle at 100% 100%, ${hexToRgba(primary, 0.85)}, transparent 36%)
          `,
        };
      case 'aurora':
        return {
          boxShadow: `inset 0 0 ${spread}px ${hexToRgba(primary, 0.9)}, inset 0 0 ${Math.round(spread * 1.8)}px ${hexToRgba(secondary, 0.58)}`,
          background: `linear-gradient(125deg, ${hexToRgba(primary, 0.24)}, transparent 38%, transparent 62%, ${hexToRgba(secondary, 0.24)})`,
        };
      case 'pulse':
        return {
          boxShadow: `inset 0 0 ${spread}px ${Math.max(2, Math.round(spread * 0.2))}px ${hexToRgba(primary, 0.92)}`,
          border: `2px solid ${hexToRgba(secondary, 0.5)}`,
        };
      case 'perimeter':
      default:
        return {
          boxShadow: `
            inset ${spread}px 0 ${Math.round(spread * 1.35)}px -${Math.round(spread * 0.68)}px ${hexToRgba(primary, 0.88)},
            inset -${spread}px 0 ${Math.round(spread * 1.35)}px -${Math.round(spread * 0.68)}px ${hexToRgba(secondary, 0.88)},
            inset 0 ${spread}px ${Math.round(spread * 1.35)}px -${Math.round(spread * 0.68)}px ${hexToRgba(primary, 0.76)},
            inset 0 -${spread}px ${Math.round(spread * 1.35)}px -${Math.round(spread * 0.68)}px ${hexToRgba(secondary, 0.76)}
          `,
        };
    }
  }, [settings.style, primary, secondary, spread]);

  useEffect(() => {
    const applyOpacity = (val: number) => {
      const el = glowRef.current;
      if (el) {
        el.style.opacity = val.toFixed(3);
      }
    };

    const scheduleFadeToZero = () => {
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
      fadeTimerRef.current = window.setTimeout(() => {
        fadeTimerRef.current = null;
        if (cfgRef.current.preview) {
          smoothRef.current = 0.28 * cfgRef.current.settings.intensity;
          applyOpacity(smoothRef.current);
        } else {
          smoothRef.current = 0;
          applyOpacity(0);
        }
      }, 360);
    };

    const onAudio = (a: AudioFrame) => {
      if (document.hidden) return;
      const { settings: cfg, reducedMotion: rm, preview: isPreview } = cfgRef.current;
      const now = performance.now();
      const dtSec = Math.min(0.25, Math.max(0.01, (now - lastUpdateRef.current) / 1000));
      lastUpdateRef.current = now;

      if (rm) {
        const steady = isPreview ? 0.25 * cfg.intensity : Math.min(0.25, (a.rms || 0) * cfg.intensity * 0.4);
        applyOpacity(steady);
        return;
      }

      if (!a.active || (a.rms < 0.004 && a.bass < 0.004 && !a.beat)) {
        const target = isPreview ? 0.28 * cfg.intensity : 0;
        smoothRef.current = target;
        applyOpacity(target);
        return;
      }

      const raw = Math.min(1, ((a.bass || 0) * 0.72 + (a.beatStrength || 0) * 0.52) * cfg.sensitivity);
      const target = Math.min(0.84, raw * cfg.intensity);

      // Elapsed-time exponential smoothing (rate-independent across 15/30/60 Hz events)
      const tau = target > smoothRef.current ? 0.055 : 0.16;
      const alpha = 1 - Math.exp(-dtSec / tau);
      smoothRef.current += (target - smoothRef.current) * alpha;
      applyOpacity(smoothRef.current);
      scheduleFadeToZero();
    };

    const onVis = () => {
      if (document.hidden) {
        if (fadeTimerRef.current !== null) {
          window.clearTimeout(fadeTimerRef.current);
          fadeTimerRef.current = null;
        }
      } else {
        onAudio(audioBus.get());
      }
    };

    // Initialize immediately from latest cached frame
    onAudio(audio ?? audioBus.get());
    const unsub = audioBus.subscribe(onAudio);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVis);
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
    };
  }, [audio]);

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
        willChange: 'opacity',
        transition: reducedMotion ? 'opacity 280ms ease-out' : 'opacity 110ms linear',
        opacity: preview ? Math.max(0.22, settings.intensity * 0.45) : 0,
        ...staticStyle,
      }}
    />
  );
};
