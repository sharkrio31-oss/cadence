import { useEffect, useState } from 'react';
import type { AudioFrame } from '@/types';
import { audioBus } from '@/services/audioBus';

/**
 * Throttled React subscriber for lightweight numeric audio readouts (default 5 Hz).
 * Never use inside heavy pages — mount in a small leaf component or use audioBus.get() in RAF.
 */
export function useAudioMetrics(intervalMs = 200): AudioFrame {
  const [frame, setFrame] = useState<AudioFrame>(() => audioBus.get());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setFrame(audioBus.get());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return frame;
}
