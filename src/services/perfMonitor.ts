export interface ScenePerfSample {
  id: string;
  fps: number;
  avgFrameMs: number;
  maxFrameMs: number;
  jitterMs: number;
  droppedFrames: number;
  renderMs: number;
  qualityScale: number;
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

  getScenes(): ScenePerfSample[] {
    return Array.from(this.scenes.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  getSummary() {
    const list = this.getScenes();
    const avgFps = list.length ? list.reduce((s, x) => s + x.fps, 0) / list.length : 0;
    const avgRenderMs = list.length ? list.reduce((s, x) => s + x.renderMs, 0) / list.length : 0;
    const dropped = list.reduce((s, x) => s + x.droppedFrames, 0);
    return {
      activeLoops: this.activeLoops.size,
      avgFps: Math.round(avgFps * 10) / 10,
      avgRenderMs: Math.round(avgRenderMs * 100) / 100,
      totalDroppedFrames: dropped,
      scenes: list,
    };
  }
}

export const perfMonitor = new PerfMonitor();
