import type { LyricLiveModeId, LyricLiveMoodProfile } from '@/types';

export interface LyricLiveModeMeta {
  id: LyricLiveModeId;
  name: string;
  tagline: string;
  description: string;
  accentHint: string;
}

export const LYRIC_LIVE_MODES: LyricLiveModeMeta[] = [
  {
    id: 'constellation',
    name: 'Constellation',
    tagline: 'Starlight word graph',
    description: 'Words become luminous stars connected by living filaments that reshape every line.',
    accentHint: '#818cf8',
  },
  {
    id: 'flow',
    name: 'Flow',
    tagline: 'Geometry-locked waves',
    description: 'Lyrics ride directly along deformed harmonic waves synced to bass and mids.',
    accentHint: '#22d3ee',
  },
  {
    id: 'kinetic',
    name: 'Kinetic',
    tagline: 'Dynamic energy stage',
    description: 'Words emerge, scale, tilt, and glide across beat-synced geometric rays.',
    accentHint: '#f43f5e',
  },
  {
    id: 'particle',
    name: 'Particle',
    tagline: 'Assembling dust field',
    description: 'Particles swarm into the actual glyph shapes of each lyric and burst on beats.',
    accentHint: '#a78bfa',
  },
  {
    id: 'spiral',
    name: 'Spiral',
    tagline: 'Deep vortex tunnel',
    description: 'Lines and words travel outward along a rotating logarithmic spiral ribbon.',
    accentHint: '#f59e0b',
  },
  {
    id: 'ink',
    name: 'Ink',
    tagline: 'Watercolor bloom wash',
    description: 'Words emerge organically through diffusing sumi-e ink clouds and pigment rings.',
    accentHint: '#f472b6',
  },
  {
    id: 'horizon',
    name: 'Horizon',
    tagline: 'Cinematic sunset plane',
    description: 'Lyrics hover above an atmospheric horizon with mirrored water-wave reflections.',
    accentHint: '#38bdf8',
  },
  {
    id: 'orbit',
    name: 'Orbit',
    tagline: 'Album-core planetary ring',
    description: 'Words travel along circular orbital paths around a glowing album-art energy core.',
    accentHint: '#34d399',
  },
];

export interface MoodScalar {
  energyBias: number;
  speedMult: number;
  particleMult: number;
  glowMult: number;
  label: string;
}

export const MOOD_PROFILES: Array<{
  id: LyricLiveMoodProfile;
  name: string;
  description: string;
}> = [
  { id: 'auto-energy', name: 'Auto (Energy)', description: 'Derives visual pacing smoothly from measurable RMS, bass & treble.' },
  { id: 'chill', name: 'Chill', description: 'Gentle drift, softer contrast, calmer particle speed.' },
  { id: 'energetic', name: 'Energetic', description: 'Snappier transitions, stronger beat pulses & particle bursts.' },
  { id: 'nocturnal', name: 'Nocturnal', description: 'Deeper shadows, soft rim glows, atmospheric stillness.' },
  { id: 'minimal', name: 'Minimal', description: 'Clean negative space with restrained geometric accents.' },
];

export function resolveMoodScalar(
  profile: LyricLiveMoodProfile,
  rms: number,
  bass: number,
  high: number,
): MoodScalar {
  switch (profile) {
    case 'chill':
      return { energyBias: 0.72, speedMult: 0.68, particleMult: 0.75, glowMult: 0.8, label: 'Chill' };
    case 'energetic':
      return { energyBias: 1.25, speedMult: 1.32, particleMult: 1.25, glowMult: 1.18, label: 'Energetic' };
    case 'nocturnal':
      return { energyBias: 0.82, speedMult: 0.75, particleMult: 0.9, glowMult: 0.92, label: 'Nocturnal' };
    case 'minimal':
      return { energyBias: 0.55, speedMult: 0.62, particleMult: 0.45, glowMult: 0.6, label: 'Minimal' };
    case 'auto-energy':
    default: {
      // Purely measurable audio energy scaling (no fabricated emotion detection)
      const measured = Math.max(0, Math.min(1, rms * 0.5 + bass * 0.35 + high * 0.15));
      return {
        energyBias: 0.78 + measured * 0.62,
        speedMult: 0.75 + measured * 0.65,
        particleMult: 0.7 + measured * 0.6,
        glowMult: 0.76 + measured * 0.44,
        label: measured > 0.62 ? 'High Energy' : measured > 0.28 ? 'Moderate' : 'Calm',
      };
    }
  }
}
