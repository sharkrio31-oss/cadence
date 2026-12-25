# `.cadencetheme` Package Format Specification (Schema v1)

A `.cadencetheme` file is a standard **DEFLATE/STORE ZIP archive** containing strictly declarative theme data and safe media assets — **never** JavaScript, HTML, SVG, or native executables.

## Contents

```text
my-theme.cadencetheme
├── manifest.json          # Required schema v1 manifest
├── preview.png            # Optional preview image (.png/.jpg/.jpeg/.webp)
└── wallpaper.mp4          # Optional wallpaper image or video (.png/.jpg/.webp/.mp4/.webm)
```

## `manifest.json` Example

```json
{
  "schemaVersion": 1,
  "id": "midnight-glass",
  "name": "Midnight Glass",
  "author": "Cadence Studio",
  "description": "Obsidian glass surfaces with neon ocean horizon.",
  "version": "1.0.0",
  "previewImage": "preview.png",
  "wallpaperAsset": null,
  "category": "Dark",
  "tags": ["glass", "dark"],
  "license": "MIT",
  "licenseUrl": "https://opensource.org/licenses/MIT",
  "sourceUrl": "https://github.com/sharkrio31-oss/cadence",
  "checksums": {
    "preview.png": "<sha256-hex>"
  },
  "minCadenceVersion": "1.0.0",
  "compatibleFeatures": ["wallpaper", "island", "lyrics", "clock", "beatGlow"],
  "recommendedFps": 30,
  "config": {
    "theme": { "uiAccent": "#7c9dff", "uiAccent2": "#a78bfa" },
    "island": { "material": "glass" }
  }
}
```

## Security Limits

- **HTTPS only** for remote catalogs and package downloads.
- **Max package size:** `50 MiB` compressed, `120 MiB` uncompressed, `64` entries.
- **No path traversal:** Rejects `..`, leading `/`, `\`, drive letters (`:`), and non-UTF8 names.
- **Allowed file extensions:** `json`, `png`, `jpg`, `jpeg`, `webp`, `mp4`, `webm` only.
- **CRC32 + SHA-256 verification:** Every entry CRC32 is validated, and every asset listed in `manifest.checksums` must match its SHA-256 digest.
- **Atomic install/upgrade:** Extracts into a temporary staging folder before swapping into `%LOCALAPPDATA%\cadence\Cadence\data\themes\<id>`.
- **Zero code execution:** Themes are pure JSON + image/video data.

## External Sources & Needle

Community catalogs are JSON arrays of `ThemeCatalogEntry` objects served over HTTPS. For **Needle** (`https://needlemac.com/`), there is no verified public theme-download API; Cadence does **not** scrape or bypass licensing and only links to the official site/changelog while allowing legitimate user-provided imports.
