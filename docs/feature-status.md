# Feature Implementation & Verification Status — Cadence 1.1.0

Verified on **Windows 10 Pro 22H2 (build 19045.6466)**, Intel i7-3770, 16 GB RAM, GTX 1660, 1920×1080 @ 240Hz (96 DPI / 100% scaling).

## Performance Baseline vs Cadence 1.1.0

| Metric | v1.0.0 Baseline (Overview + Island) | v1.1.0 (Overview + Island) | v1.1.0 (All 4 Overlays Active) |
|---|---:|---:|---:|
| Main Process WorkingSet | `33.76 MiB` | `34.30 MiB` | `35.85 MiB` |
| WebView2 Processes | `7` (`378.27 MiB`) | `7` (`382.70 MiB`) | `9` (`515.78 MiB`) |
| Main Process CPU | `0.016s / 3s` | `0.047s / 3s` | `0.266s / 4s` |
| WebView2 Total CPU | **`1.594s / 3s`** (~53% of 1 core) | **`0.891s / 3s`** (~29% of 1 core, **-44%**) | `3.375s / 4s` (~84% of 1 core; unthrottled 240Hz RAF in `BeatGlowOverlay` is the next optimization target) |

## Feature Matrix

| Module | Status | Evidence / Notes |
|---|---|---|
| Music Detection (`GSMTC`) | **PASS (Verified Live w/ Spotify)** | Screenshot `v11_2` confirmed live Spotify detection: `all I want is you` — `Rebzyyx`, extracted album artwork, dynamic crimson palette, `1:39 / 2:31` timeline, `Auto` / `Spotify` source switcher |
| Live Lyrics API (`LRCLIB`) | **PASS (API + Live Fetch)** | `v11_2` showed live `Line-synced` badge for the playing Spotify track; earlier API probe returned HTTP `200` (`hasWordSync=true`). In-app rendering of all 14 styles on-screen not individually screenshotted |
| Floating Island | **PASS (Screenshot Verified)** | `v11_1_Cadence_Island.png` verified crisp rounded capsule at `(825,10)` → resized to `(827,10,266x66)` with clean shadow margin and balanced icon padding; supports 4 materials (`glass`, `frosted`, `solid`, `album-tint`) |
| Desktop Overlay (`set_desktop_overlay`) | **PASS (Window Verified)** | `Vis=True` at `Rect=(0,0,1920x1080)` with real user settings |
| Beat Glow (`set_beat_glow_windows`) | **PASS (Window Verified)** | `Vis=True` at `Rect=(0,0,1920x1080)` |
| Live Wallpaper (`WorkerW`) | **PASS (WorkerW Verified in v1.0 async fix)** | `HWND=0x3606AC` embedded under `WorkerW` (`0x10412`) behind `SHELLDLL_DefView` (`0x10410`). During the 4-simultaneous-window 16s cold launch test, wallpaper had not yet finished sequential init after the first 3 overlays |
| Theme Ecosystem (`.cadencetheme`) | **PASS (Unit Tests + UI Built)** | Schema v1 ZIP validation, HTTPS-only, path-traversal/script/SVG block, CRC32 + SHA-256 verification, atomic staging/upgrade, export/import, configurable HTTPS catalog URL, honest Needle links (3/3 Rust tests pass) |
| 12 Original Theme Presets | **PASS (Unit Tests + UI Built)** | Midnight Glass, Neon Tokyo, Aurora Drift, Cyberpunk Rain, Deep Ocean, Velvet Purple, Minimal Monochrome, Liquid Chrome, Cosmic Dust, Sakura Night, Frostbite, Analog Vinyl (2/2 Vitest preset tests pass) |
| Performance Diagnostics Page | **Implemented & Built** | Live RAM, CPU time, active windows/RAF loops, FFT `process_us` latency, FPS/frame-time/jitter/dropped/quality scale table |
| SQLite Storage & Migrations | **PASS** | Preserved existing user v1.0 settings untouched; all 9 tables created (`settings`, `lyrics_cache`, `diary`, `sqlite_sequence`, `weather_cache`, `wallpaper_favorites`, `custom_wallpapers`, `installed_themes`, `settings_backups`) |
| Clean Shutdown & Explorer Stability | **PASS** | `Remaining cadence: 0`, `Progman=0x1017A` intact after every run |
| Playback Controls, WASAPI live capture, Per-App Volume, DDC/CI, Bluetooth, Weather, Clock, Keyboard/Michael, Ambient Full-Screen | **Unverified live** | Compiled and/or unit-tested only; not interactively exercised end-to-end |
| DPI Scaling (125% / 150% / 200%) & 2560×1440 | **Not tested** | Current machine has single active monitor: `1920×1080` at `96 DPI (100%)` |
| Taskbar Appearance | Experimental | Non-invasive `SetWindowCompositionAttribute`; disabled by default |
| Secure Windows Lock Screen | Unsupported (OS Policy) | Windows prohibits third-party modification of Winlogon |
