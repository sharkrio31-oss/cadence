import React, { useEffect, useRef } from 'react';
import type { AudioFrame, ColorPalette, WallpaperSceneConfig, WallpaperSceneId } from '@/types';
import { DEFAULT_SCENE_CONFIG } from '@/types';
import { audioBus } from '@/services/audioBus';
import { ipc } from '@/services/ipc';
import { perfMonitor } from '@/services/perfMonitor';
import { createFrameScheduler, type FrameScheduler } from '@/utils/frameScheduler';
import { resolveScenePalette, SCENE_RENDERERS } from './scenes';

interface WallpaperCanvasProps {
  sceneId: string;
  config?: WallpaperSceneConfig;
  audio?: AudioFrame;
  albumPalette?: ColorPalette;
  isPlaying: boolean;
  fpsLimit?: number;
  adaptiveQuality?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  staticSnapshot?: boolean;
  pauseWhenHidden?: boolean;
  perfId?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Hardware-friendly procedural live wallpaper renderer (Cadence 1.2):
 * - Deadline-based timer-gated + one-shot RAF scheduler (ZERO 240Hz skip-loop wakeups!)
 * - Zero React re-renders on audio frames (reads `audioBus.get()` inside onFrame)
 * - Zero `getBoundingClientRect()` calls inside animation loop (cached by ResizeObserver)
 * - Smart adaptive quality based on actual renderMs, P95 frame time, jitter & dropped frames
 * - Automatic suspend when hidden, paused, or inactive
 * - Static snapshot poster mode for non-hovered gallery cards
 */
export const WallpaperCanvas: React.FC<WallpaperCanvasProps> = ({
  sceneId,
  config = DEFAULT_SCENE_CONFIG,
  audio,
  albumPalette,
  isPlaying,
  fpsLimit = 60,
  adaptiveQuality = true,
  paused = false,
  reducedMotion = false,
  staticSnapshot = false,
  pauseWhenHidden = true,
  perfId,
  className,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const schedulerRef = useRef<FrameScheduler | null>(null);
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

  // Update target FPS & pause state dynamically without recreating canvas/scheduler
  useEffect(() => {
    const sched = schedulerRef.current;
    if (!sched) return;
    const effFps = reducedMotion ? 12 : Math.max(8, Math.min(120, fpsLimit));
    sched.setTargetFps(effFps);
    if (paused) sched.pause();
    else sched.resume();
  }, [fpsLimit, paused, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const state: Record<string, any> = {};
    let simTime = 3.2;
    let smoothBass = 0.25;
    let smoothMid = 0.2;
    let smoothHigh = 0.15;
    let smoothBeat = 0.1;

    let viewW = Math.max(1, canvas.clientWidth || 320);
    let viewH = Math.max(1, canvas.clientHeight || 180);
    let qualityScale = 1.0;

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

      // Elapsed-time smoothing so visual feel is identical at 30, 60, and 120 FPS
      const att = 1 - Math.exp(-dt / 0.08);
      smoothBass += (targetBass - smoothBass) * att;
      smoothMid += (targetMid - smoothMid) * att;
      smoothHigh += (targetHigh - smoothHigh) * att;
      smoothBeat += (targetBeat - smoothBeat) * (1 - Math.exp(-dt / 0.055));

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
        const nw = Math.max(1, entry.contentRect.width);
        const nh = Math.max(1, entry.contentRect.height);
        if (Math.abs(nw - viewW) > 0.5 || Math.abs(nh - viewH) > 0.5) {
          viewW = nw;
          viewH = nh;
          applySize();
          if (propsRef.current.staticSnapshot) {
            drawOne(0.016);
          }
        }
      }
    });
    ro.observe(canvas);
    applySize();
    drawOne(0.016);

    if (staticSnapshot) {
      return () => {
        ro.disconnect();
      };
    }

    const loopId = perfId || `scene:${sceneId}:${Math.random().toString(36).slice(2, 6)}`;
    const unregister = perfMonitor.registerLoop(loopId);

    const effFps = propsRef.current.reducedMotion
      ? 12
      : Math.max(8, Math.min(120, propsRef.current.fpsLimit));

    const sched = createFrameScheduler({
      targetFps: effFps,
      pauseWhenHidden,
      statsIntervalMs: 1000,
      onFrame: (_ts, dt) => {
        const p = propsRef.current;
        const speedBase = p.reducedMotion ? 0.25 : p.isPlaying ? 1.0 : 0.34;
        simTime += dt * speedBase * p.config.animationSpeed;
        drawOne(dt);
      },
      onStats: (st) => {
        const p = propsRef.current;
        // Smart adaptive quality: step down ONLY when actual rendering is genuinely slow
        if (p.adaptiveQuality && !st.suspended && st.actualFps > 0) {
          const budgetMs = 1000 / Math.max(1, st.requestedFps);
          const renderOverloaded = st.avgRenderMs > budgetMs * 0.68;
          const sustainedSlow = st.actualFps < st.requestedFps * 0.72 && st.avgRenderMs > budgetMs * 0.48;
          const clearlyFast = st.avgRenderMs < budgetMs * 0.28 && st.p95FrameMs < budgetMs * 1.25;

          if ((renderOverloaded || sustainedSlow) && qualityScale > 0.65) {
            qualityScale = qualityScale > 0.85 ? 0.85 : 0.65;
            applySize();
          } else if (clearlyFast && qualityScale < 1.0) {
            qualityScale = qualityScale < 0.85 ? 0.85 : 1.0;
            applySize();
          }
        }

        if (loopId === 'desktop-wallpaper') {
          const a = audioBus.get();
          ipc.diagLog(
            'WP_TICK',
            `scene=${p.sceneId} hidden=${document.hidden} fps=${st.actualFps} raf/s=${st.rafCallbacksPerSec} paused=${p.paused} audAge=${Math.round(audioBus.getLastEventAgeMs())}ms rms=${a.rms.toFixed(3)} bass=${a.bass.toFixed(3)} q=${qualityScale}`,
          );
        }
        perfMonitor.recordScene({
          id: loopId,
          requestedFps: st.requestedFps,
          fps: st.actualFps,
          rafCallbacksPerSec: st.rafCallbacksPerSec,
          renderFrequency: st.renderFrequency,
          avgFrameMs: st.avgFrameMs,
          p50FrameMs: st.p50FrameMs,
          p95FrameMs: st.p95FrameMs,
          p99FrameMs: st.p99FrameMs,
          maxFrameMs: st.maxFrameMs,
          jitterMs: st.jitterMs,
          droppedFrames: st.droppedFrames,
          renderMs: st.avgRenderMs,
          qualityScale,
          timerToRafLatencyMs: st.timerToRafLatencyMs,
          suspended: st.suspended,
          updatedAt: performance.now(),
        });
      },
    });

    schedulerRef.current = sched;
    sched.start();
    if (propsRef.current.paused) {
      sched.pause();
    }

    return () => {
      schedulerRef.current = null;
      sched.dispose();
      ro.disconnect();
      unregister();
    };
  }, [sceneId, staticSnapshot, pauseWhenHidden]);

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
