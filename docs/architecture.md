# Cadence Architecture

Cadence is a clean-room Windows desktop music companion built with **Tauri 2**, **Rust**, **React**, **TypeScript**, and **Vite**.

## Multi-Window Runtime

| Window Label | Purpose | Window Behavior |
|---|---|---|
| `main` | Control Center, Settings, Wallpaper Gallery, Listening Diary | Frameless dark shell, hides to system tray on close |
| `island` | Top Floating Island / Mini Player | Transparent, frameless, always-on-top, skip-taskbar, dynamically resized on expand/collapse so collapsed pill never blocks desktop clicks |
| `desktop-overlay` | Desktop Player (`turntable`/`sleeve`/`aura`), Clock, Desktop Lyrics, Michael | Transparent, frameless, click-through when locked |
| `beat-glow-<monitor>` | Per-monitor music-reactive perimeter glow | Transparent, click-through, always-on-top, flash-limited |
| `wallpaper-<monitor>` | Live Wallpaper Host | Embedded safely behind desktop icons via Windows `WorkerW` (`Progman` `0x052C` -> `SetParent`), with automatic `HWND_BOTTOM` fallback |
| `ambient` | In-session Ambient Full-Screen experience | Full-screen companion inside the logged-in session (does NOT alter Winlogon secure lock screen) |

## Native Rust Backend (`src-tauri/src/`)

- `services/media`: Event-driven Windows `GlobalSystemMediaTransportControlsSessionManager` listener with a gentle 1.5s fallback sync, artwork LRU cache (capped at 20 tracks), palette extraction, transport controls, and automatic Listening Diary tracking.
- `services/lyrics`: LRCLIB API client with explicit `User-Agent`, request throttling, `Retry-After` handling, SQLite caching (including negative TTL cache for 404s), standard LRC parser, enhanced word-level `<mm:ss.xx>word` parser, and Lyricsfile YAML parser.
- `services/audio`: Dedicated low-priority WASAPI loopback capture thread (`AUDCLNT_STREAMFLAGS_LOOPBACK`) feeding a Hann-windowed `rustfft` analyzer producing RMS, bass/mid/high energy, adaptive beat onset detection, and a 24-band log-spaced spectrum. Includes synthetic 120 BPM test signal mode. Captured audio is processed strictly in memory and discarded immediately.
- `services/audio_sessions`: Windows Core Audio per-app mixer using `IAudioSessionManager2`, `IAudioSessionEnumerator`, `IAudioSessionControl2`, and `ISimpleAudioVolume`.
- `services/display`: Multi-monitor enumeration (`EnumDisplayMonitors` + `GetDpiForMonitor`) and capability-gated DDC/CI brightness control (`dxva2`).
- `services/bluetooth`: Connected Bluetooth audio device discovery via Windows PnP, reporting battery levels only when exposed by `DEVPKEY_Bluetooth_Battery`.
- `services/weather`: MET Norway Locationforecast 2.0 client with Open-Meteo geocoding, optional opt-in IP approximate location, and 30-minute SQLite cache.
- `services/wallpaper`: Safe `WorkerW` embedding/detachment, fullscreen detection (`SHQueryUserNotificationState`), and experimental non-invasive DWM taskbar accent helper.
- `services/keyboard`: Strict opt-in `WH_KEYBOARD_LL` key-press counter that never reads `lParam` / `vkCode` / characters or clipboard data.
- `services/storage`: Local SQLite (`rusqlite` bundled, WAL mode) storing settings, lyrics cache, weather cache, wallpaper favorites, custom wallpaper metadata, and listening history.
