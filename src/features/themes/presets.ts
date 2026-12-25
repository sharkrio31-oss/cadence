import type {
  AppSettings,
  BeatGlowStyle,
  ClockStyleId,
  DesktopPlayerMode,
  IslandMaterial,
  LyricBackgroundMode,
  LyricStyleId,
  WallpaperSceneConfig,
  WallpaperSceneId,
} from '@/types';

export interface ThemePreset {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  category: 'Dark' | 'Neon' | 'Atmospheric' | 'Minimal' | 'Retro' | 'Cosmic';
  tags: string[];
  license: string;
  featured?: boolean;
  trending?: boolean;
  recommendedFps: 30 | 60;
  previewGradient: string;
  ui: {
    accent: string;
    accent2: string;
    surface: string;
    bgBase: string;
  };
  wallpaper: {
    sceneId: WallpaperSceneId;
    config: WallpaperSceneConfig;
  };
  island: {
    material: IslandMaterial;
    accentColor: string;
    surfaceColor: string;
  };
  lyrics: {
    style: LyricStyleId;
    backgroundMode: LyricBackgroundMode;
    fontFamily: string;
    customTextColor: string;
    customAccentColor: string;
    useAlbumColors: boolean;
    animationSpeed: number;
    animationIntensity: number;
  };
  desktop: {
    playerMode: DesktopPlayerMode;
  };
  clock: {
    style: ClockStyleId;
    color: string;
    glassEffect: boolean;
  };
  beatGlow: {
    style: BeatGlowStyle;
    primaryColor: string;
    secondaryColor: string;
    intensity: number;
    useAlbumColors: boolean;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'midnight-glass',
    name: 'Midnight Glass',
    author: 'Cadence Studio',
    description: 'Obsidian glass surfaces with synthetic ocean horizons and crisp editorial lyrics.',
    version: '1.1.0',
    category: 'Dark',
    tags: ['glass', 'clean', 'balanced'],
    license: 'MIT',
    featured: true,
    trending: true,
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #060914 0%, #3b4fd6 52%, #22d3ee 100%)',
    ui: { accent: '#7c9dff', accent2: '#a78bfa', surface: '#0d111b', bgBase: '#07090f' },
    wallpaper: {
      sceneId: 'neon-ocean',
      config: { reactionIntensity: 0.78, animationSpeed: 1.0, musicSensitivity: 1.0, palette: 'midnight', brightness: 0.86, opacity: 1.0 },
    },
    island: { material: 'glass', accentColor: '#7c9dff', surfaceColor: '#090c14' },
    lyrics: {
      style: 'lines',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#f4f6fb',
      customAccentColor: '#7c9dff',
      useAlbumColors: true,
      animationSpeed: 1.0,
      animationIntensity: 0.75,
    },
    desktop: { playerMode: 'turntable' },
    clock: { style: 'minimal', color: '#f4f6fb', glassEffect: true },
    beatGlow: { style: 'perimeter', primaryColor: '#6366f1', secondaryColor: '#22d3ee', intensity: 0.62, useAlbumColors: true },
  },
  {
    id: 'neon-tokyo',
    name: 'Neon Tokyo',
    author: 'Cadence Studio',
    description: 'Electric magenta and cyan vortex energy paired with metallic chrome typography.',
    version: '1.1.0',
    category: 'Neon',
    tags: ['cyber', 'vibrant', 'night'],
    license: 'MIT',
    featured: true,
    trending: true,
    recommendedFps: 60,
    previewGradient: 'linear-gradient(135deg, #130517 0%, #f43f5e 48%, #22d3ee 100%)',
    ui: { accent: '#f43f5e', accent2: '#22d3ee', surface: '#140b18', bgBase: '#0a050d' },
    wallpaper: {
      sceneId: 'vortex',
      config: { reactionIntensity: 1.05, animationSpeed: 1.2, musicSensitivity: 1.15, palette: 'sunset', brightness: 0.88, opacity: 1.0 },
    },
    island: { material: 'frosted', accentColor: '#fb7185', surfaceColor: '#140819' },
    lyrics: {
      style: 'chrome',
      backgroundMode: 'transparent',
      fontFamily: 'Impact, Arial Black, sans-serif',
      customTextColor: '#fff1f2',
      customAccentColor: '#fb7185',
      useAlbumColors: false,
      animationSpeed: 1.25,
      animationIntensity: 0.95,
    },
    desktop: { playerMode: 'sleeve' },
    clock: { style: 'brutalist', color: '#fda4af', glassEffect: false },
    beatGlow: { style: 'corners', primaryColor: '#f43f5e', secondaryColor: '#22d3ee', intensity: 0.78, useAlbumColors: false },
  },
  {
    id: 'aurora-drift',
    name: 'Aurora Drift',
    author: 'Cadence Studio',
    description: 'Misty emerald forest light rays with flowing wave lyrics and orbital timepiece.',
    version: '1.1.0',
    category: 'Atmospheric',
    tags: ['calm', 'nature', 'green'],
    license: 'MIT',
    featured: true,
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #04130f 0%, #10b981 50%, #38bdf8 100%)',
    ui: { accent: '#34d399', accent2: '#22d3ee', surface: '#081412', bgBase: '#040b09' },
    wallpaper: {
      sceneId: 'forest-light',
      config: { reactionIntensity: 0.65, animationSpeed: 0.85, musicSensitivity: 0.9, palette: 'emerald', brightness: 0.9, opacity: 1.0 },
    },
    island: { material: 'glass', accentColor: '#34d399', surfaceColor: '#071612' },
    lyrics: {
      style: 'wave',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#ecfdf5',
      customAccentColor: '#34d399',
      useAlbumColors: false,
      animationSpeed: 0.9,
      animationIntensity: 0.65,
    },
    desktop: { playerMode: 'aura' },
    clock: { style: 'orbital', color: '#a7f3d0', glassEffect: true },
    beatGlow: { style: 'aurora', primaryColor: '#10b981', secondaryColor: '#22d3ee', intensity: 0.56, useAlbumColors: false },
  },
  {
    id: 'cyberpunk-rain',
    name: 'Cyberpunk Rain',
    author: 'Cadence Studio',
    description: 'Frosted night window bokeh, rain streaks, monospace terminal lyrics, and split flip clock.',
    version: '1.1.0',
    category: 'Neon',
    tags: ['rain', 'terminal', 'lo-fi'],
    license: 'MIT',
    trending: true,
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #080d16 0%, #0ea5e9 52%, #fbbf24 100%)',
    ui: { accent: '#38bdf8', accent2: '#fbbf24', surface: '#0b121c', bgBase: '#05080e' },
    wallpaper: {
      sceneId: 'rain-glass',
      config: { reactionIntensity: 0.72, animationSpeed: 1.0, musicSensitivity: 0.95, palette: 'ocean', brightness: 0.86, opacity: 1.0 },
    },
    island: { material: 'solid', accentColor: '#38bdf8', surfaceColor: '#070d16' },
    lyrics: {
      style: 'terminal',
      backgroundMode: 'transparent',
      fontFamily: 'Cascadia Code, Consolas, monospace',
      customTextColor: '#86efac',
      customAccentColor: '#38bdf8',
      useAlbumColors: false,
      animationSpeed: 1.0,
      animationIntensity: 0.7,
    },
    desktop: { playerMode: 'turntable' },
    clock: { style: 'flip', color: '#e0f2fe', glassEffect: false },
    beatGlow: { style: 'pulse', primaryColor: '#0ea5e9', secondaryColor: '#fbbf24', intensity: 0.58, useAlbumColors: false },
  },
  {
    id: 'deep-ocean',
    name: 'Deep Ocean',
    author: 'Cadence Studio',
    description: 'Serene articulated koi drifting under sapphire ripples with optical lens lyrics.',
    version: '1.1.0',
    category: 'Atmospheric',
    tags: ['zen', 'water', 'calm'],
    license: 'MIT',
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #03111c 0%, #0284c7 52%, #2dd4bf 100%)',
    ui: { accent: '#2dd4bf', accent2: '#38bdf8', surface: '#071521', bgBase: '#030b12' },
    wallpaper: {
      sceneId: 'koi-pond',
      config: { reactionIntensity: 0.62, animationSpeed: 0.9, musicSensitivity: 0.85, palette: 'ocean', brightness: 0.92, opacity: 1.0 },
    },
    island: { material: 'frosted', accentColor: '#2dd4bf', surfaceColor: '#051521' },
    lyrics: {
      style: 'lens',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#e0f2fe',
      customAccentColor: '#2dd4bf',
      useAlbumColors: false,
      animationSpeed: 0.9,
      animationIntensity: 0.55,
    },
    desktop: { playerMode: 'aura' },
    clock: { style: 'glass', color: '#e0f2fe', glassEffect: true },
    beatGlow: { style: 'aurora', primaryColor: '#0ea5e9', secondaryColor: '#2dd4bf', intensity: 0.5, useAlbumColors: false },
  },
  {
    id: 'velvet-purple',
    name: 'Velvet Purple',
    author: 'Cadence Studio',
    description: 'Silky liquid marble currents paired with bold editorial serif elegance.',
    version: '1.1.0',
    category: 'Dark',
    tags: ['luxury', 'marble', 'purple'],
    license: 'MIT',
    featured: true,
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #120718 0%, #9333ea 52%, #f472b6 100%)',
    ui: { accent: '#c084fc', accent2: '#f472b6', surface: '#150d1c', bgBase: '#0a050e' },
    wallpaper: {
      sceneId: 'marble',
      config: { reactionIntensity: 0.72, animationSpeed: 0.85, musicSensitivity: 0.95, palette: 'rose', brightness: 0.88, opacity: 1.0 },
    },
    island: { material: 'album-tint', accentColor: '#c084fc', surfaceColor: '#16091e' },
    lyrics: {
      style: 'big-words',
      backgroundMode: 'transparent',
      fontFamily: 'Georgia, Cambria, serif',
      customTextColor: '#faf5ff',
      customAccentColor: '#e879f9',
      useAlbumColors: true,
      animationSpeed: 1.0,
      animationIntensity: 0.8,
    },
    desktop: { playerMode: 'sleeve' },
    clock: { style: 'editorial', color: '#f3e8ff', glassEffect: true },
    beatGlow: { style: 'aurora', primaryColor: '#9333ea', secondaryColor: '#ec4899', intensity: 0.62, useAlbumColors: true },
  },
  {
    id: 'minimal-monochrome',
    name: 'Minimal Monochrome',
    author: 'Cadence Studio',
    description: 'Distraction-free graphite surfaces, diffusing ink blooms, and crisp silver lines.',
    version: '1.1.0',
    category: 'Minimal',
    tags: ['clean', 'focus', 'monochrome'],
    license: 'MIT',
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #07080a 0%, #475569 55%, #e2e8f0 100%)',
    ui: { accent: '#e2e8f0', accent2: '#94a3b8', surface: '#101216', bgBase: '#07080a' },
    wallpaper: {
      sceneId: 'ink-bloom',
      config: { reactionIntensity: 0.55, animationSpeed: 0.75, musicSensitivity: 0.8, palette: 'monochrome', brightness: 0.82, opacity: 1.0 },
    },
    island: { material: 'solid', accentColor: '#e2e8f0', surfaceColor: '#0e1014' },
    lyrics: {
      style: 'lines',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#f8fafc',
      customAccentColor: '#cbd5e1',
      useAlbumColors: false,
      animationSpeed: 0.85,
      animationIntensity: 0.45,
    },
    desktop: { playerMode: 'sleeve' },
    clock: { style: 'minimal', color: '#f1f5f9', glassEffect: false },
    beatGlow: { style: 'perimeter', primaryColor: '#94a3b8', secondaryColor: '#e2e8f0', intensity: 0.35, useAlbumColors: false },
  },
  {
    id: 'liquid-chrome',
    name: 'Liquid Chrome',
    author: 'Cadence Studio',
    description: 'Refractive glass sculptures with metallic chrome type and vertical stacked clock.',
    version: '1.1.0',
    category: 'Minimal',
    tags: ['metallic', 'futuristic', 'glass'],
    license: 'MIT',
    trending: true,
    recommendedFps: 60,
    previewGradient: 'linear-gradient(135deg, #0b1018 0%, #64748b 45%, #bae6fd 100%)',
    ui: { accent: '#bae6fd', accent2: '#cbd5e1', surface: '#0e141c', bgBase: '#070a0f' },
    wallpaper: {
      sceneId: 'glass-sculpture',
      config: { reactionIntensity: 0.85, animationSpeed: 1.05, musicSensitivity: 1.05, palette: 'monochrome', brightness: 0.92, opacity: 1.0 },
    },
    island: { material: 'frosted', accentColor: '#bae6fd', surfaceColor: '#0d141e' },
    lyrics: {
      style: 'chrome',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#f8fafc',
      customAccentColor: '#bae6fd',
      useAlbumColors: false,
      animationSpeed: 1.1,
      animationIntensity: 0.85,
    },
    desktop: { playerMode: 'aura' },
    clock: { style: 'vertical', color: '#e2e8f0', glassEffect: true },
    beatGlow: { style: 'corners', primaryColor: '#94a3b8', secondaryColor: '#bae6fd', intensity: 0.55, useAlbumColors: false },
  },
  {
    id: 'cosmic-dust',
    name: 'Cosmic Dust',
    author: 'Cadence Studio',
    description: '3D perspective starfield and orbital nebula rings paired with glowing star lyrics.',
    version: '1.1.0',
    category: 'Cosmic',
    tags: ['space', 'stars', 'ambient'],
    license: 'MIT',
    recommendedFps: 60,
    previewGradient: 'linear-gradient(135deg, #040510 0%, #4338ca 55%, #38bdf8 100%)',
    ui: { accent: '#818cf8', accent2: '#38bdf8', surface: '#0a0d1c', bgBase: '#04060e' },
    wallpaper: {
      sceneId: 'cosmic-particles',
      config: { reactionIntensity: 0.9, animationSpeed: 1.1, musicSensitivity: 1.1, palette: 'midnight', brightness: 0.9, opacity: 1.0 },
    },
    island: { material: 'glass', accentColor: '#818cf8', surfaceColor: '#070a18' },
    lyrics: {
      style: 'stars',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#eef2ff',
      customAccentColor: '#818cf8',
      useAlbumColors: false,
      animationSpeed: 1.0,
      animationIntensity: 0.8,
    },
    desktop: { playerMode: 'turntable' },
    clock: { style: 'orbital', color: '#e0e7ff', glassEffect: true },
    beatGlow: { style: 'aurora', primaryColor: '#4f46e5', secondaryColor: '#38bdf8', intensity: 0.64, useAlbumColors: false },
  },
  {
    id: 'sakura-night',
    name: 'Sakura Night',
    author: 'Cadence Studio',
    description: 'Blossom rose ink clouds under twilight skies with spiral floating verse layout.',
    version: '1.1.0',
    category: 'Atmospheric',
    tags: ['sakura', 'soft', 'pink'],
    license: 'MIT',
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #140811 0%, #ec4899 52%, #fbcfe8 100%)',
    ui: { accent: '#f472b6', accent2: '#fbbf24', surface: '#180d15', bgBase: '#0d060b' },
    wallpaper: {
      sceneId: 'ink-bloom',
      config: { reactionIntensity: 0.72, animationSpeed: 0.85, musicSensitivity: 0.95, palette: 'rose', brightness: 0.9, opacity: 1.0 },
    },
    island: { material: 'frosted', accentColor: '#f472b6', surfaceColor: '#190a15' },
    lyrics: {
      style: 'spiral',
      backgroundMode: 'transparent',
      fontFamily: 'Georgia, Cambria, serif',
      customTextColor: '#fdf2f8',
      customAccentColor: '#f9a8d4',
      useAlbumColors: false,
      animationSpeed: 0.9,
      animationIntensity: 0.7,
    },
    desktop: { playerMode: 'aura' },
    clock: { style: 'editorial', color: '#fce7f3', glassEffect: true },
    beatGlow: { style: 'corners', primaryColor: '#ec4899', secondaryColor: '#fbcfe8', intensity: 0.52, useAlbumColors: false },
  },
  {
    id: 'frostbite',
    name: 'Frostbite',
    author: 'Cadence Studio',
    description: 'Glacial crystalline caustics with spherical globe lyrics and icy glass pill clock.',
    version: '1.1.0',
    category: 'Minimal',
    tags: ['ice', 'cool', 'crisp'],
    license: 'MIT',
    recommendedFps: 30,
    previewGradient: 'linear-gradient(135deg, #06131c 0%, #06b6d4 50%, #e0f2fe 100%)',
    ui: { accent: '#22d3ee', accent2: '#7dd3fc', surface: '#09151e', bgBase: '#040b10' },
    wallpaper: {
      sceneId: 'glass-sculpture',
      config: { reactionIntensity: 0.76, animationSpeed: 0.95, musicSensitivity: 1.0, palette: 'ocean', brightness: 0.95, opacity: 1.0 },
    },
    island: { material: 'frosted', accentColor: '#22d3ee', surfaceColor: '#061520' },
    lyrics: {
      style: 'globe',
      backgroundMode: 'transparent',
      fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
      customTextColor: '#ecfeff',
      customAccentColor: '#22d3ee',
      useAlbumColors: false,
      animationSpeed: 0.95,
      animationIntensity: 0.72,
    },
    desktop: { playerMode: 'sleeve' },
    clock: { style: 'glass', color: '#ecfeff', glassEffect: true },
    beatGlow: { style: 'perimeter', primaryColor: '#06b6d4', secondaryColor: '#bae6fd', intensity: 0.55, useAlbumColors: false },
  },
  {
    id: 'analog-vinyl',
    name: 'Analog Vinyl',
    author: 'Cadence Studio',
    description: 'Warm amber studio aesthetics with celestial vinyl grooves and live waveform bars.',
    version: '1.1.0',
    category: 'Retro',
    tags: ['vinyl', 'warm', 'studio'],
    license: 'MIT',
    featured: true,
    recommendedFps: 60,
    previewGradient: 'linear-gradient(135deg, #140d07 0%, #d97706 50%, #fb7185 100%)',
    ui: { accent: '#f59e0b', accent2: '#fb7185', surface: '#18110b', bgBase: '#0c0805' },
    wallpaper: {
      sceneId: 'vinyl-universe',
      config: { reactionIntensity: 0.92, animationSpeed: 1.0, musicSensitivity: 1.1, palette: 'sunset', brightness: 0.9, opacity: 1.0 },
    },
    island: { material: 'solid', accentColor: '#f59e0b', surfaceColor: '#160f09' },
    lyrics: {
      style: 'waveform',
      backgroundMode: 'transparent',
      fontFamily: 'Georgia, Cambria, serif',
      customTextColor: '#fffbeb',
      customAccentColor: '#fbbf24',
      useAlbumColors: true,
      animationSpeed: 1.0,
      animationIntensity: 0.85,
    },
    desktop: { playerMode: 'turntable' },
    clock: { style: 'flip', color: '#fef3c7', glassEffect: false },
    beatGlow: { style: 'pulse', primaryColor: '#f59e0b', secondaryColor: '#fb7185', intensity: 0.62, useAlbumColors: true },
  },
];

/**
 * Applies a theme preset while strictly preserving unrelated user preferences
 * (weather, listening diary, autostart, keyboard privacy, monitors, lyrics offset).
 */
export function applyThemePresetToSettings(
  prev: AppSettings,
  preset: ThemePreset,
): AppSettings {
  return {
    ...prev,
    theme: {
      ...prev.theme,
      activePresetId: preset.id,
      uiAccent: preset.ui.accent,
      uiAccent2: preset.ui.accent2,
      uiSurface: preset.ui.surface,
      uiBgBase: preset.ui.bgBase,
    },
    wallpaper: {
      ...prev.wallpaper,
      activeId: preset.wallpaper.sceneId,
      fpsLimit: preset.recommendedFps,
      perScene: {
        ...prev.wallpaper.perScene,
        [preset.wallpaper.sceneId]: { ...preset.wallpaper.config },
      },
    },
    island: {
      ...prev.island,
      material: preset.island.material,
      accentColor: preset.island.accentColor,
      surfaceColor: preset.island.surfaceColor,
    },
    lyrics: {
      ...prev.lyrics,
      style: preset.lyrics.style,
      backgroundMode: preset.lyrics.backgroundMode,
      fontFamily: preset.lyrics.fontFamily,
      customTextColor: preset.lyrics.customTextColor,
      customAccentColor: preset.lyrics.customAccentColor,
      useAlbumColors: preset.lyrics.useAlbumColors,
      animationSpeed: preset.lyrics.animationSpeed,
      animationIntensity: preset.lyrics.animationIntensity,
    },
    desktop: {
      ...prev.desktop,
      playerMode: preset.desktop.playerMode,
    },
    clock: {
      ...prev.clock,
      style: preset.clock.style,
      color: preset.clock.color,
      glassEffect: preset.clock.glassEffect,
    },
    beatGlow: {
      ...prev.beatGlow,
      style: preset.beatGlow.style,
      primaryColor: preset.beatGlow.primaryColor,
      secondaryColor: preset.beatGlow.secondaryColor,
      intensity: preset.beatGlow.intensity,
      useAlbumColors: preset.beatGlow.useAlbumColors,
    },
  };
}
