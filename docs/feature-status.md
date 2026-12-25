# Feature Implementation & Verification Status — Cadence 1.2.1

Verified on **Windows 10 Pro 22H2 (build 19045.6466)**, Intel i7-3770, 16 GB RAM, GTX 1660, 1920×1080 @ 240Hz (96 DPI / 100% scaling).

## Performance Progression

See full benchmark matrix and WebView2 GPU details in [performance.md](performance.md).

| Configuration | v1.0.0 | v1.1.0 | v1.2.0 | **v1.2.1 (LyricLive)** |
|---|---:|---:|---:|---:|
| Main Only | — | — | Main `41.92 MiB` (`3.1%` core), WV `336.18 MiB` (`18.6%` core) | — |
| Main + Island | WV `53.1%` core | WV `29.7%` core | WV **`26.7%` core** (**-49.7% vs v1.0.0**) | — |
| Main + LyricLive (60fps, synthetic audio, no lyrics) | — | — | — | Main `33.46–36.48 MiB` (`1.1–1.4%` core), WV `425.85–431.85 MiB` (`42.8–55.7%` core) |
| Wallpaper (60fps) + BeatGlow | — | — | Main `35.68 MiB` (`2.2%`), WV `418.45 MiB` (`60.9%` core) | — |
| All 4 Overlays (60fps) | — | WV `84.4%` core (`515.78 MiB`) | WV **`63.7%` core** (**-24.5% CPU, -33.7 MiB RAM vs v1.1.0**) | — |
| WebView2 GPU Process | Unverified | Unverified | `HW-GPU` (`--type=gpu-process`, 0 crashes) | **`HW-GPU` (`--type=gpu-process`, 0 crashes)** |

## Feature Matrix

| Module | Status | Evidence / Notes |
|---|---|---|
| Music Detection (`GSMTC`) | **PASS (Verified Live w/ Spotify)** | Screenshot `v11_2` confirmed live Spotify detection: `all I want is you` — `Rebzyyx`, extracted album artwork, dynamic crimson palette, `1:39 / 2:31` timeline, `Auto` / `Spotify` source switcher |
| Live Lyrics API (`LRCLIB`) | **PASS (API + Live Fetch)** | `v11_2` showed live `Line-synced` badge for the playing Spotify track; earlier API probe returned HTTP `200` (`hasWordSync=true`). In-app rendering of all 14 styles on-screen not individually screenshotted |
| Floating Island | **PASS (Screenshot Verified)** | `v11_1_Cadence_Island.png` verified crisp rounded capsule at `(825,10)` → resized to `(827,10,266x66)` with clean shadow margin and balanced icon padding; supports 4 materials (`glass`, `frosted`, `solid`, `album-tint`) |
| Desktop Overlay (`set_desktop_overlay`) | **PASS (Window Verified)** | `Vis=True` at `Rect=(0,0,1920x1080)` with real user settings |
| Beat Glow (`set_beat_glow_windows`) | **PASS (Window Verified)** | `Vis=True` at `Rect=(0,0,1920x1080)` |
| LyricLive Unified Music Wallpaper (`1.2.1`) | **PASS (WorkerW + Screenshot Verified; Spotify Word-Sync Pending)** | `lyricLive.enabled=true` alone (with `wallpaper.enabled=false`) spawned single `Cadence Live Wallpaper` HWND (`0x44043A`) embedded under `WorkerW` (`0x203F0`) at `1920×1080` with **no** extra floating lyric window. Verified dark obsidian contrast clamping, beat ring, stars, non-duplicated truncated track caption, and `LyricLive` sidebar tab via `PrintWindow`. Automated tests: 7/7 LyricLive Vitest tests (20/20 total frontend + 12/12 Rust). **Not yet tested live with active Spotify playback** (Spotify was not running; active GSMTC session was paused Brave video with no lyrics), so live word-synced transitions and visual inspection of all 8 modes (`Constellation`, `Flow`, `Kinetic`, `Particle`, `Spiral`, `Ink`, `Horizon`, `Orbit`) with real song audio/lyrics remain pending interactive verification |
| Live Wallpaper (`WorkerW`) | **PASS (WorkerW Verified in v1.0 & v1.2.1)** | Verified embedded under `WorkerW` behind `SHELLDLL_DefView` (`0x5006C0`/`0x44043A` under `0x203F0`) |
| Theme Ecosystem (`.cadencetheme`) | **PASS (Unit Tests + UI Built)** | Schema v1 ZIP validation, HTTPS-only, path-traversal/script/SVG block, CRC32 + SHA-256 verification, atomic staging/upgrade, export/import, configurable HTTPS catalog URL, honest Needle links (3/3 Rust tests pass) |
| 12 Original Theme Presets | **PASS (Unit Tests + UI Built)** | Midnight Glass, Neon Tokyo, Aurora Drift, Cyberpunk Rain, Deep Ocean, Velvet Purple, Minimal Monochrome, Liquid Chrome, Cosmic Dust, Sakura Night, Frostbite, Analog Vinyl (2/2 Vitest preset tests pass) |
| Performance Diagnostics Page | **Implemented & Built** | Live RAM, CPU time, active windows/RAF loops, FFT `process_us` latency, FPS/frame-time/jitter/dropped/quality scale table |
| SQLite Storage & Migrations | **PASS** | Preserved existing user v1.0 settings untouched; all 9 tables created (`settings`, `lyrics_cache`, `diary`, `sqlite_sequence`, `weather_cache`, `wallpaper_favorites`, `custom_wallpapers`, `installed_themes`, `settings_backups`) |
| Clean Shutdown & Explorer Stability | **PASS** | `Remaining cadence: 0`, `Progman=0x1017A` intact after every run |
| Playback Controls, WASAPI live capture, Per-App Volume, DDC/CI, Bluetooth, Weather, Clock, Keyboard/Michael, Ambient Full-Screen | **Unverified live** | Compiled and/or unit-tested only; not interactively exercised end-to-end |
| DPI Scaling (125% / 150% / 200%) & 2560×1440 | **Not tested** | Current machine has single active monitor: `1920×1080` at `96 DPI (100%)` |
| Taskbar Appearance | Experimental | Non-invasive `SetWindowCompositionAttribute`; disabled by default |
| Secure Windows Lock Screen | Unsupported (OS Policy) | Windows prohibits third-party modification of Winlogon |
