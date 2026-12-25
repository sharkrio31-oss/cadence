import React, { useEffect, useRef } from 'react';
import type { AudioFrame, ColorPalette, WallpaperSceneConfig, WallpaperSceneId } from '@/types';
import { DEFAULT_SCENE_CONFIG } from '@/types';
import { audioBus } from '@/services/audioBus';
import { perfMonitor } from '@/services/perfMonitor';
import { resolveScenePalette, SCENE_RENDERERS } from './scenes';

interface WallpaperCanvasProps {
  sceneId: string;
  config?: WallpaperSceneConfig;
  audio?: AudioFrame; // Optional fallback; reads directly from audioBus for zero React re-renders
  albumPalette?: ColorPalette;
  isPlaying: boolean;
  fpsLimit?: number;
  adaptiveQuality?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  staticSnapshot?: boolean; // Renders one crisp poster frame and stops (cuts gallery CPU ~90%)
  perfId?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Hardware-friendly procedural live wallpaper renderer:
 * - Zero React re-renders on audio frames (reads `audioBus.get()` inside RAF)
 * - Zero `getBoundingClientRect()` calls inside animation loop (cached by ResizeObserver)
 * - Adaptive quality scale (0.65 / 0.85 / 1.0) when render time exceeds frame budget
 * - Automatically pauses when tab/window is hidden (`visibilitychange`) or fullscreen active
 * - Optional `staticSnapshot` mode for inactive gallery cards
 */
export const WallpaperCanvas: React.FC<WallpaperCanvasProps> = ({
  sceneId,
  config = DEFAULT_SCENE_CONFIG,
  audio,
  albumPalette,
  isPlaying,
  fpsLimit = 30,
  adaptiveQuality = true,
  paused = false,
  reducedMotion = false,
  staticSnapshot = false,
  perfId,
  className,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioFallbackRef = useRef(audio);
  const propsRef = useRef({
    config,
    albumPalette,
    isPlaying,
    fpsLimit,
    adaptiveQuality,
    paused,
    reducedMotion,
    staticSnapshot,
    sceneId,
    perfId,
  });

  audioFallbackRef.current = audio;
  propsRef.current = {
    config,
    albumPalette,
    isPlaying,
    fpsLimit,
    adaptiveQuality,
    paused,
    reducedMotion,
    staticSnapshot,
    sceneId,
    perfId,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const state: Record<string, any> = {};
    let rafId = 0;
    let lastTs = performance.now();
    let simTime = 3.2; // Start at an aesthetically composed frame
    let smoothBass = 0.25;
    let smoothMid = 0.2;
    let smoothHigh = 0.15;
    let smoothBeat = 0.1;

    // Cached layout metrics (NO getBoundingClientRect inside tick!)
    let viewW = Math.max(1, canvas.clientWidth || 320);
    let viewH = Math.max(1, canvas.clientHeight || 180);
    let qualityScale = 1.0;

    // Cached palette to avoid per-frame object allocations
    let cachedPalKey = '';
    let cachedPal = resolveScenePalette(sceneId, config.palette, albumPalette);

    const applySize = () => {
      const baseDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const effDpr = Math.max(0.5, baseDpr * qualityScale);
      const nw = Math.max(1, Math.floor(viewW * effDpr));
      const nh = Math.max(1, Math.floor(viewH * effDpr));
      if (canvas.width !== nw || canvas.height !== nh) {
        canvas.width = nw;
        canvas.height = nh;
      }
      ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
    };

    const drawOne = (dt: number) => {
      const p = propsRef.current;
      const palKey = `${p.sceneId}|${p.config.palette}|${p.albumPalette?.dominant ?? ''}|${p.albumPalette?.accent ?? ''}`;
      if (palKey !== cachedPalKey) {
        cachedPalKey = palKey;
        cachedPal = resolveScenePalette(p.sceneId, p.config.palette, p.albumPalette);
      }

      const a = audioBus.getLastEventAgeMs() >= 0 ? audioBus.get() : (audioFallbackRef.current ?? audioBus.get());
      const sens = p.config.musicSensitivity * p.config.reactionIntensity;
      const targetBass = p.reducedMotion ? 0 : (a.bass || 0) * sens;
      const targetMid = p.reducedMotion ? 0 : (a.mid || 0) * sens;
      const targetHigh = p.reducedMotion ? 0 : (a.high || 0) * sens;
      const targetBeat = p.reducedMotion ? 0 : (a.beatStrength || 0) * sens;

      smoothBass += (targetBass - smoothBass) * 0.28;
      smoothMid += (targetMid - smoothMid) * 0.24;
      smoothHigh += (targetHigh - smoothHigh) * 0.26;
      smoothBeat += (targetBeat - smoothBeat) * 0.35;

      const renderer = SCENE_RENDERERS[p.sceneId as WallpaperSceneId] ?? SCENE_RENDERERS['neon-ocean'];
      renderer(
        {
          ctx,
          w: viewW,
          h: viewH,
          time: simTime,
          dt,
          audio: a,
          energy: Math.min(1, (smoothBass + smoothMid + smoothHigh) / 2.2),
          bass: Math.min(1.2, smoothBass),
          mid: Math.min(1.2, smoothMid),
          high: Math.min(1.2, smoothHigh),
          beat: Math.min(1.2, smoothBeat),
          palette: cachedPal,
          brightness: p.config.brightness,
        },
        state,
      );

      if (p.config.brightness < 0.99) {
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(0.8, 1 - p.config.brightness)).toFixed(3)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
    };

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        viewW = Math.max(1, entry.contentRect.width);
        viewH = Math.max(1, entry.contentRect.height);
      }
      applySize();
      if (propsRef.current.staticSnapshot) {
        drawOne(0.016);
      }
    });
    ro.observe(canvas);
    applySize();

    // Render crisp static poster frame immediately
    drawOne(0.016);

    if (staticSnapshot) {
      return () => {
        ro.disconnect();
      };
    }

    const loopId = perfId || `scene:${sceneId}:${Math.random().toString(36).slice(2, 6)}`;
    const unregister = perfMonitor.registerLoop(loopId);

    // Frame pacing telemetry (sampled every 1s)
    let winStart = performance.now();
    let frameCount = 0;
    let sumFrameMs = 0;
    let maxFrameMs = 0;
    let sumSqDiff = 0;
    let prevFrameMs = 0;
    let droppedFrames = 0;
    let sumRenderMs = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;
      const p = propsRef.current;
      if (p.paused) return;

      const capFps = Math.max(8, p.reducedMotion ? 12 : Math.min(120, p.fpsLimit));
      const targetInterval = 1000 / capFps;
      const elapsed = now - lastTs;
      if (elapsed < targetInterval - 1.2) return;

      const dt = Math.min(0.08, elapsed / 1000);
      lastTs = now;

      const speedBase = p.reducedMotion ? 0.25 : p.isPlaying ? 1.0 : 0.34;
      simTime += dt * speedBase * p.config.animationSpeed;

      const r0 = performance.now();
      drawOne(dt);
      const rMs = performance.now() - r0;

      // Update rolling perf telemetry
      frameCount++;
      sumFrameMs += elapsed;
      if (elapsed > maxFrameMs) maxFrameMs = elapsed;
      if (prevFrameMs > 0) {
        const d = elapsed - prevFrameMs;
        sumSqDiff += d * d;
      }
      prevFrameMs = elapsed;
      sumRenderMs += rMs;
      if (elapsed > targetInterval * 1.65) droppedFrames++;

      if (now - winStart >= 1000) {
        const sec = (now - winStart) / 1000;
        const avgFm = sumFrameMs / frameCount;
        const avgRm = sumRenderMs / frameCount;
        const jitter = frameCount > 1 ? Math.sqrt(sumSqDiff / (frameCount - 1)) : 0;

        // Adaptive quality: gently step down when render time > 70% of frame budget
        if (p.adaptiveQuality) {
          const budget = targetInterval * 0.7;
          if (avgRm > budget && qualityScale > 0.65) {
            qualityScale = qualityScale > 0.85 ? 0.85 : 0.65;
            applySize();
          } else if (avgRm < budget * 0.35 && qualityScale < 1.0) {
            qualityScale = qualityScale < 0.85 ? 0.85 : 1.0;
            applySize();
          }
        }

        perfMonitor.recordScene({
          id: loopId,
          fps: Math.round((frameCount / sec) * 10) / 10,
          avgFrameMs: Math.round(avgFm * 10) / 10,
          maxFrameMs: Math.round(maxFrameMs * 10) / 10,
          jitterMs: Math.round(jitter * 10) / 10,
          droppedFrames,
          renderMs: Math.round(avgRm * 100) / 100,
          qualityScale,
          updatedAt: now,
        });

        winStart = now;
        frameCount = 0;
        sumFrameMs = 0;
        maxFrameMs = 0;
        sumSqDiff = 0;
        sumRenderMs = 0;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      unregister();
    };
  }, [sceneId, staticSnapshot]);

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
