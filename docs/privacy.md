# Privacy & Security

Cadence is designed around a local-first, zero-telemetry architecture.

- **No accounts required.**
- **No telemetry, analytics, crash reporting, or advertising.**
- **No audio recording or upload.** WASAPI loopback frames are analyzed strictly in memory for FFT/beat metrics and discarded immediately.
- **No listening history upload.** Listening Diary records remain exclusively inside your local SQLite database (`%LOCALAPPDATA%\cadence\Cadence\data\cadence.sqlite3`).
- **No keylogging.** The optional global keyboard hook (`WH_KEYBOARD_LL`) is disabled by default, immediately unhooks when toggled off, and **never dereferences `KBDLLHOOKSTRUCT`** — it only increments an atomic press counter and records timestamps for WPM estimation and tactile sound effects.
- **No credential storage.** Cadence never stores Spotify, Apple Music, or browser credentials.
- **No location leakage.** Weather is disabled by default; no coordinates or geolocation requests are sent while disabled.
- **No Explorer DLL injection.** Desktop wallpaper embedding uses standard `SetParent` onto `WorkerW` with clean restoration on shutdown.
- **Asset attribution:** All 10 bundled live wallpaper scenes, the Cadence icon, the Michael SVG companion, and both keyboard sound profiles (`Office`, `Retro`) are original procedural implementations created for Cadence.
