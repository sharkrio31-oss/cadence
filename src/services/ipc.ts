import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppCapabilities,
  AppSettings,
  AudioFrame,
  AudioSessionInfo,
  BluetoothDeviceInfo,
  CitySearchResult,
  CustomWallpaperItem,
  DiaryEntry,
  DiaryStats,
  EnvironmentInfo,
  InstalledTheme,
  InstalledVisualizer,
  KeyboardTickEvent,
  LyricsResult,
  LyricsSearchCandidate,
  MonitorInfo,
  PlaybackState,
  ProcessDiagnostics,
  TaskbarAppearanceStatus,
  ThemeCatalogEntry,
  ThemeManifest,
  VisualizerCatalogEntry,
  VisualizerManifest,
  WeatherForecast,
} from '@/types';

export const EVT = {
  PLAYBACK_STATE: 'cadence://playback-state',
  LYRICS_UPDATED: 'cadence://lyrics-updated',
  AUDIO_FRAME: 'cadence://audio-frame',
  SETTINGS_CHANGED: 'cadence://settings-changed',
  MONITORS_CHANGED: 'cadence://monitors-changed',
  KEYBOARD_TICK: 'cadence://keyboard-tick',
  DIARY_UPDATED: 'cadence://diary-updated',
} as const;

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>, fallback?: T): Promise<T> {
  if (!isTauri()) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Tauri runtime unavailable for command: ${cmd}`);
  }
  return invoke<T>(cmd, args);
}

export const ipc = {
  // Media
  getPlaybackState: () =>
    safeInvoke<PlaybackState>('get_playback_state', undefined, {
      track: null,
      sessions: [],
      preferredSessionId: null,
      available: false,
      error: 'Running outside Tauri desktop runtime',
    }),
  mediaPlay: () => safeInvoke<void>('media_play', undefined, undefined),
  mediaPause: () => safeInvoke<void>('media_pause', undefined, undefined),
  mediaToggle: () => safeInvoke<void>('media_toggle', undefined, undefined),
  mediaNext: () => safeInvoke<void>('media_next', undefined, undefined),
  mediaPrevious: () => safeInvoke<void>('media_previous', undefined, undefined),
  mediaSeek: (positionMs: number) => safeInvoke<void>('media_seek', { positionMs }, undefined),
  mediaSelectSession: (sessionId: string | null) =>
    safeInvoke<void>('media_select_session', { sessionId }, undefined),
  mediaRefresh: () => safeInvoke<void>('media_refresh', undefined, undefined),

  // Lyrics
  getLyrics: (title: string, artist: string, album: string, durationMs: number, forceRefresh = false) =>
    safeInvoke<LyricsResult>('get_lyrics', { title, artist, album, durationMs, forceRefresh }),
  searchLyrics: (query: string) =>
    safeInvoke<LyricsSearchCandidate[]>('search_lyrics', { query }, []),
  applyLyricsCandidate: (trackKey: string, candidate: LyricsSearchCandidate) =>
    safeInvoke<LyricsResult>('apply_lyrics_candidate', { trackKey, candidate }),
  importLyricsLrc: (trackKey: string, content: string) =>
    safeInvoke<LyricsResult>('import_lyrics_lrc', { trackKey, content }),
  setLyricsOffset: (trackKey: string, offsetMs: number) =>
    safeInvoke<void>('set_lyrics_offset', { trackKey, offsetMs }, undefined),
  clearLyricsCache: () => safeInvoke<void>('clear_lyrics_cache', undefined, undefined),

  // Audio
  getAudioFrame: () =>
    safeInvoke<AudioFrame>('get_audio_frame', undefined, {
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
      endpointName: null,
      captureLatencyMs: 0,
    }),
  configureAudio: (cfg: {
    enabled: boolean;
    syntheticMode: boolean;
    sensitivity: number;
    attack: number;
    release: number;
    targetFps: number;
  }) => safeInvoke<void>('configure_audio', cfg, undefined),

  // Per-app volume
  listAudioSessions: () => safeInvoke<AudioSessionInfo[]>('list_audio_sessions', undefined, []),
  setAudioSessionVolume: (sessionId: string, volume: number) =>
    safeInvoke<void>('set_audio_session_volume', { sessionId, volume }, undefined),
  setAudioSessionMute: (sessionId: string, muted: boolean) =>
    safeInvoke<void>('set_audio_session_mute', { sessionId, muted }, undefined),

  // Monitors & Brightness
  listMonitors: () => safeInvoke<MonitorInfo[]>('list_monitors', undefined, []),
  setMonitorBrightness: (monitorId: string, level: number) =>
    safeInvoke<number>('set_monitor_brightness', { monitorId, level }),

  // Bluetooth
  listBluetoothDevices: () =>
    safeInvoke<BluetoothDeviceInfo[]>('list_bluetooth_devices', undefined, []),

  // Weather
  getWeatherForecast: (
    latitude: number,
    longitude: number,
    locationName: string,
    forceRefresh = false,
  ) =>
    safeInvoke<WeatherForecast>('get_weather_forecast', {
      latitude,
      longitude,
      locationName,
      forceRefresh,
    }),
  searchWeatherCity: (query: string) =>
    safeInvoke<CitySearchResult[]>('search_weather_city', { query }, []),
  detectApproximateLocation: () => safeInvoke<CitySearchResult>('detect_approximate_location'),

  // Settings
  getSettings: () => safeInvoke<Partial<AppSettings> | null>('get_settings', undefined, null),
  saveSettings: (settings: AppSettings) =>
    safeInvoke<void>('save_settings', { settings }, undefined),
  getAutostartStatus: () => safeInvoke<boolean>('get_autostart_status', undefined, false),
  setAutostart: (enabled: boolean) => safeInvoke<void>('set_autostart', { enabled }, undefined),

  // Windows & Overlays
  setIslandWindow: (params: {
    visible: boolean;
    width: number;
    height: number;
    topOffset: number;
    positionAlign: string;
    alwaysOnTop: boolean;
    monitorId: string | null;
  }) => safeInvoke<void>('set_island_window', params, undefined),
  resizeIsland: (params: {
    width: number;
    height: number;
    topOffset: number;
    positionAlign: string;
    monitorId: string | null;
  }) => safeInvoke<void>('resize_island', params, undefined),
  setDesktopOverlay: (params: {
    visible: boolean;
    clickThrough: boolean;
    alwaysOnTop: boolean;
    monitorId: string | null;
  }) => safeInvoke<void>('set_desktop_overlay', params, undefined),
  setBeatGlowWindows: (enabled: boolean, monitorIds: string[]) =>
    safeInvoke<void>('set_beat_glow_windows', { enabled, monitorIds }, undefined),
  setLiveWallpaper: (enabled: boolean, monitorId: string | null) =>
    safeInvoke<string>('set_live_wallpaper', { enabled, monitorId }, 'stopped'),
  isFullscreenActive: () => safeInvoke<boolean>('is_fullscreen_active', undefined, false),
  setAmbientMode: (show: boolean, monitorId: string | null) =>
    safeInvoke<void>('set_ambient_mode', { show, monitorId }, undefined),
  showMainWindow: () => safeInvoke<void>('show_main_window', undefined, undefined),
  hideMainWindow: () => safeInvoke<void>('hide_main_window', undefined, undefined),
  quitApp: () => safeInvoke<void>('quit_app', undefined, undefined),
  getCapabilities: () =>
    safeInvoke<AppCapabilities>('get_capabilities', undefined, {
      osVersion: 'Browser Preview',
      buildNumber: 0,
      isWindows11: false,
      mediaSessionsSupported: false,
      wasapiLoopbackSupported: false,
      workerwWallpaperSupported: false,
      lockScreenNote: 'Ambient mode preview only outside Windows.',
      taskbarNote: 'Requires Windows desktop runtime.',
      taskbarExperimentalAvailable: false,
      bluetoothNote: 'Requires Windows desktop runtime.',
    }),
  setTaskbarAppearance: (mode: string) =>
    safeInvoke<TaskbarAppearanceStatus>('set_taskbar_appearance', { mode }),

  // Keyboard
  setKeyboardObserver: (enabled: boolean) =>
    safeInvoke<void>('set_keyboard_observer', { enabled }, undefined),
  getKeyboardStats: () =>
    safeInvoke<KeyboardTickEvent>('get_keyboard_stats', undefined, {
      count: 0,
      wpm: 0,
      timestampMs: Date.now(),
    }),
  resetKeyboardCount: () => safeInvoke<void>('reset_keyboard_count', undefined, undefined),

  // Wallpaper Gallery
  getWallpaperFavorites: () => safeInvoke<string[]>('get_wallpaper_favorites', undefined, []),
  toggleWallpaperFavorite: (wallpaperId: string) =>
    safeInvoke<boolean>('toggle_wallpaper_favorite', { wallpaperId }, false),
  listCustomWallpapers: () =>
    safeInvoke<CustomWallpaperItem[]>('list_custom_wallpapers', undefined, []),
  addCustomWallpaper: (name: string, category: string, kind: 'image' | 'video', filePath: string) =>
    safeInvoke<CustomWallpaperItem>('add_custom_wallpaper', { name, category, kind, filePath }),
  removeCustomWallpaper: (id: string) =>
    safeInvoke<void>('remove_custom_wallpaper', { id }, undefined),

  // Listening Diary
  listDiary: (query?: string, limit = 200) =>
    safeInvoke<DiaryEntry[]>('list_diary', { query, limit }, []),
  getDiaryStats: () =>
    safeInvoke<DiaryStats>('get_diary_stats', undefined, {
      totalPlays: 0,
      totalMs: 0,
      uniqueTracks: 0,
      uniqueArtists: 0,
      topArtists: [],
      topTracks: [],
      last7Days: [],
    }),
  deleteDiaryEntry: (id: number) =>
    safeInvoke<void>('delete_diary_entry', { id }, undefined),
  clearDiary: () => safeInvoke<void>('clear_diary', undefined, undefined),
  exportDiaryCsv: () => safeInvoke<string>('export_diary_csv', undefined, ''),
  exportDiaryJson: () => safeInvoke<string>('export_diary_json', undefined, '[]'),
  getDataDir: () => safeInvoke<string>('get_data_dir', undefined, ''),

  // Performance Diagnostics
  getProcessDiagnostics: () =>
    safeInvoke<ProcessDiagnostics>('get_process_diagnostics', undefined, {
      mainWorkingSetMb: 0,
      mainCpuTimeMs: 0,
      activeWindows: 1,
      windowLabels: ['main'],
      audioProcessUs: 0,
      audioActive: false,
      osUptimeHintMs: 0,
    }),
  getEnvironmentInfo: () =>
    safeInvoke<EnvironmentInfo>('get_environment_info', undefined, {
      osName: 'Browser Preview',
      osVersion: 'n/a',
      buildNumber: 0,
      ubr: 0,
      edition: 'n/a',
      architecture: 'x64',
      isWindows11: false,
      appVersion: '1.2.2',
      tauriVersion: '2',
      webview2Version: 'n/a',
      gpus: [],
      displays: [],
      audioEndpoints: [],
      workerwTopology: 'unsupported',
      wallpaperHostMode: 'stopped',
      mediaSessionCount: 0,
      mediaApps: [],
      hasPlayingSession: false,
    }),
  diagLog: (tag: string, msg: string) =>
    safeInvoke<void>('diag_log', { tag, msg }, undefined).catch(() => {}),
  backupSettings: (reason: string) =>
    safeInvoke<void>('backup_settings', { reason }, undefined),

  // Theme Ecosystem (.cadencetheme)
  listInstalledThemes: () => safeInvoke<InstalledTheme[]>('list_installed_themes', undefined, []),
  installThemeFile: (filePath: string) =>
    safeInvoke<InstalledTheme>('install_theme_file', { filePath }),
  installThemeUrl: (url: string, expectedSha256?: string | null) =>
    safeInvoke<InstalledTheme>('install_theme_url', { url, expectedSha256: expectedSha256 ?? null }),
  uninstallTheme: (themeId: string) =>
    safeInvoke<void>('uninstall_theme', { themeId }, undefined),
  exportThemePackage: (manifest: ThemeManifest, outPath: string) =>
    safeInvoke<number>('export_theme_package', { manifest, outPath }),
  fetchThemeCatalog: (url: string) =>
    safeInvoke<ThemeCatalogEntry[]>('fetch_theme_catalog', { url }, []),

  // Visualizer Ecosystem (.cadencevisualizer)
  listInstalledVisualizers: () =>
    safeInvoke<InstalledVisualizer[]>('list_installed_visualizers', undefined, []),
  installVisualizerFile: (filePath: string) =>
    safeInvoke<InstalledVisualizer>('install_visualizer_file', { filePath }),
  installVisualizerUrl: (url: string, expectedSha256?: string | null) =>
    safeInvoke<InstalledVisualizer>('install_visualizer_url', {
      url,
      expectedSha256: expectedSha256 ?? null,
    }),
  uninstallVisualizer: (visualizerId: string) =>
    safeInvoke<void>('uninstall_visualizer', { visualizerId }, undefined),
  exportVisualizerPackage: (manifest: VisualizerManifest, outPath: string) =>
    safeInvoke<number>('export_visualizer_package', { manifest, outPath }),
  fetchVisualizerCatalog: (url: string) =>
    safeInvoke<VisualizerCatalogEntry[]>('fetch_visualizer_catalog', { url }, []),

  // Events
  listen: async <T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> => {
    if (!isTauri()) return () => {};
    return listen<T>(event, (e) => cb(e.payload));
  },
};
