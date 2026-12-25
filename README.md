# Cadence — Windows Music Desktop Companion

Cadence is a clean-room Windows desktop music companion built with **Tauri 2**, **Rust**, **React**, **TypeScript**, and **Vite**.

It integrates directly with native Windows APIs for system-wide media detection, live audio-reactive rendering, desktop icon-behind live wallpapers, per-app volume mixing, display brightness, Bluetooth audio status, and local SQLite persistence.

## Highlights

- **Music Detection Engine (`GSMTC`)**: Event-driven Windows media session manager supporting Spotify, Apple Music, browsers, VLC, and more — with artwork extraction, album-derived color palettes, transport controls, seeking, and multi-session switching.
- **Live Lyrics Engine (`LRCLIB`)**: Synced LRC, genuine enhanced word-level timing (`<mm:ss.xx>word`), Lyricsfile YAML word timestamps, plain fallback, instrumental detection, manual timing offset, manual search, `.lrc`/`.yaml` import, and SQLite caching.
- **14 Lyric Visualization Styles**: Lines, Big Words, Lens, Stars, Terminal, Chrome, Fly-Through, Tunnel, Spiral, Globe, Zoom, Waveform, Collage, and Wave across 5 background modes.
- **Floating Island / Top Player**: Compact pill expanding into a multi-page control card (Now Playing, Weather, Connected Headphones, Per-App Volume, Display Brightness).
- **Desktop Player Presentations**: Turntable, Sleeve, and Aura modes with scale, position, and opacity controls.
- **Live Wallpaper Engine & Gallery**: Safe Windows `WorkerW` embedding (with `HWND_BOTTOM` fallback) featuring 10 original procedural scenes, favorites, search, local image/video import, FPS caps, and automatic fullscreen pause.
- **Audio-Reactive Engine (`WASAPI Loopback`)**: In-memory Hann-windowed FFT, RMS, bass/mid/high energy, adaptive beat detection, smoothing, and synthetic 120 BPM test mode.
- **Beat Glow**: Per-monitor click-through glowing perimeter with soft flash limiting.
- **Windows Integrations**: Per-application Core Audio volume/mute, capability-gated DDC/CI display brightness, multi-monitor DPI support, Bluetooth battery readout (when exposed by Windows), and MET Norway weather forecasts.
- **Extras**: 7 original clock styles, opt-in press-count-only keyboard sounds (`Office` / `Retro`) & Michael typing companion, local Listening Diary (7-day recap, search, JSON/CSV export), and an in-session Ambient Full-Screen experience.

## Privacy

- Zero accounts, zero telemetry, zero analytics.
- Captured loopback audio is analyzed strictly in memory and discarded immediately.
- Optional keyboard hook (`WH_KEYBOARD_LL`) only counts key presses and timestamps; it never reads virtual key codes, characters, or clipboard contents.
- Weather is disabled by default; no location data is transmitted while disabled.

## Development

See [docs/build-guide.md](docs/build-guide.md), [docs/architecture.md](docs/architecture.md), [docs/feature-status.md](docs/feature-status.md), [docs/api-integrations.md](docs/api-integrations.md), and [docs/privacy.md](docs/privacy.md).

```powershell
npm install
npm test
npm run build
npm run tauri dev
```
