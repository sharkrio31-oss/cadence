export type PlaybackStatus = 'playing' | 'paused' | 'stopped' | 'unknown';

export interface ColorPalette {
  dominant: string;
  accent: string;
  secondary: string;
  dark: string;
  light: string;
  isDark: boolean;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  positionMs: number;
  positionUpdatedAtMs: number;
  playbackRate: number;
  status: PlaybackStatus;
  sourceAppId: string;
  sourceAppName: string;
  artworkDataUrl: string | null;
  palette: ColorPalette;
  canSeek: boolean;
  canNext: boolean;
  canPrevious: boolean;
  canPlayPause: boolean;
}

export interface MediaSessionInfo {
  id: string;
  appName: string;
  title: string;
  artist: string;
  status: PlaybackStatus;
  isCurrent: boolean;
}

export interface PlaybackState {
  track: Track | null;
  sessions: MediaSessionInfo[];
  preferredSessionId: string | null;
  available: boolean;
  error: string | null;
}

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  index: number;
  timeMs: number;
  endTimeMs: number | null;
  text: string;
  words: LyricWord[];
  hasWordTiming: boolean;
}

export type LyricsSource = 'lrclibCache' | 'lrclibApi' | 'userImport' | 'none';
export type LyricsStatus =
  | 'syncedWord'
  | 'syncedLine'
  | 'plain'
  | 'instrumental'
  | 'notFound'
  | 'error'
  | 'loading'
  | 'idle';

export interface LyricsResult {
  trackKey: string;
  lrclibId: number | null;
  status: LyricsStatus;
  source: LyricsSource;
  hasWordSync: boolean;
  lines: LyricLine[];
  plainLyrics: string | null;
  offsetMs: number;
  rawLrc: string | null;
  errorMessage: string | null;
  fetchedAtMs: number;
}

export interface LyricsSearchCandidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  instrumental: boolean;
  hasSynced: boolean;
  hasWordSync: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export interface AudioFrame {
  rms: number;
  bass: number;
  mid: number;
  high: number;
  beat: boolean;
  beatStrength: number;
  spectrum: number[];
  isSynthetic: boolean;
  active: boolean;
  error: string | null;
  processUs?: number;
  endpointName?: string | null;
  captureLatencyMs?: number;
}

export interface ProcessDiagnostics {
  mainWorkingSetMb: number;
  mainCpuTimeMs: number;
  activeWindows: number;
  windowLabels: string[];
  audioProcessUs: number;
  audioActive: boolean;
  audioEndpoint?: string | null;
  audioCaptureLatencyMs?: number;
  osUptimeHintMs: number;
}

export interface GpuInfo {
  name: string;
  driverVersion: string;
}

export interface AudioEndpointSummary {
  name: string;
  isDefaultConsole: boolean;
  isDefaultMultimedia: boolean;
}

export interface EnvironmentInfo {
  osName: string;
  osVersion: string;
  buildNumber: number;
  ubr: number;
  edition: string;
  architecture: string;
  isWindows11: boolean;
  appVersion: string;
  tauriVersion: string;
  webview2Version: string;
  gpus: GpuInfo[];
  displays: MonitorInfo[];
  audioEndpoints: AudioEndpointSummary[];
  workerwTopology: string;
  wallpaperHostMode: string;
  mediaSessionCount: number;
  mediaApps: string[];
  hasPlayingSession: boolean;
}

export interface ThemeManifest {
  schemaVersion: number;
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  previewImage?: string | null;
  wallpaperAsset?: string | null;
  category: string;
  tags: string[];
  license: string;
  licenseUrl?: string | null;
  sourceUrl?: string | null;
  checksums: Record<string, string>;
  minCadenceVersion: string;
  compatibleFeatures: string[];
  recommendedFps?: number | null;
  config: Record<string, any>;
}

export interface InstalledTheme {
  manifest: ThemeManifest;
  installDir: string;
  previewPath: string | null;
  wallpaperPath: string | null;
  installedAtMs: number;
  sizeBytes: number;
  source: string;
}

export interface ThemeCatalogEntry {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  category: string;
  tags: string[];
  license: string;
  licenseUrl?: string | null;
  previewUrl?: string | null;
  downloadUrl: string;
  sizeBytes: number;
  sha256?: string | null;
  featured: boolean;
  trending: boolean;
}

export interface VisualizerManifest {
  schemaVersion: number;
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  baseMode: LyricLiveModeId;
  previewImage?: string | null;
  category: string;
  tags: string[];
  license: string;
  licenseUrl?: string | null;
  sourceUrl?: string | null;
  checksums: Record<string, string>;
  minCadenceVersion: string;
  recommendedFps?: number | null;
  config: Partial<LyricLiveSettings>;
}

export interface InstalledVisualizer {
  manifest: VisualizerManifest;
  installDir: string;
  previewPath: string | null;
  installedAtMs: number;
  sizeBytes: number;
  source: string;
}

export interface VisualizerCatalogEntry {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  baseMode: LyricLiveModeId;
  category: string;
  tags: string[];
  license: string;
  previewUrl?: string | null;
  downloadUrl: string;
  sizeBytes: number;
  sha256?: string | null;
  minCadenceVersion: string;
  config: Partial<LyricLiveSettings>;
  featured: boolean;
}

export type IslandMaterial = 'glass' | 'frosted' | 'solid' | 'album-tint';

export interface AudioSessionInfo {
  id: string;
  pid: number;
  name: string;
  exeName: string;
  volume: number;
  muted: boolean;
  state: string;
  iconDataUrl: string | null;
  isSystem: boolean;
}

export interface MonitorInfo {
  id: string;
  deviceName: string;
  friendlyName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  workX: number;
  workY: number;
  workWidth: number;
  workHeight: number;
  scaleFactor: number;
  isPrimary: boolean;
  refreshRateHz?: number;
  brightnessSupported: boolean;
  brightnessMethod: string;
  brightness: number | null;
}

export interface BluetoothDeviceInfo {
  id: string;
  name: string;
  connected: boolean;
  deviceType: string;
  batteryPercent: number | null;
  batteryAvailable: boolean;
  batteryNote: string | null;
}

export interface WeatherHour {
  timeIso: string;
  temperatureC: number;
  symbolCode: string;
  windMps: number | null;
  humidity: number | null;
}

export interface WeatherForecast {
  locationName: string;
  latitude: number;
  longitude: number;
  currentTempC: number;
  currentSymbol: string;
  windMps: number | null;
  humidity: number | null;
  hours: WeatherHour[];
  updatedAtMs: number;
  fromCache: boolean;
}

export interface CitySearchResult {
  name: string;
  country: string;
  admin1: string | null;
  latitude: number;
  longitude: number;
}

export interface DiaryEntry {
  id: number;
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  sourceApp: string;
  startedAtMs: number;
  listenedMs: number;
  durationMs: number;
}

export interface DiaryTopItem {
  label: string;
  sublabel: string;
  playCount: number;
  totalMs: number;
}

export interface DiaryDailyPoint {
  date: string;
  totalMs: number;
  plays: number;
}

export interface DiaryStats {
  totalPlays: number;
  totalMs: number;
  uniqueTracks: number;
  uniqueArtists: number;
  topArtists: DiaryTopItem[];
  topTracks: DiaryTopItem[];
  last7Days: DiaryDailyPoint[];
}

export interface CustomWallpaperItem {
  id: string;
  name: string;
  category: string;
  kind: 'image' | 'video';
  filePath: string;
  createdAtMs: number;
}

export interface KeyboardTickEvent {
  count: number;
  wpm: number;
  timestampMs: number;
}

export interface AppCapabilities {
  osVersion: string;
  buildNumber: number;
  isWindows11: boolean;
  mediaSessionsSupported: boolean;
  wasapiLoopbackSupported: boolean;
  workerwWallpaperSupported: boolean;
  lockScreenNote: string;
  taskbarNote: string;
  taskbarExperimentalAvailable: boolean;
  bluetoothNote: string;
}

export interface TaskbarAppearanceStatus {
  supported: boolean;
  experimental: boolean;
  mode: string;
  note: string;
}

export type LyricStyleId =
  | 'lines'
  | 'big-words'
  | 'lens'
  | 'stars'
  | 'terminal'
  | 'chrome'
  | 'fly-through'
  | 'tunnel'
  | 'spiral'
  | 'globe'
  | 'zoom'
  | 'waveform'
  | 'collage'
  | 'wave';

export type LyricBackgroundMode =
  | 'transparent'
  | 'black'
  | 'white'
  | 'artwork'
  | 'aura';

export type DesktopPlayerMode = 'turntable' | 'sleeve' | 'aura' | 'none';

export type ClockStyleId =
  | 'minimal'
  | 'editorial'
  | 'flip'
  | 'orbital'
  | 'brutalist'
  | 'glass'
  | 'vertical';

export type BeatGlowStyle = 'perimeter' | 'corners' | 'aurora' | 'pulse';

export type KeyboardSoundProfile = 'off' | 'office' | 'retro';

export type WallpaperSceneId =
  | 'neon-ocean'
  | 'glass-sculpture'
  | 'vortex'
  | 'koi-pond'
  | 'marble'
  | 'forest-light'
  | 'cosmic-particles'
  | 'rain-glass'
  | 'vinyl-universe'
  | 'ink-bloom';

export interface WallpaperSceneConfig {
  reactionIntensity: number;
  animationSpeed: number;
  musicSensitivity: number;
  palette: 'auto' | 'midnight' | 'ocean' | 'sunset' | 'emerald' | 'rose' | 'monochrome';
  brightness: number;
  opacity: number;
}

export type LyricLiveModeId =
  | 'constellation'
  | 'flow'
  | 'kinetic'
  | 'particle'
  | 'spiral'
  | 'ink'
  | 'horizon'
  | 'orbit';

export type LyricLiveMoodProfile =
  | 'auto-energy'
  | 'chill'
  | 'energetic'
  | 'nocturnal'
  | 'minimal';

export interface LyricLiveSettings {
  enabled: boolean;
  mode: LyricLiveModeId;
  backgroundScene: 'integrated' | WallpaperSceneId;
  moodProfile: LyricLiveMoodProfile;
  animationIntensity: number;
  audioSensitivity: number;
  environmentalIntensity: number;
  particleDensity: number;
  wordTransitionSpeed: number;
  fontFamily: string;
  fontWeight: number;
  fontSize: number;
  positionY: number; // 20..80 percent
  scale: number; // 0.6..1.4
  useAlbumColors: boolean;
  customPrimaryColor: string;
  customAccentColor: string;
  customSecondaryColor: string;
  fpsLimit: 30 | 60 | 120;
  adaptiveQuality: boolean;
  showTrackInfo: boolean;
  showArtworkCore: boolean;
  activeVisualizerId?: string | null;
  visualizerCatalogUrl?: string;
}

export interface AppSettings {
  general: {
    startWithWindows: boolean;
    reducedMotion: boolean;
    minimizeToTray: boolean;
    language: string;
    showDiagHud?: boolean;
  };
  music: {
    preferredSessionId: string | null;
    autoFetchLyrics: boolean;
    recordDiary: boolean;
  };
  lyrics: {
    overlayEnabled: boolean;
    showOnWallpaper: boolean;
    style: LyricStyleId;
    backgroundMode: LyricBackgroundMode;
    fontFamily: string;
    fontWeight: number;
    fontSize: number;
    wordSpacing: number;
    lineSpacing: number;
    animationSpeed: number;
    animationIntensity: number;
    alignment: 'left' | 'center' | 'right';
    positionX: number; // percent 0..100
    positionY: number; // percent 0..100
    opacity: number;
    useAlbumColors: boolean;
    customTextColor: string;
    customAccentColor: string;
    customBgColor: string;
    approximateWordMotion: boolean;
  };
  island: {
    enabled: boolean;
    collapsedWidth: number;
    collapsedHeight: number;
    expandedWidth: number;
    expandedHeight: number;
    topOffset: number;
    align: 'left' | 'center' | 'right';
    alwaysOnTop: boolean;
    hideWhenIdle: boolean;
    animationSpeed: number;
    showPlaybackWave: boolean;
    material: IslandMaterial;
    accentColor: string;
    surfaceColor: string;
    monitorId: string | null;
  };
  desktop: {
    overlayEnabled: boolean;
    clickThrough: boolean;
    alwaysOnTop: boolean;
    monitorId: string | null;
    playerMode: DesktopPlayerMode;
    playerX: number;
    playerY: number;
    playerScale: number;
    playerOpacity: number;
    taskbarMode: 'default' | 'clear' | 'blur' | 'tint';
  };
  clock: {
    enabled: boolean;
    style: ClockStyleId;
    use24Hour: boolean;
    showDate: boolean;
    showSeconds: boolean;
    fontFamily: string;
    color: string;
    glassEffect: boolean;
    x: number;
    y: number;
    scale: number;
    opacity: number;
  };
  wallpaper: {
    enabled: boolean;
    activeId: string; // scene id or custom-<id>
    monitorId: string | null;
    fpsLimit: 15 | 24 | 30 | 60 | 120;
    adaptiveQuality: boolean;
    pauseOnFullscreen: boolean;
    perScene: Record<string, WallpaperSceneConfig>;
  };
  theme: {
    activePresetId: string;
    uiAccent: string;
    uiAccent2: string;
    uiSurface: string;
    uiBgBase: string;
    catalogUrl: string;
    favorites: string[];
  };
  audio: {
    enabled: boolean;
    syntheticMode: boolean;
    sensitivity: number;
    attack: number;
    release: number;
    targetFps: number;
  };
  beatGlow: {
    enabled: boolean;
    style: BeatGlowStyle;
    intensity: number;
    sensitivity: number;
    thickness: number;
    cornerRadius: number;
    useAlbumColors: boolean;
    primaryColor: string;
    secondaryColor: string;
    monitorIds: string[];
  };
  ambient: {
    clockStyle: ClockStyleId;
    showLyrics: boolean;
    showAlbumGlow: boolean;
    use24Hour: boolean;
  };
  weather: {
    enabled: boolean;
    locationName: string;
    latitude: number;
    longitude: number;
    unit: 'C' | 'F';
    allowApproxLocation: boolean;
  };
  keyboard: {
    enabled: boolean;
    soundProfile: KeyboardSoundProfile;
    soundVolume: number;
    showMichael: boolean;
    michaelX: number;
    michaelY: number;
  };
  lyricLive: LyricLiveSettings;
}

export const DEFAULT_SCENE_CONFIG: WallpaperSceneConfig = {
  reactionIntensity: 0.78,
  animationSpeed: 1.0,
  musicSensitivity: 1.0,
  palette: 'auto',
  brightness: 0.88,
  opacity: 1.0,
};

export const DEFAULT_SETTINGS: AppSettings = {
  general: {
    startWithWindows: false,
    reducedMotion: false,
    minimizeToTray: true,
    language: 'en',
    showDiagHud: false,
  },
  music: {
    preferredSessionId: null,
    autoFetchLyrics: true,
    recordDiary: true,
  },
  lyrics: {
    overlayEnabled: false,
    showOnWallpaper: true,
    style: 'lines',
    backgroundMode: 'transparent',
    fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
    fontWeight: 600,
    fontSize: 28,
    wordSpacing: 0.08,
    lineSpacing: 1.45,
    animationSpeed: 1.0,
    animationIntensity: 0.75,
    alignment: 'center',
    positionX: 50,
    positionY: 72,
    opacity: 0.96,
    useAlbumColors: true,
    customTextColor: '#f8fafc',
    customAccentColor: '#7c9dff',
    customBgColor: '#090b12',
    approximateWordMotion: false,
  },
  island: {
    enabled: true,
    collapsedWidth: 230,
    collapsedHeight: 40,
    expandedWidth: 420,
    expandedHeight: 280,
    topOffset: 10,
    align: 'center',
    alwaysOnTop: true,
    hideWhenIdle: false,
    animationSpeed: 1.0,
    showPlaybackWave: true,
    material: 'glass',
    accentColor: '#7c9dff',
    surfaceColor: '#090b12',
    monitorId: null,
  },
  desktop: {
    overlayEnabled: false,
    clickThrough: true,
    alwaysOnTop: false,
    monitorId: null,
    playerMode: 'turntable',
    playerX: 6,
    playerY: 56,
    playerScale: 1.0,
    playerOpacity: 0.96,
    taskbarMode: 'default',
  },
  clock: {
    enabled: true,
    style: 'minimal',
    use24Hour: false,
    showDate: true,
    showSeconds: false,
    fontFamily: 'Inter, Segoe UI Variable, system-ui, sans-serif',
    color: '#f8fafc',
    glassEffect: true,
    x: 6,
    y: 8,
    scale: 1.0,
    opacity: 0.94,
  },
  wallpaper: {
    enabled: false,
    activeId: 'neon-ocean',
    monitorId: null,
    fpsLimit: 60,
    adaptiveQuality: true,
    pauseOnFullscreen: true,
    perScene: {},
  },
  theme: {
    activePresetId: 'midnight-glass',
    uiAccent: '#7c9dff',
    uiAccent2: '#a78bfa',
    uiSurface: '#0d111b',
    uiBgBase: '#07090f',
    catalogUrl: '',
    favorites: ['midnight-glass', 'neon-tokyo'],
  },
  audio: {
    enabled: true,
    syntheticMode: false,
    sensitivity: 1.0,
    attack: 0.65,
    release: 0.18,
    targetFps: 30,
  },
  beatGlow: {
    enabled: false,
    style: 'perimeter',
    intensity: 0.68,
    sensitivity: 1.0,
    thickness: 44,
    cornerRadius: 18,
    useAlbumColors: true,
    primaryColor: '#6366f1',
    secondaryColor: '#06b6d4',
    monitorIds: [],
  },
  ambient: {
    clockStyle: 'editorial',
    showLyrics: true,
    showAlbumGlow: true,
    use24Hour: false,
  },
  weather: {
    enabled: false,
    locationName: 'London',
    latitude: 51.51,
    longitude: -0.13,
    unit: 'C',
    allowApproxLocation: false,
  },
  keyboard: {
    enabled: false,
    soundProfile: 'off',
    soundVolume: 0.45,
    showMichael: false,
    michaelX: 84,
    michaelY: 82,
  },
  lyricLive: {
    enabled: false,
    mode: 'constellation',
    backgroundScene: 'integrated',
    moodProfile: 'auto-energy',
    animationIntensity: 0.85,
    audioSensitivity: 1.0,
    environmentalIntensity: 0.85,
    particleDensity: 1.0,
    wordTransitionSpeed: 1.0,
    fontFamily: 'Inter, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif',
    fontWeight: 700,
    fontSize: 44,
    positionY: 50,
    scale: 1.0,
    useAlbumColors: true,
    customPrimaryColor: '#6366f1',
    customAccentColor: '#a78bfa',
    customSecondaryColor: '#22d3ee',
    fpsLimit: 60,
    adaptiveQuality: true,
    showTrackInfo: true,
    showArtworkCore: true,
    activeVisualizerId: null,
    visualizerCatalogUrl: '',
  },
};
