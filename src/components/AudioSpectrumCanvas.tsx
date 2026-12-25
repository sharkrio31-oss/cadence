import React, { useEffect, useRef } from 'react';
import { audioBus } from '@/services/audioBus';
import { perfMonitor } from '@/services/perfMonitor';
import { createFrameScheduler, type FrameScheduler } from '@/utils/frameScheduler';

interface AudioSpectrumCanvasProps {
  colorA?: string;
  colorB?: string;
  height?: number;
  bars?: number;
  fpsLimit?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Zero-React-rerender Canvas2D audio spectrum visualizer (Cadence 1.2):
 * - Uses deadline-based timer-gated scheduler (ZERO 240Hz skip-loop wakeups!).
 * - Caches LinearGradient (rebuilt only on resize or color change).
 * - Suspends automatically when document is hidden.
 * - Elapsed-time smooth interpolation between audio updates.
 */
export const AudioSpectrumCanvas: React.FC<AudioSpectrumCanvasProps> = ({
  colorA = '#7c9dff',
  colorB = '#22d3ee',
  height = 38,
  bars = 24,
  fpsLimit = 30,
  className,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const schedulerRef = useRef<FrameScheduler | null>(null);
  const colorsRef = useRef({ colorA, colorB, bars });
  colorsRef.current = { colorA, colorB, bars };

  useEffect(() => {
    schedulerRef.current?.setTargetFps(fpsLimit);
  }, [fpsLimit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 200;
    let h = height;
    let cachedGradKey = '';
    let cachedGrad: CanvasGradient | null = null;
    const smooth = new Float32Array(bars);

    const resize = () => {
      const nw = Math.max(1, canvas.clientWidth);
      const nh = Math.max(1, canvas.clientHeight);
      if (nw === w && nh === h && cachedGrad) return;
      w = nw;
      h = nh;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cachedGradKey = '';
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const loopId = `spectrum:${Math.random().toString(36).slice(2, 6)}`;
    const unregister = perfMonitor.registerLoop(loopId);

    const sched = createFrameScheduler({
      targetFps: fpsLimit,
      pauseWhenHidden: true,
      statsIntervalMs: 1200,
      onFrame: (now, dt) => {
        const cfg = colorsRef.current;
        const gKey = `${cfg.colorA}|${cfg.colorB}|${h}`;
        if (gKey !== cachedGradKey || !cachedGrad) {
          cachedGradKey = gKey;
          const grad = ctx.createLinearGradient(0, h, 0, 0);
          grad.addColorStop(0, cfg.colorA);
          grad.addColorStop(1, cfg.colorB);
          cachedGrad = grad;
        }

        const a = audioBus.get();
        const spec = a.spectrum;
        ctx.clearRect(0, 0, w, h);

        const gap = 3;
        const count = cfg.bars;
        const bw = Math.max(2, (w - gap * (count - 1)) / count);
        ctx.fillStyle = cachedGrad;

        const k = 1 - Math.exp(-dt / 0.055);
        const isLive = a.active && a.rms >= 0.003;

        for (let i = 0; i < count; i++) {
          const target = isLive
            ? Math.max(0.05, spec[i % spec.length] ?? 0)
            : 0.07 + 0.025 * Math.sin(now * 0.002 + i * 0.5);
          smooth[i] += (target - smooth[i]) * k;
          const bh = Math.max(3, smooth[i] * (h - 2));
          ctx.beginPath();
          ctx.roundRect(i * (bw + gap), h - bh, bw, bh, 3);
          ctx.fill();
        }
      },
      onStats: (st) => {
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
          qualityScale: 1,
          timerToRafLatencyMs: st.timerToRafLatencyMs,
          suspended: st.suspended,
          updatedAt: performance.now(),
        });
      },
    });

    schedulerRef.current = sched;
    sched.start();

    return () => {
      schedulerRef.current = null;
      sched.dispose();
      ro.disconnect();
      unregister();
    };
  }, [height, bars]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ display: 'block', width: '100%', height, ...style }}
    />
  );
};
