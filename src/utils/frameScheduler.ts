export interface FrameSchedulerStats {
  requestedFps: number;
  actualFps: number;
  rafCallbacksPerSec: number;
  renderFrequency: number;
  avgFrameMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  jitterMs: number;
  droppedFrames: number;
  avgRenderMs: number;
  timerToRafLatencyMs: number;
  suspended: boolean;
}

export interface FrameSchedulerOptions {
  targetFps: number;
  onFrame: (timestampMs: number, dtSec: number) => void;
  onStats?: (stats: FrameSchedulerStats) => void;
  pauseWhenHidden?: boolean;
  statsIntervalMs?: number;
}

export interface FrameScheduler {
  start: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
  setTargetFps: (fps: number) => void;
  isRunning: () => boolean;
  isSuspended: () => boolean;
  getStats: () => FrameSchedulerStats;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

/**
 * Deadline-based, timer-gated + one-shot VSync-aligned frame scheduler.
 * Unlike a continuous `requestAnimationFrame` loop that skips frames on 240Hz monitors,
 * this scheduler sleeps via a single `setTimeout` until shortly before the next frame
 * deadline, then queues a single `requestAnimationFrame` for clean VSync presentation.
 *
 * Guarantees at most ONE pending timer and ONE pending RAF callback at any instant.
 */
export function createFrameScheduler(opts: FrameSchedulerOptions): FrameScheduler {
  let targetFps = clampFps(opts.targetFps);
  const pauseWhenHidden = opts.pauseWhenHidden ?? true;
  const statsIntervalMs = opts.statsIntervalMs ?? 1000;

  let started = false;
  let paused = false;
  let disposed = false;
  let hidden = pauseWhenHidden && typeof document !== 'undefined' ? document.hidden : false;

  let timerId: number | null = null;
  let rafId: number | null = null;
  let nextDeadline = 0;
  let lastFrameTs = 0;
  let timerFiredAt = 0;
  let timerToRafLatency = 1.8; // initial conservative estimate (ms)

  // Rolling window telemetry
  let winStart = 0;
  let rafWakeups = 0;
  let rendered = 0;
  let droppedFrames = 0;
  let sumRenderMs = 0;
  let frameDts: number[] = [];
  let sumSqDiff = 0;
  let prevFrameDt = 0;

  let lastStats: FrameSchedulerStats = {
    requestedFps: targetFps,
    actualFps: 0,
    rafCallbacksPerSec: 0,
    renderFrequency: 0,
    avgFrameMs: 0,
    p50FrameMs: 0,
    p95FrameMs: 0,
    p99FrameMs: 0,
    maxFrameMs: 0,
    jitterMs: 0,
    droppedFrames: 0,
    avgRenderMs: 0,
    timerToRafLatencyMs: timerToRafLatency,
    suspended: hidden,
  };

  const nowFn = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  const cancelPending = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const flushStats = (now: number) => {
    const elapsedSec = Math.max(0.001, (now - winStart) / 1000);
    const intervalMs = 1000 / targetFps;
    const sorted = frameDts.slice().sort((a, b) => a - b);
    const avgFm = sorted.length ? sorted.reduce((s, v) => s + v, 0) / sorted.length : 0;
    const jitter = rendered > 1 ? Math.sqrt(sumSqDiff / (rendered - 1)) : 0;
    const fps = rendered / elapsedSec;

    lastStats = {
      requestedFps: targetFps,
      actualFps: round1(fps),
      rafCallbacksPerSec: round1(rafWakeups / elapsedSec),
      renderFrequency: round1(fps),
      avgFrameMs: round1(avgFm),
      p50FrameMs: round1(percentile(sorted, 50)),
      p95FrameMs: round1(percentile(sorted, 95)),
      p99FrameMs: round1(percentile(sorted, 99)),
      maxFrameMs: round1(sorted.length ? sorted[sorted.length - 1] : 0),
      jitterMs: round1(jitter),
      droppedFrames,
      avgRenderMs: round2(rendered > 0 ? sumRenderMs / rendered : 0),
      timerToRafLatencyMs: round2(timerToRafLatency),
      suspended: paused || hidden,
    };

    // Reset window
    winStart = now;
    rafWakeups = 0;
    rendered = 0;
    sumRenderMs = 0;
    frameDts = [];
    sumSqDiff = 0;
    prevFrameDt = 0;

    opts.onStats?.(lastStats);
    void intervalMs;
  };

  const scheduleNext = (now: number) => {
    if (disposed || !started || paused || hidden) return;
    if (timerId !== null || rafId !== null) return;

    const interval = 1000 / targetFps;
    if (nextDeadline === 0 || now - nextDeadline > interval * 2) {
      nextDeadline = now + interval;
    } else {
      nextDeadline += interval;
    }

    const waitMs = nextDeadline - now - timerToRafLatency;
    const docHidden = typeof document !== 'undefined' && document.hidden;
    const runDirectlyOnTimer = !pauseWhenHidden && docHidden;

    if (runDirectlyOnTimer) {
      // Chromium/WebView2 can suspend requestAnimationFrame inside an occluded WorkerW
      // desktop window. When pauseWhenHidden is false (live wallpaper), step strictly
      // on the deadline timer so animation stays alive without 240Hz polling.
      timerId = window.setTimeout(() => {
        timerId = null;
        if (disposed || !started || paused) return;
        onRaf(nowFn());
      }, Math.max(4, Math.floor(waitMs > 0 ? waitMs : interval)));
    } else if (waitMs > 4.5) {
      timerId = window.setTimeout(() => {
        timerId = null;
        if (disposed || !started || paused || hidden) return;
        timerFiredAt = nowFn();
        rafId = window.requestAnimationFrame(onRaf);
      }, Math.floor(waitMs));
    } else {
      timerFiredAt = now;
      rafId = window.requestAnimationFrame(onRaf);
    }
  };

  const onRaf = (rafTs: number) => {
    rafId = null;
    if (disposed || !started || paused || hidden) return;

    rafWakeups++;
    const now = rafTs > 0 ? rafTs : nowFn();

    if (timerFiredAt > 0) {
      const lat = Math.max(0, Math.min(12, nowFn() - timerFiredAt));
      timerToRafLatency = timerToRafLatency * 0.8 + lat * 0.2;
      timerFiredAt = 0;
    }

    const interval = 1000 / targetFps;
    const rawDtMs = lastFrameTs > 0 ? Math.max(0.1, now - lastFrameTs) : interval;
    const dtSec = Math.min(0.1, rawDtMs / 1000);
    lastFrameTs = now;

    const r0 = nowFn();
    try {
      opts.onFrame(now, dtSec);
    } catch (err) {
      console.error('[frameScheduler] onFrame error:', err);
    }
    const rMs = Math.max(0, nowFn() - r0);

    rendered++;
    sumRenderMs += rMs;
    frameDts.push(rawDtMs);
    if (prevFrameDt > 0) {
      const diff = rawDtMs - prevFrameDt;
      sumSqDiff += diff * diff;
    }
    prevFrameDt = rawDtMs;
    if (rawDtMs > interval * 1.65) {
      droppedFrames++;
    }

    if (winStart === 0) winStart = now;
    if (now - winStart >= statsIntervalMs) {
      flushStats(now);
    }

    scheduleNext(nowFn());
  };

  const onVisibilityChange = () => {
    if (!pauseWhenHidden) return;
    hidden = typeof document !== 'undefined' ? document.hidden : false;
    if (hidden) {
      cancelPending();
      lastStats = { ...lastStats, suspended: true, actualFps: 0, rafCallbacksPerSec: 0 };
      opts.onStats?.(lastStats);
    } else if (started && !paused && !disposed) {
      const now = nowFn();
      nextDeadline = now;
      lastFrameTs = now;
      winStart = now;
      scheduleNext(now);
    }
  };

  return {
    start: () => {
      if (disposed || started) return;
      started = true;
      if (pauseWhenHidden && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
      const now = nowFn();
      winStart = now;
      lastFrameTs = now;
      nextDeadline = now;
      scheduleNext(now);
    },
    pause: () => {
      if (paused || disposed) return;
      paused = true;
      cancelPending();
      lastStats = { ...lastStats, suspended: true, actualFps: 0, rafCallbacksPerSec: 0 };
      opts.onStats?.(lastStats);
    },
    resume: () => {
      if (!paused || disposed) return;
      paused = false;
      if (started && !hidden) {
        const now = nowFn();
        nextDeadline = now;
        lastFrameTs = now;
        winStart = now;
        scheduleNext(now);
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      started = false;
      cancelPending();
      if (pauseWhenHidden && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
    setTargetFps: (fps: number) => {
      const next = clampFps(fps);
      if (next === targetFps) return;
      targetFps = next;
      lastStats = { ...lastStats, requestedFps: targetFps };
      // Reschedule cleanly only if currently waiting
      if (started && !paused && !hidden && timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
        nextDeadline = nowFn();
        scheduleNext(nextDeadline);
      }
    },
    isRunning: () => started && !paused && !hidden && !disposed,
    isSuspended: () => paused || hidden,
    getStats: () => lastStats,
  };
}

function clampFps(fps: number): number {
  if (!Number.isFinite(fps)) return 30;
  return Math.max(5, Math.min(120, Math.round(fps)));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
