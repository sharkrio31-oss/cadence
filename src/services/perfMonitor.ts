export interface ScenePerfSample {
  id: string;
  requestedFps: number;
  fps: number;
  rafCallbacksPerSec: number;
  renderFrequency: number;
  avgFrameMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  jitterMs: number;
  droppedFrames: number;
  renderMs: number;
  qualityScale: number;
  timerToRafLatencyMs: number;
  suspended: boolean;
  updatedAt: number;
}

class PerfMonitor {
  private activeLoops = new Set<string>();
  private scenes = new Map<string, ScenePerfSample>();

  registerLoop(id: string): () => void {
    this.activeLoops.add(id);
    return () => {
      this.activeLoops.delete(id);
      this.scenes.delete(id);
    };
  }

  recordScene(sample: ScenePerfSample) {
    this.scenes.set(sample.id, sample);
  }

  getActiveLoopCount(): number {
    return this.activeLoops.size;
  }

  getSuspendedLoopCount(): number {
    let n = 0;
    for (const s of this.scenes.values()) {
      if (s.suspended) n++;
    }
    return n;
  }

  getScenes(): ScenePerfSample[] {
    return Array.from(this.scenes.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  getSummary() {
    const list = this.getScenes();
    const active = list.filter((x) => !x.suspended);
    const avgFps = active.length ? active.reduce((s, x) => s + x.fps, 0) / active.length : 0;
    const avgRenderMs = active.length ? active.reduce((s, x) => s + x.renderMs, 0) / active.length : 0;
    const dropped = list.reduce((s, x) => s + x.droppedFrames, 0);
    return {
      activeLoops: this.activeLoops.size,
      suspendedLoops: this.getSuspendedLoopCount(),
      avgFps: Math.round(avgFps * 10) / 10,
      avgRenderMs: Math.round(avgRenderMs * 100) / 100,
      totalDroppedFrames: dropped,
      scenes: list,
    };
  }
}

export const perfMonitor = new PerfMonitor();
