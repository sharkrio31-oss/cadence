# Feature Implementation & Verification Status

Last updated after converting all 5 window-creation Tauri commands to `async fn`, rebuilding the NSIS installer (`x86_64-pc-windows-gnu`), reinstalling, and running Windows 10 Pro 22H2 (build 19045.6466) runtime verification.

| Module | Code Status | Runtime Verification Status | Evidence / Notes |
|---|---|---|---|
| App Startup, Tray & Clean Shutdown | Implemented | **PASS** | Main window visible (`1196x768`), `Responding: True`, ~30–33 MiB main process WorkingSet, `CloseMainWindow` hides `main` to tray; stopping leaves `0` `cadence.exe` and `0` orphan direct `msedgewebview2.exe` processes; Explorer `Progman` (`0x1017A`) remained identical across every test |
| SQLite Storage (`rusqlite` bundled) | Implemented | **PASS** | Created `cadence.sqlite3` (WAL mode) with all 7 tables (`settings`, `lyrics_cache`, `diary`, `sqlite_sequence`, `weather_cache`, `wallpaper_favorites`, `custom_wallpapers`) |
| Unit Tests (Rust + Vitest) | Implemented | **PASS** | `cargo check` clean, **9/9 Rust** (`cargo test --lib`), **9/9 Vitest** (`npm test`), Vite production build clean |
| Floating Island (`set_island_window`) | Fixed (`async fn`) | **PASS** | Previously stalled at `Vis=False` `(156,156)`. Now creates and shows **`Vis=True` at exact top-center `Rect=(825,10,270x58)`**, dynamically resizes/re-centers via `resize_island` to **`Rect=(833,10,254x56)`** after mount; verified repeated OFF → ON → OFF → ON cycles cleanly across restarts. (In-process UI toggle click test not run to avoid stealing focus during an active fullscreen game) |
| Desktop Overlay (`set_desktop_overlay`) | Fixed (`async fn`) | **PASS (window verified)** | Created and shown **`Vis=True` at `Rect=(0,0,1920x1080)`** with zero stall. Visual rendering of Turntable/Sleeve/Aura/Clock/Lyrics overlays was not inspected interactively |
| Beat Glow (`set_beat_glow_windows`) | Fixed (`async fn`) | **PASS (window verified)** | Created and shown **`Vis=True` at `Rect=(0,0,1920x1080)`** with zero stall. Live audio-reactive perimeter glow was not verified visually |
| Live Wallpaper (`set_live_wallpaper` / `WorkerW`) | Fixed (`async fn`) | **PASS (WorkerW embed verified)** | `Cadence Live Wallpaper` (`HWND=0x3606AC`) created **`Vis=True` at `Rect=(0,0,1920x1080)`** and genuinely parented to **`WorkerW` (`0x10412`) behind `SHELLDLL_DefView` (`0x10410`)**; WebView2 child (`Chrome_WidgetWin_1`) also verified `Vis=True` at `0,0,1920x1080`. Explorer stayed stable (`Progman=0x1017A`). Took ~11s on cold startup because `syncAuxiliaryWindows` runs window commands sequentially. Visual frame animation behind desktop icons was not inspected interactively |
| Ambient Full-Screen (`set_ambient_mode`) | Fixed (`async fn`) | **Unverified live** | Command and tray launcher converted to async/spawned (`tauri::async_runtime::spawn`). Not triggered interactively during this run to avoid hijacking fullscreen focus |
| Live Lyrics API (`LRCLIB`) | Implemented | **Partial (API verified)** | Live HTTP probe with Cadence `User-Agent` returned `HTTP 200` (`id=390`, `hasSynced=true`, `hasWordSync=true`). In-app UI rendering against a playing track not verified interactively |
| Music Detection (`GSMTC`) & Controls | Implemented | **Unverified live** | No active Spotify/Apple Music/browser playback session detected during automated tests |
| Lyric Styles (14) | Implemented | **Unverified live** | Compiled and unit-tested (`parser.rs`, `lyricsSync.ts`); visual inspection not performed |
| Wallpaper Gallery & Import | Implemented | **Unverified live** | Compiled cleanly; interactive UI flow not tested |
| Audio-Reactive Engine (`WASAPI Loopback`) | Implemented | **Unverified live** | FFT/beat/synthetic unit tests pass (2/2); live WASAPI capture not verified against real audio playback |
| Per-App Volume Mixer | Implemented | **Unverified live** | Compiled cleanly; live slider mutation not tested |
| Multi-Monitor & DDC/CI Brightness | Implemented | **Unverified live** | Compiled cleanly; live DDC/CI brightness mutation not tested |
| Bluetooth Headphones | Implemented | **Unverified live** | Compiled cleanly; not queried live |
| Weather (MET Norway) | Implemented | **Unverified live** | Disabled by default for privacy |
| Clock System (7 styles) | Implemented | **Unverified live** | Compiled cleanly; visual inspection not performed |
| Keyboard Sounds & Michael | Implemented | **Unverified live** | Disabled by default (opt-in privacy) |
| Listening Diary | Implemented | **Partial (DB verified)** | `diary` table created + CRUD/stats/CSV unit tests pass; live track recording not tested |
| Taskbar Appearance | Experimental | **Unverified live** | Non-invasive `SetWindowCompositionAttribute`; disabled by default |
| Secure Windows Lock Screen | Unsupported (OS Policy) | **N/A** | Windows prohibits third-party customization of the Winlogon secure sign-in desktop |
