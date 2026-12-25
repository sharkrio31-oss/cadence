import React, { useEffect, useRef } from 'react';
import { audioBus } from '@/services/audioBus';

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
 * Zero-React-rerender Canvas2D audio spectrum visualizer.
 * Reads directly from audioBus inside a throttled RAF loop and pauses when hidden.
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
  const colorsRef = useRef({ colorA, colorB, bars, fpsLimit });
  colorsRef.current = { colorA, colorB, bars, fpsLimit };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 200;
    let h = height;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, canvas.clientWidth);
      h = Math.max(1, canvas.clientHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    let lastTs = 0;
    const smooth = new Float32Array(bars);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const cfg = colorsRef.current;
      if (now - lastTs < 1000 / Math.max(10, cfg.fpsLimit)) return;
      lastTs = now;

      const a = audioBus.get();
      const spec = a.spectrum;
      ctx.clearRect(0, 0, w, h);

      const gap = 3;
      const count = cfg.bars;
      const bw = Math.max(2, (w - gap * (count - 1)) / count);
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, cfg.colorA);
      grad.addColorStop(1, cfg.colorB);
      ctx.fillStyle = grad;

      for (let i = 0; i < count; i++) {
        const target = a.active
          ? Math.max(0.05, spec[i % spec.length] ?? 0)
          : 0.08 + 0.03 * Math.sin(now * 0.002 + i * 0.5);
        smooth[i] += (target - smooth[i]) * 0.35;
        const bh = Math.max(3, smooth[i] * (h - 2));
        const x = i * (bw + gap);
        const y = h - bh;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, 3);
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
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
