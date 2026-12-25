# Feature Implementation & Verification Status — Cadence 1.2.2

Verified on **Windows 10 Pro 22H2 (build 19045.6466)**, Intel i7-3770, 16 GB RAM, GTX 1660, 1920×1080 @ 240Hz (96 DPI / 100% scaling).

## v1.2.2 Root Causes Fixed & Measured Results

1. **Bug 1 — Lyrics stuck on one line (3 root causes fixed):**
   - **Spotify GSMTC `LastUpdatedTime` bump bug**: Live WinRT probing proved `Spotify.exe` bumps `LastUpdatedTime` by ~4.5s without advancing `Position()`. Added monotonic `PositionTracker` in `src-tauri/src/services/media/mod.rs` so interpolation continues smoothly when `Position()` stalls, while snapping immediately on real ticks/seeks/pauses/track changes (`test_position_tracker_ignores_spotify_stale_last_updated_bump`).
   - **Stale wrong-duration `notFound` cache pollution**: SQLite `lyrics_cache` confirmed 5 poisoned entries where Spotify updated `MediaProperties` before `TimelineProperties` (caching Track B's title with Track A's duration as `notFound`). Deferred lookup up to 900ms when duration equals the previous song's duration (or 0), added monotonic `lyrics_req_seq` cancellation in Rust, and cleaned those poisoned cache rows.
   - **Frontend stale-lyrics guard**: `src/stores/appStore.ts` now clears old lyrics immediately on track change and ignores late `EVT_LYRICS_UPDATED` responses whose `trackKey` prefix does not match the active song.
   - Added live **Pipeline Diagnostics** panel to the **LyricLive** tab (line count, first/last timestamps, interpolated position, active index/text, source/offset, audio bus age, live RMS/Bass/Mid/High meters, beat dot).

2. **Bug 2 — Static / frozen Live Wallpaper (`WorkerW` occlusion freeze + low motion):**
   - **Intermittent `0.00%` freeze confirmed on `v1.2.2` pre-fix (`task-747`)** caused by `pauseWhenHidden: true` / Chromium suspending `requestAnimationFrame` inside occluded `WorkerW` windows and uncaught `onFrame` exceptions halting scheduling.
   - **Fixed**: Passed `pauseWhenHidden={false}` from `WallpaperWindow.tsx` (still pauses for fullscreen games via `fsPaused`), added deadline-timer direct stepping in `createFrameScheduler` when `!pauseWhenHidden && document.hidden` (zero 240Hz polling), and wrapped `onFrame` in `try/catch`.
   - **WASAPI hardening**: Added 24-bit and 32-bit integer PCM decoding and gated ring-buffer decay behind 3 consecutive empty polls.
   - **Visual richness**: Upgraded aurora clouds, flowing horizon ribbons, bokeh motes, faster bass/mid-reactive starfield, concentric beat rings, and blank-interlude pulsing dots.

| Frame-to-Frame `WorkerW` Motion Diff (`1920×1080`, `constellation`) | `t0 → t3` | `t3 → t6` | `t0 → t6` |
|---|---:|---:|---:|
| `v1.2.1` (`task-702`) | `82.11%` (fade-in) | **`1.15%` (`avg=3.22`)** | `93.83%` |
| `v1.2.2` pre-anti-freeze (`task-747`) | **`0.00%` (frozen)** | **`0.00%` (frozen)** | **`0.00%` (frozen)** |
| **`v1.2.2` final (`task-771`)** | **`45.42%` (`avg=13.05`)** | **`64.41%` (`avg=14.14`)** | **`67.00%` (`avg=19.00`)** |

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
| LyricLive Unified Music Wallpaper (`1.2.2`) | **PASS (Synthetic Tests + `WorkerW` Motion Verified; Active Spotify Playback Pending)** | `23/23` Vitest (including 10 LyricLive engine tests: multi-line timeline, forward/backward seeking, pause freeze, live audio/beat response, all 8 modes with & without lyrics) + `13/13` Rust lib tests (including `PositionTracker`). Live `WorkerW` `PrintWindow` probe (`task-771`, synthetic audio + paused Spotify `Lucky` with 57 cached lines) verified **`64.41%` steady-state 3s pixel motion** (`t3→t6`), concentric expanding beat rings, drifting bokeh/starfield, and flowing ribbons. **Honestly unverified live**: Spotify remained **paused** during automated testing, so end-to-end line advancement during *actively playing* Spotify audio, real WASAPI Spotify onset response, and live screenshots of all 8 modes remain for interactive verification |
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
