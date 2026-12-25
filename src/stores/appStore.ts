import { create } from 'zustand';
import {
  DEFAULT_SETTINGS,
  type AppCapabilities,
  type AppSettings,
  type AudioFrame,
  type AudioSessionInfo,
  type BluetoothDeviceInfo,
  type CustomWallpaperItem,
  type DiaryEntry,
  type DiaryStats,
  type KeyboardTickEvent,
  type LyricsResult,
  type MonitorInfo,
  type PlaybackState,
  type WeatherForecast,
} from '@/types';
import { EVT, ipc } from '@/services/ipc';
import { audioBus } from '@/services/audioBus';
import { deepMerge } from '@/utils/format';
import { soundSynth } from '@/utils/soundSynth';

export function applyThemeCssVars(theme: AppSettings['theme']) {
  if (typeof document === 'undefined') return;
  const r = document.documentElement.style;
  r.setProperty('--accent', theme.uiAccent || '#7c9dff');
  r.setProperty('--accent-2', theme.uiAccent2 || '#a78bfa');
  r.setProperty('--bg-surface', theme.uiSurface || '#0d111b');
  r.setProperty('--bg-base', theme.uiBgBase || '#07090f');
}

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
};

interface AppStore {
  initialized: boolean;
  playback: PlaybackState;
  lyrics: LyricsResult | null;
  audio: AudioFrame;
  settings: AppSettings;
  monitors: MonitorInfo[];
  audioSessions: AudioSessionInfo[];
  bluetoothDevices: BluetoothDeviceInfo[];
  weather: WeatherForecast | null;
  weatherError: string | null;
  capabilities: AppCapabilities | null;
  keyboardStats: KeyboardTickEvent;
  wallpaperFavorites: string[];
  customWallpapers: CustomWallpaperItem[];
  diaryEntries: DiaryEntry[];
  diaryStats: DiaryStats | null;
  wallpaperStatus: string;
  activeNav: string;
  toast: { message: string; kind: 'info' | 'success' | 'error' } | null;

  init: (isMainWindow: boolean) => Promise<() => void>;
  setActiveNav: (nav: string) => void;
  showToast: (message: string, kind?: 'info' | 'success' | 'error') => void;
  updateSettings: (updater: (prev: AppSettings) => AppSettings, syncWindows?: boolean) => Promise<void>;
  resetSettings: () => Promise<void>;
  syncAuxiliaryWindows: (s: AppSettings) => Promise<void>;
  refreshMonitors: () => Promise<void>;
  refreshAudioSessions: () => Promise<void>;
  refreshBluetooth: () => Promise<void>;
  refreshWeather: (force?: boolean) => Promise<void>;
  refreshDiary: (query?: string) => Promise<void>;
  refreshGallery: () => Promise<void>;
  setLyrics: (res: LyricsResult | null) => void;
}

let saveTimer: number | null = null;
let toastTimer: number | null = null;
let syncQueue: Promise<void> = Promise.resolve();

export const useAppStore = create<AppStore>((set, get) => ({
  initialized: false,
  playback: {
    track: null,
    sessions: [],
    preferredSessionId: null,
    available: true,
    error: null,
  },
  lyrics: null,
  audio: EMPTY_AUDIO,
  settings: DEFAULT_SETTINGS,
  monitors: [],
  audioSessions: [],
  bluetoothDevices: [],
  weather: null,
  weatherError: null,
  capabilities: null,
  keyboardStats: { count: 0, wpm: 0, timestampMs: 0 },
  wallpaperFavorites: [],
  customWallpapers: [],
  diaryEntries: [],
  diaryStats: null,
  wallpaperStatus: 'stopped',
  activeNav: 'overview',
  toast: null,

  setActiveNav: (nav) => set({ activeNav: nav }),

  showToast: (message, kind = 'info') => {
    set({ toast: { message, kind } });
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => set({ toast: null }), 3200);
  },

  init: async (isMainWindow) => {
    const unlisteners: Array<() => void> = [];
    const vTag = (window as any).__CADENCE_VIEW__ || 'main';
    let audioRxCount = 0;
    let audioRxLastLog = performance.now();
    let audioRxPeakRms = 0;

    // Register ALL Tauri event listeners FIRST so no events are missed while
    // secondary WebView2 windows boot or async commands resolve.
    unlisteners.push(
      await ipc.listen<PlaybackState>(EVT.PLAYBACK_STATE, (pb) => {
        const prevTrack = get().playback.track;
        const nextTrack = pb.track;
        const prevMeta = prevTrack
          ? `${prevTrack.title.trim().toLowerCase()}|${prevTrack.artist.trim().toLowerCase()}`
          : '';
        const nextMeta = nextTrack
          ? `${nextTrack.title.trim().toLowerCase()}|${nextTrack.artist.trim().toLowerCase()}`
          : '';
        ipc.diagLog(
          `EVT_PB:${vTag}`,
          `title='${nextTrack?.title ?? ''}' status=${nextTrack?.status ?? 'none'} pos=${nextTrack?.positionMs ?? 0} lu=${nextTrack?.positionUpdatedAtMs ?? 0} dur=${nextTrack?.durationMs ?? 0} metaChanged=${prevMeta !== nextMeta}`,
        );
        if (prevMeta !== nextMeta) {
          set({ playback: pb, lyrics: null });
        } else {
          set({ playback: pb });
        }
      }),
    );
    unlisteners.push(
      await ipc.listen<LyricsResult>(EVT.LYRICS_UPDATED, (lyrics) => {
        const curTrack = get().playback.track;
        if (curTrack && lyrics.trackKey) {
          const curPrefix = `${curTrack.title.trim().toLowerCase()}|${curTrack.artist.trim().toLowerCase()}|`;
          if (!lyrics.trackKey.startsWith(curPrefix)) {
            ipc.diagLog(`EVT_LYR_DROP:${vTag}`, `key='${lyrics.trackKey}' cur='${curPrefix}'`);
            return;
          }
        }
        ipc.diagLog(
          `EVT_LYR:${vTag}`,
          `key='${lyrics.trackKey}' status=${lyrics.status} src=${lyrics.source} lines=${lyrics.lines.length} first=${lyrics.lines[0]?.timeMs ?? -1} last=${lyrics.lines[lyrics.lines.length - 1]?.timeMs ?? -1}`,
        );
        set({ lyrics });
      }),
    );
    unlisteners.push(
      await ipc.listen<AudioFrame>(EVT.AUDIO_FRAME, (audio) => {
        audioBus.push(audio);
        audioRxCount++;
        if (audio.rms > audioRxPeakRms) audioRxPeakRms = audio.rms;
        const now = performance.now();
        if (now - audioRxLastLog >= 1000) {
          ipc.diagLog(
            `EVT_AUD:${vTag}`,
            `rx/s=${audioRxCount} active=${audio.active} synth=${audio.isSynthetic} peakRms=${audioRxPeakRms.toFixed(3)} last=(${audio.rms.toFixed(3)},${audio.bass.toFixed(3)},${audio.mid.toFixed(3)},${audio.high.toFixed(3)}) err=${audio.error ?? 'none'}`,
          );
          audioRxCount = 0;
          audioRxPeakRms = 0;
          audioRxLastLog = now;
        }
      }),
    );
    unlisteners.push(
      await ipc.listen<AppSettings>(EVT.SETTINGS_CHANGED, (incoming) => {
        const merged = deepMerge(DEFAULT_SETTINGS, incoming);
        applyThemeCssVars(merged.theme);
        set({ settings: merged });
      }),
    );
    unlisteners.push(
      await ipc.listen<KeyboardTickEvent>(EVT.KEYBOARD_TICK, (tick) => {
        set({ keyboardStats: tick });
        if (isMainWindow) {
          const { keyboard } = get().settings;
          if (keyboard.enabled && keyboard.soundProfile !== 'off') {
            soundSynth.play(keyboard.soundProfile, keyboard.soundVolume);
          }
        }
      }),
    );
    if (isMainWindow) {
      unlisteners.push(
        await ipc.listen<void>(EVT.DIARY_UPDATED, () => {
          get().refreshDiary();
        }),
      );
    }

    try {
      const [storedSettings, pb, caps, mons, initialAudio] = await Promise.all([
        ipc.getSettings(),
        ipc.getPlaybackState(),
        ipc.getCapabilities(),
        ipc.listMonitors(),
        ipc.getAudioFrame(),
      ]);

      // Seed audioBus immediately so secondary windows never sit at `aud=OFF age=-1ms`
      if (initialAudio) {
        audioBus.push(initialAudio);
      }

      const merged = storedSettings
        ? deepMerge(DEFAULT_SETTINGS, storedSettings as Partial<AppSettings>)
        : DEFAULT_SETTINGS;

      set({
        settings: merged,
        playback: pb,
        capabilities: caps,
        monitors: mons,
        initialized: true,
      });
      applyThemeCssVars(merged.theme);

      // Configure audio engine
      ipc.configureAudio({
        enabled: merged.audio.enabled,
        syntheticMode: merged.audio.syntheticMode,
        sensitivity: merged.audio.sensitivity,
        attack: merged.audio.attack,
        release: merged.audio.release,
        targetFps: merged.audio.targetFps,
      });

      // Fetch lyrics for currently active track on startup
      if (pb.track && pb.track.title) {
        ipc
          .getLyrics(pb.track.title, pb.track.artist, pb.track.album, pb.track.durationMs, false)
          .then((res) => set({ lyrics: res }))
          .catch((e) => {
            ipc.diagLog(`LYRICS_INIT_ERR:${vTag}`, String(e));
          });
      }

      // Every window that can render wallpaper needs customWallpapers hydrated!
      if (isMainWindow || vTag === 'wallpaper') {
        get().refreshGallery();
      }
      ipc.diagLog(
        `STORE_INIT:${vTag}`,
        `wpEnabled=${merged.wallpaper.enabled} wpId=${merged.wallpaper.activeId} llEnabled=${merged.lyricLive.enabled} llMode=${merged.lyricLive.mode} track='${pb.track?.title ?? ''}' status=${pb.track?.status ?? 'none'} pos=${pb.track?.positionMs ?? 0}`,
      );

      if (isMainWindow) {
        // Sync auxiliary windows & services only from main window coordinator
        await get().syncAuxiliaryWindows(merged);
        ipc.mediaSelectSession(merged.music.preferredSessionId);
        ipc.setKeyboardObserver(merged.keyboard.enabled);
        if (merged.desktop.taskbarMode !== 'default') {
          ipc.setTaskbarAppearance(merged.desktop.taskbarMode).catch(() => {});
        }
        get().refreshDiary();
        if (merged.weather.enabled) {
          get().refreshWeather(false);
        }
      }
    } catch (e) {
      ipc.diagLog(`STORE_INIT_ERR:${vTag}`, String(e));
      set({ initialized: true });
    }

    return () => {
      for (const u of unlisteners) u();
    };
  },

  updateSettings: async (updater, syncWindows = true) => {
    const prev = get().settings;
    const next = updater(prev);
    applyThemeCssVars(next.theme);
    set({ settings: next });

    // Debounce disk persistence while keeping live UI instant
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      ipc.saveSettings(next).catch(() => {});
    }, 120);

    // Push audio config immediately
    if (prev.audio !== next.audio) {
      ipc.configureAudio({
        enabled: next.audio.enabled,
        syntheticMode: next.audio.syntheticMode,
        sensitivity: next.audio.sensitivity,
        attack: next.audio.attack,
        release: next.audio.release,
        targetFps: next.audio.targetFps,
      });
    }

    if (prev.music.preferredSessionId !== next.music.preferredSessionId) {
      ipc.mediaSelectSession(next.music.preferredSessionId);
    }

    if (prev.keyboard.enabled !== next.keyboard.enabled) {
      ipc.setKeyboardObserver(next.keyboard.enabled);
    }

    if (prev.desktop.taskbarMode !== next.desktop.taskbarMode) {
      ipc.setTaskbarAppearance(next.desktop.taskbarMode).catch(() => {});
    }

    if (prev.general.startWithWindows !== next.general.startWithWindows) {
      ipc.setAutostart(next.general.startWithWindows).catch(() => {});
    }

    if (syncWindows) {
      await get().syncAuxiliaryWindows(next);
    }

    if (!prev.weather.enabled && next.weather.enabled) {
      get().refreshWeather(false);
    }
  },

  resetSettings: async () => {
    set({ settings: DEFAULT_SETTINGS });
    await ipc.saveSettings(DEFAULT_SETTINGS);
    await get().syncAuxiliaryWindows(DEFAULT_SETTINGS);
    get().showToast('Settings reset to defaults', 'info');
  },

  syncAuxiliaryWindows: async (s) => {
    const run = async () => {
      try {
        await ipc.setIslandWindow({
          visible: s.island.enabled,
          width: s.island.collapsedWidth + 40,
          height: s.island.collapsedHeight + 18,
          topOffset: s.island.topOffset,
          positionAlign: s.island.align,
          alwaysOnTop: s.island.alwaysOnTop,
          monitorId: s.island.monitorId,
        });
      } catch (e) {
        console.warn('setIslandWindow failed:', e);
      }

      const overlayVisible =
        s.desktop.overlayEnabled || s.lyrics.overlayEnabled || s.keyboard.showMichael;
      try {
        await ipc.setDesktopOverlay({
          visible: overlayVisible,
          clickThrough: s.desktop.clickThrough,
          alwaysOnTop: s.desktop.alwaysOnTop,
          monitorId: s.desktop.monitorId,
        });
      } catch (e) {
        console.warn('setDesktopOverlay failed:', e);
      }

      try {
        await ipc.setBeatGlowWindows(s.beatGlow.enabled, s.beatGlow.monitorIds);
      } catch (e) {
        console.warn('setBeatGlowWindows failed:', e);
      }

      try {
        const wallpaperActive = s.wallpaper.enabled || s.lyricLive.enabled;
        const status = await ipc.setLiveWallpaper(wallpaperActive, s.wallpaper.monitorId);
        set({ wallpaperStatus: status });
      } catch (e) {
        console.warn('setLiveWallpaper failed:', e);
      }
    };
    syncQueue = syncQueue.then(run, run);
    return syncQueue;
  },

  refreshMonitors: async () => {
    const mons = await ipc.listMonitors();
    set({ monitors: mons });
  },

  refreshAudioSessions: async () => {
    const list = await ipc.listAudioSessions();
    set({ audioSessions: list });
  },

  refreshBluetooth: async () => {
    const devs = await ipc.listBluetoothDevices();
    set({ bluetoothDevices: devs });
  },

  refreshWeather: async (force = false) => {
    const w = get().settings.weather;
    if (!w.enabled) return;
    try {
      const forecast = await ipc.getWeatherForecast(
        w.latitude,
        w.longitude,
        w.locationName,
        force,
      );
      set({ weather: forecast, weatherError: null });
    } catch (e: any) {
      set({ weatherError: String(e?.message || e) });
    }
  },

  refreshDiary: async (query) => {
    try {
      const [entries, stats] = await Promise.all([
        ipc.listDiary(query, 200),
        ipc.getDiaryStats(),
      ]);
      set({ diaryEntries: entries, diaryStats: stats });
    } catch (e) {
      console.warn('refreshDiary failed:', e);
    }
  },

  refreshGallery: async () => {
    try {
      const [favs, custom] = await Promise.all([
        ipc.getWallpaperFavorites(),
        ipc.listCustomWallpapers(),
      ]);
      set({ wallpaperFavorites: favs, customWallpapers: custom });
    } catch (e) {
      console.warn('refreshGallery failed:', e);
    }
  },

  setLyrics: (res) => set({ lyrics: res }),
}));
