import React, { useEffect, useRef } from 'react';
import type { AudioFrame, ColorPalette, WallpaperSceneConfig, WallpaperSceneId } from '@/types';
import { DEFAULT_SCENE_CONFIG } from '@/types';
import { resolveScenePalette, SCENE_RENDERERS } from './scenes';

interface WallpaperCanvasProps {
  sceneId: string;
  config?: WallpaperSceneConfig;
  audio: AudioFrame;
  albumPalette?: ColorPalette;
  isPlaying: boolean;
  fpsLimit?: number;
  paused?: boolean;
  reducedMotion?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Hardware-friendly procedural live wallpaper renderer with strict FPS throttling,
 * DPR cap (for sharp yet fast rendering on GTX 1660 / i7-3770), and smooth audio smoothing.
 */
export const WallpaperCanvas: React.FC<WallpaperCanvasProps> = ({
  sceneId,
  config = DEFAULT_SCENE_CONFIG,
  audio,
  albumPalette,
  isPlaying,
  fpsLimit = 30,
  paused = false,
  reducedMotion = false,
  className,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef(audio);
  const propsRef = useRef({ config, albumPalette, isPlaying, fpsLimit, paused, reducedMotion, sceneId });

  audioRef.current = audio;
  propsRef.current = { config, albumPalette, isPlaying, fpsLimit, paused, reducedMotion, sceneId };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const state: Record<string, any> = {};
    let rafId = 0;
    let lastTs = performance.now();
    let simTime = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let smoothBeat = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      // Cap DPR at 1.5 so wallpapers stay crisp without wasting fill-rate
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nw = Math.max(1, Math.floor(rect.width * dpr));
      const nh = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nw || canvas.height !== nh) {
        canvas.width = nw;
        canvas.height = nh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const p = propsRef.current;
      const targetInterval = 1000 / Math.max(8, p.reducedMotion ? 12 : p.fpsLimit);
      const elapsed = now - lastTs;
      if (elapsed < targetInterval) return;

      const dt = Math.min(0.08, elapsed / 1000);
      lastTs = now;

      if (p.paused) return;

      const speedBase = p.reducedMotion ? 0.25 : p.isPlaying ? 1.0 : 0.34;
      simTime += dt * speedBase * p.config.animationSpeed;

      const a = audioRef.current;
      const sens = p.config.musicSensitivity * p.config.reactionIntensity;
      const targetBass = p.reducedMotion ? 0 : (a.bass || 0) * sens;
      const targetMid = p.reducedMotion ? 0 : (a.mid || 0) * sens;
      const targetHigh = p.reducedMotion ? 0 : (a.high || 0) * sens;
      const targetBeat = p.reducedMotion ? 0 : (a.beatStrength || 0) * sens;

      smoothBass += (targetBass - smoothBass) * 0.28;
      smoothMid += (targetMid - smoothMid) * 0.24;
      smoothHigh += (targetHigh - smoothHigh) * 0.26;
      smoothBeat += (targetBeat - smoothBeat) * 0.35;

      const rect = canvas.getBoundingClientRect();
      const palette = resolveScenePalette(p.sceneId, p.config.palette, p.albumPalette);
      const renderer = SCENE_RENDERERS[p.sceneId as WallpaperSceneId] ?? SCENE_RENDERERS['neon-ocean'];

      renderer(
        {
          ctx,
          w: rect.width,
          h: rect.height,
          time: simTime,
          dt,
          audio: a,
          energy: Math.min(1, (smoothBass + smoothMid + smoothHigh) / 2.2),
          bass: Math.min(1.2, smoothBass),
          mid: Math.min(1.2, smoothMid),
          high: Math.min(1.2, smoothHigh),
          beat: Math.min(1.2, smoothBeat),
          palette,
          brightness: p.config.brightness,
        },
        state,
      );

      // Brightness dimming overlay
      if (p.config.brightness < 0.99) {
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(0.8, 1 - p.config.brightness))})`;
        ctx.fillRect(0, 0, rect.width, rect.height);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [sceneId]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        opacity: config.opacity,
        ...style,
      }}
    />
  );
};
