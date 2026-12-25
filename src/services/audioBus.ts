import type { AudioFrame } from '@/types';

type AudioListener = (frame: AudioFrame) => void;

const EMPTY_AUDIO: AudioFrame = {
  rms: 0,
  bass: 0,
  mid: 0,
  high: 0,
  beat: false,
  beatStrength: 0,
  spectrum: new Array(24).fill(0),
  isSynthetic: false,
  active: false,
  error: null,
  processUs: 0,
};

/**
 * High-frequency non-reactive audio frame bus.
 * Canvas & RAF consumers read `audioBus.get()` directly with zero React re-renders.
 * UI metric badges subscribe with a throttled hook (useAudioMetrics).
 */
class AudioBus {
  private current: AudioFrame = EMPTY_AUDIO;
  private listeners = new Set<AudioListener>();
  private lastEventTs = 0;

  push(frame: AudioFrame) {
    this.current = frame;
    this.lastEventTs = performance.now();
    this.listeners.forEach((fn) => fn(frame));
  }

  get(): AudioFrame {
    return this.current;
  }

  getLastEventAgeMs(): number {
    return this.lastEventTs === 0 ? -1 : performance.now() - this.lastEventTs;
  }

  subscribe(fn: AudioListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const audioBus = new AudioBus();
