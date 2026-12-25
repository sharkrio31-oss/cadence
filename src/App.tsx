import React, { useEffect } from 'react';
import {
  Activity,
  BookOpen,
  Disc3,
  Gauge,
  LayoutGrid,
  Minus,
  MonitorPlay,
  Music2,
  Palette,
  Settings,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import { OverviewPage } from '@/pages/OverviewPage';
import { LyricsPage } from '@/pages/LyricsPage';
import { WallpaperPage } from '@/pages/WallpaperPage';
import { LyricLivePage } from '@/pages/LyricLivePage';
import { DesktopPage } from '@/pages/DesktopPage';
import { SystemPage } from '@/pages/SystemPage';
import { DiaryPage, SettingsExtrasPage } from '@/pages/ExtrasPage';
import { ThemesPage } from '@/pages/ThemesPage';
import { DiagnosticsPage } from '@/pages/DiagnosticsPage';
import { IslandWindow } from '@/features/island/IslandWindow';
import { DesktopOverlayWindow } from '@/windows/DesktopOverlayWindow';
import { WallpaperWindow } from '@/windows/WallpaperWindow';
import { BeatGlowWindow } from '@/windows/BeatGlowWindow';
import { AmbientWindow } from '@/windows/AmbientWindow';

function getWindowView(): string {
  if (typeof window === 'undefined') return 'main';
  return (window as any).__CADENCE_VIEW__ || 'main';
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'themes', label: 'Theme Gallery', icon: Palette },
  { id: 'lyrics', label: 'Lyrics Engine', icon: Music2 },
  { id: 'lyric-live', label: 'LyricLive', icon: Sparkles },
  { id: 'wallpapers', label: 'Live Wallpapers', icon: MonitorPlay },
  { id: 'desktop', label: 'Island & Desktop', icon: Disc3 },
  { id: 'system', label: 'Audio & System', icon: Activity },
  { id: 'diary', label: 'Listening Diary', icon: BookOpen },
  { id: 'diagnostics', label: 'Diagnostics', icon: Gauge },
  { id: 'settings', label: 'Extras & Settings', icon: Settings },
];

export const App: React.FC = () => {
  const view = getWindowView();
  const isMain = view === 'main';
  const init = useAppStore((s) => s.init);
  const activeNav = useAppStore((s) => s.activeNav);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const toast = useAppStore((s) => s.toast);
  const track = useAppStore((s) => s.playback.track);

  useEffect(() => {
    const onErr = (ev: ErrorEvent) => {
      ipc.diagLog(`JS_ERR:${view}`, `${ev.message} @ ${ev.filename}:${ev.lineno}:${ev.colno}`);
    };
    const onRej = (ev: PromiseRejectionEvent) => {
      ipc.diagLog(`JS_REJ:${view}`, String(ev.reason));
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    ipc.diagLog(`VIEW_BOOT:${view}`, `href=${window.location.href} hidden=${document.hidden} vis=${document.visibilityState}`);

    if (isMain) {
      document.body.classList.add('mode-main');
    } else {
      document.body.classList.remove('mode-main');
    }
    let cleanup: (() => void) | undefined;
    init(isMain).then((fn) => {
      cleanup = fn;
    });
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
      cleanup?.();
    };
  }, [isMain, view]);

  // Dedicated secondary WebView2 windows
  if (view === 'island') return <IslandWindow />;
  if (view === 'desktop-overlay') return <DesktopOverlayWindow />;
  if (view === 'wallpaper') return <WallpaperWindow />;
  if (view === 'beat-glow') return <BeatGlowWindow />;
  if (view === 'ambient') return <AmbientWindow />;

  const renderPage = () => {
    switch (activeNav) {
      case 'themes':
        return <ThemesPage />;
      case 'lyrics':
        return <LyricsPage />;
      case 'lyric-live':
        return <LyricLivePage />;
      case 'wallpapers':
        return <WallpaperPage />;
      case 'desktop':
        return <DesktopPage />;
      case 'system':
        return <SystemPage />;
      case 'diary':
        return <DiaryPage />;
      case 'diagnostics':
        return <DiagnosticsPage />;
      case 'settings':
        return <SettingsExtrasPage />;
      case 'overview':
      default:
        return <OverviewPage />;
    }
  };

  return (
    <div className="app-shell">
      {/* Custom Frameless Titlebar */}
      <header className="titlebar" data-tauri-drag-region>
        <div className="titlebar-brand" data-tauri-drag-region>
          <span className="titlebar-dot" />
          <span>Cadence</span>
          <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: 11.5 }}>
            Music Desktop Companion
          </span>
        </div>
        <div className="titlebar-controls">
          <button
            type="button"
            className="titlebar-btn"
            title="Minimize"
            onClick={() => isTauri() && getCurrentWindow().minimize()}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="titlebar-btn"
            title="Maximize / Restore"
            onClick={() => isTauri() && getCurrentWindow().toggleMaximize()}
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            className="titlebar-btn danger"
            title="Hide to System Tray"
            onClick={() => ipc.hideMainWindow()}
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="sidebar">
          <div className="sidebar-section-label">Workspace</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeNav === item.id ? 'active' : ''}`}
                onClick={() => setActiveNav(item.id)}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div style={{ flex: 1 }} />

          {/* Compact sidebar now-playing indicator */}
          <div
            style={{
              padding: 10,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 9,
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                overflow: 'hidden',
                flexShrink: 0,
                background: track?.palette.dominant || 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {track?.artworkDataUrl ? (
                <img src={track.artworkDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <Disc3 size={16} color="#fff" />
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {track?.title || 'Standby'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {track?.artist || 'No media'}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="nav-item"
            style={{ marginTop: 6, color: 'var(--text-muted)', fontSize: 12 }}
            onClick={() => ipc.quitApp()}
          >
            <X size={14} />
            <span>Quit Cadence</span>
          </button>
        </aside>

        <main className="main-content">{renderPage()}</main>
      </div>

      {toast && <div className={`toast ${toast.kind}`}>{toast.message}</div>}
    </div>
  );
};
export default App;
