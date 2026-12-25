# Build & Development Guide

## Prerequisites

- Windows 10 (build 19044+) or Windows 11 x64
- Node.js 20+ and npm
- WebView2 Runtime (preinstalled on Windows 10/11)
- Rust stable toolchain (`x86_64-pc-windows-msvc` with VS C++ Build Tools, **or** `x86_64-pc-windows-gnu` with MinGW-w64 / WinLibs UCRT)

## Install Dependencies

```powershell
npm install
```

## Run Tests

```powershell
# Frontend unit tests (Vitest)
npm test

# Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml
```

## Development Mode

```powershell
npm run tauri dev
```

## Production Build & Windows NSIS Installer

```powershell
npm run build
npm run tauri build
```

The installer output is written to:
`src-tauri/target/release/bundle/nsis/Cadence_1.0.0_x64-setup.exe`
