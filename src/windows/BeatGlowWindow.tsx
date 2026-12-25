import React from 'react';
import { useAppStore } from '@/stores/appStore';
import { BeatGlowOverlay } from '@/features/beat-glow/BeatGlowOverlay';

export const BeatGlowWindow: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const audio = useAppStore((s) => s.audio);
  const playback = useAppStore((s) => s.playback);

  if (!settings.beatGlow.enabled) {
    return null;
  }

  return (
    <BeatGlowOverlay
      settings={settings.beatGlow}
      audio={audio}
      albumPalette={playback.track?.palette}
    />
  );
};
