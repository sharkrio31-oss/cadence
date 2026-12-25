# Cadence 1.2 Performance Benchmarks

**Test System:** Windows 10 Pro 22H2 (build 19045.6466), Intel Core i7-3770 (4C/8T), 16 GB RAM, NVIDIA GeForce GTX 1660 (driver `32.0.16.2140`), `1920×1080 @ 240Hz` (96 DPI / 100%).

**Methodology:** Installed release binary (`Cadence_1.2.0_x64-setup.exe`, `x86_64-pc-windows-gnu`), 8–14s warmup followed by a **10s steady-state CPU/RAM sample** across `cadence.exe` and all matching `msedgewebview2.exe` child processes (user settings backed up and restored cleanly).

## Version Comparison

| Configuration | v1.0.0 | v1.1.0 | **v1.2.0** | Delta |
|---|---:|---:|---:|---|
| **1. Main Window Only** | — | — | Main `41.92 MiB` (`3.1%` of 1 core)<br>WV `6` procs, `336.18 MiB` (**`18.6%` of 1 core**) | Baseline (~`2.3%` total 8T CPU) |
| **2. Main + Island** | WV **`53.1%` core** (`1.594s/3s`) | WV **`29.7%` core** (`0.891s/3s`) | Main `34.52 MiB` (`1.7%` core)<br>WV `7` procs, `398.27 MiB` (**`26.7%` core**, `2.672s/10s`) | **-49.7% WebView2 CPU vs v1.0.0** |
| **3. Wallpaper (60fps) + BeatGlow** | — | — | Main `35.68 MiB` (`2.2%` core)<br>WV `7` procs, `418.45 MiB` (**`60.9%` core**, `6.094s/10s`) | ~`7.6%` total 8T CPU at 1080p60 |
| **4. All 4 Overlays Active (60fps)** | — | WV **`84.4%` core** (`3.375s/4s`), `515.78 MiB` | Main `36.44 MiB` (`3.8%` core)<br>WV `8` procs, `482.09 MiB` (**`63.7%` core**, `6.375s/10s`) | **-24.5% CPU & -33.7 MiB RAM vs v1.1.0** |

## WebView2 GPU Acceleration Check

Confirmed hardware GPU process active (no SwiftShader/software flags):
```text
msedgewebview2.exe --type=gpu-process --gpu-recent-crash-count=0 --noerrdialogs
  --user-data-dir="C:\Users\MY PC\AppData\Local\com.cadence.desktop\EBWebView"
  --webview-exe-name=cadence.exe
```

## Key Architectural Fixes in v1.2.0

1. **`createFrameScheduler` (`src/utils/frameScheduler.ts`):** Replaced continuous 240Hz `requestAnimationFrame` skip-loops with a deadline-based `setTimeout` + one-shot VSync `requestAnimationFrame` scheduler (at most 1 pending timer and 1 pending RAF per consumer). Zero drift, automatic `visibilitychange` suspend, dynamic FPS updates, and adaptive quality keyed off real `renderMs` / `actualFps` / `p95FrameMs`.
2. **`BeatGlowOverlay`:** Completely removed its RAF polling loop. Subscribes directly to `audioBus.subscribe()` with elapsed-time exponential smoothing, static `box-shadow` geometry, and GPU-composited `opacity` transitions (plus silence fade-to-zero and `reducedMotion` support).
3. **`AudioSpectrumCanvas`:** Moved onto `createFrameScheduler`, cached `CanvasGradient` across frames, and suspended when hidden.
4. **Hidden-tab guards & CSS:** Added `document.hidden` guards to `useAudioMetrics`, `usePlaybackClock`, and `WallpaperWindow` fullscreen polling; removed redundant `backdrop-filter: blur(18px)` on opaque `.card` surfaces.

## What Was Not Measured

- Full 60-second per-scene matrix for all 10 individual wallpaper scenes (10s steady-state samples were run for the 4 core configurations above to respect user desktop session time).
- Per-process Windows GPU engine `%` counters (hardware GPU process presence was verified via command line, not `PDH` 3D engine utilization percentages).
- Multi-monitor hot-plug and `125%` / `150%` / `200%` DPI scaling (machine has a single `1920×1080 @ 96 DPI` display).
- Long-running multi-hour soak test for memory leaks.
