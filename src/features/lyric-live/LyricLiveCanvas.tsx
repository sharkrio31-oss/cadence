import React, { useEffect, useRef } from 'react';
import type { LyricLiveSettings, LyricsResult, Track } from '@/types';
import { audioBus } from '@/services/audioBus';
import { ipc } from '@/services/ipc';
import { perfMonitor } from '@/services/perfMonitor';
import { createFrameScheduler, type FrameScheduler } from '@/utils/frameScheduler';
import { LyricLiveEngine } from './engine';

interface LyricLiveCanvasProps {
  track: Track | null;
  lyrics: LyricsResult | null;
  settings: LyricLiveSettings;
  reducedMotion?: boolean;
  paused?: boolean;
  previewDemo?: boolean;
  pauseWhenHidden?: boolean;
  perfId?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * React host for the unified single-canvas LyricLiveEngine.
 * Zero React re-renders on audio frames or playback clock ticks.
 * Uses deadline-based timer-gated `createFrameScheduler`.
 */
export const LyricLiveCanvas: React.FC<LyricLiveCanvasProps> = ({
  track,
  lyrics,
  settings,
  reducedMotion = false,
  paused = false,
  previewDemo = false,
  pauseWhenHidden = true,
  perfId = 'lyric-live',
  className,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const schedulerRef = useRef<FrameScheduler | null>(null);
  const dataRef = useRef({ track, lyrics, settings, reducedMotion, paused, previewDemo });
  dataRef.current = { track, lyrics, settings, reducedMotion, paused, previewDemo };

  useEffect(() => {
    const sched = schedulerRef.current;
    if (!sched) return;
    sched.setTargetFps(reducedMotion ? 12 : settings.fpsLimit);
    if (paused) sched.pause();
    else sched.resume();
  }, [settings.fpsLimit, reducedMotion, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const engine = new LyricLiveEngine();
    let viewW = Math.max(1, canvas.clientWidth || 640);
    let viewH = Math.max(1, canvas.clientHeight || 360);
    let qualityScale = 1.0;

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

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(1, entry.contentRect.width);
        const nh = Math.max(1, entry.contentRect.height);
        if (Math.abs(nw - viewW) > 0.5 || Math.abs(nh - viewH) > 0.5) {
          viewW = nw;
          viewH = nh;
          applySize();
        }
      }
    });
    ro.observe(canvas);
    applySize();

    const unregister = perfMonitor.registerLoop(perfId);
    const sched = createFrameScheduler({
      targetFps: dataRef.current.reducedMotion ? 12 : dataRef.current.settings.fpsLimit,
      pauseWhenHidden,
      statsIntervalMs: 1000,
      onFrame: (_ts, dtSec) => {
        const d = dataRef.current;
        engine.render(ctx, viewW, viewH, dtSec, {
          track: d.track,
          lyrics: d.lyrics,
          settings: d.settings,
          audio: audioBus.get(),
          nowMs: Date.now(),
          reducedMotion: d.reducedMotion,
          previewDemo: d.previewDemo,
        });
      },
      onStats: (st) => {
        const d = dataRef.current;
        if (d.settings.adaptiveQuality && !st.suspended && st.actualFps > 0) {
          const budget = 1000 / Math.max(1, st.requestedFps);
          if (st.avgRenderMs > budget * 0.72 && qualityScale > 0.65) {
            qualityScale = qualityScale > 0.85 ? 0.85 : 0.65;
            applySize();
          } else if (st.avgRenderMs < budget * 0.3 && qualityScale < 1.0) {
            qualityScale = qualityScale < 0.85 ? 0.85 : 1.0;
            applySize();
          }
        }
        const tel = engine.getTelemetry();
        if (perfId === 'desktop-lyric-live') {
          ipc.diagLog(
            'LL_TICK',
            `mode=${d.settings.mode} hidden=${document.hidden} vis=${document.visibilityState} frames=${tel.framesRendered} fps=${st.actualFps} raf/s=${st.rafCallbacksPerSec} renderMs=${st.avgRenderMs} paused=${d.paused} audAge=${Math.round(audioBus.getLastEventAgeMs())}ms rms=${tel.rms.toFixed(3)} bass=${tel.bass.toFixed(3)} mid=${tel.mid.toFixed(3)} high=${tel.high.toFixed(3)} beats=${tel.beatCount} pos=${Math.round(tel.posMs)} lines=${tel.lineCount} idx=${tel.activeLineIdx} text='${tel.activeLineText.slice(0, 32)}'`,
          );
        }
        perfMonitor.recordScene({
          id: perfId,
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
    if (dataRef.current.paused) sched.pause();

    return () => {
      schedulerRef.current = null;
      sched.dispose();
      ro.disconnect();
      unregister();
    };
  }, [perfId, pauseWhenHidden]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ display: 'block', width: '100%', height: '100%', ...style }}
    />
  );
};
