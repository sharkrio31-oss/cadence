import type { WallpaperSceneId } from '@/types';

export interface WallpaperPalette {
  id: string;
  label: string;
  bg: string;
  a: string;
  b: string;
  c: string;
  glow: string;
}

export const WALLPAPER_PALETTES: Record<string, WallpaperPalette> = {
  midnight: { id: 'midnight', label: 'Midnight', bg: '#060812', a: '#6366f1', b: '#a855f7', c: '#22d3ee', glow: '#818cf8' },
  ocean: { id: 'ocean', label: 'Ocean', bg: '#040c14', a: '#0ea5e9', b: '#2dd4bf', c: '#38bdf8', glow: '#06b6d4' },
  sunset: { id: 'sunset', label: 'Sunset', bg: '#100710', a: '#f43f5e', b: '#f59e0b', c: '#a855f7', glow: '#fb7185' },
  emerald: { id: 'emerald', label: 'Emerald', bg: '#050f0c', a: '#10b981', b: '#34d399', c: '#22d3ee', glow: '#6ee7b7' },
  rose: { id: 'rose', label: 'Rose Velvet', bg: '#11070d', a: '#ec4899', b: '#f472b6', c: '#c084fc', glow: '#f9a8d4' },
  monochrome: { id: 'monochrome', label: 'Silver', bg: '#08090c', a: '#e2e8f0', b: '#94a3b8', c: '#64748b', glow: '#cbd5e1' },
};

export interface WallpaperSceneMeta {
  id: WallpaperSceneId;
  name: string;
  category: 'Abstract' | 'Nature' | 'Cosmos' | 'Music' | 'Atmospheric';
  description: string;
  defaultPalette: keyof typeof WALLPAPER_PALETTES;
}

export const WALLPAPER_SCENES: WallpaperSceneMeta[] = [
  {
    id: 'neon-ocean',
    name: 'Neon Ocean',
    category: 'Abstract',
    description: 'Perspective synthetic wave horizon reactive to bass & treble energy.',
    defaultPalette: 'midnight',
  },
  {
    id: 'glass-sculpture',
    name: 'Glass Sculpture',
    category: 'Abstract',
    description: 'Translucent refractive caustic orbs drifting with harmonic glow.',
    defaultPalette: 'ocean',
  },
  {
    id: 'vortex',
    name: 'Vortex',
    category: 'Abstract',
    description: 'Logarithmic spiral energy ribbons pulling toward a pulsing core.',
    defaultPalette: 'sunset',
  },
  {
    id: 'koi-pond',
    name: 'Koi Pond',
    category: 'Nature',
    description: 'Articulated koi gliding beneath lily pads and beat-triggered ripples.',
    defaultPalette: 'ocean',
  },
  {
    id: 'marble',
    name: 'Marble',
    category: 'Abstract',
    description: 'Silk-smooth liquid marble currents with shimmering mineral veins.',
    defaultPalette: 'rose',
  },
  {
    id: 'forest-light',
    name: 'Forest Light',
    category: 'Nature',
    description: 'Misty canopy silhouettes illuminated by volumetric morning god rays.',
    defaultPalette: 'emerald',
  },
  {
    id: 'cosmic-particles',
    name: 'Cosmic Particles',
    category: 'Cosmos',
    description: 'Deep-space perspective starfield and orbital nebula clouds.',
    defaultPalette: 'midnight',
  },
  {
    id: 'rain-glass',
    name: 'Rain Glass',
    category: 'Atmospheric',
    description: 'Soft night bokeh refracted through sliding rain droplets on glass.',
    defaultPalette: 'ocean',
  },
  {
    id: 'vinyl-universe',
    name: 'Vinyl Universe',
    category: 'Music',
    description: 'Celestial vinyl record grooves spinning inside orbital frequency rings.',
    defaultPalette: 'sunset',
  },
  {
    id: 'ink-bloom',
    name: 'Ink Bloom',
    category: 'Atmospheric',
    description: 'Diffusing watercolor ink clouds blossoming in response to each beat.',
    defaultPalette: 'monochrome',
  },
];
