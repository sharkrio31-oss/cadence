import React, { useEffect, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  Download,
  ExternalLink,
  FolderPlus,
  Globe,
  Heart,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import { applyThemePresetToSettings, THEME_PRESETS, type ThemePreset } from '@/features/themes/presets';
import { WallpaperCanvas } from '@/features/wallpaper/WallpaperCanvas';
import type { InstalledTheme, ThemeCatalogEntry, ThemeManifest } from '@/types';

export const ThemesPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'presets' | 'installed' | 'community'>('presets');
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewPreset, setPreviewPreset] = useState<ThemePreset | null>(null);
  const [installed, setInstalled] = useState<InstalledTheme[]>([]);
  const [catalogUrl, setCatalogUrl] = useState(settings.theme.catalogUrl || '');
  const [catalog, setCatalog] = useState<ThemeCatalogEntry[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadInstalled = async () => {
    try {
      const list = await ipc.listInstalledThemes();
      setInstalled(list);
    } catch (e) {
      console.warn('listInstalledThemes failed:', e);
    }
  };

  useEffect(() => {
    loadInstalled();
  }, []);

  const handleApplyPreset = async (preset: ThemePreset) => {
    await updateSettings((prev) => applyThemePresetToSettings(prev, preset));
    showToast(`Applied theme "${preset.name}"`, 'success');
  };

  const handleToggleFav = (id: string) => {
    updateSettings(
      (prev) => {
        const exists = prev.theme.favorites.includes(id);
        return {
          ...prev,
          theme: {
            ...prev.theme,
            favorites: exists
              ? prev.theme.favorites.filter((x) => x !== id)
              : [...prev.theme.favorites, id],
          },
        };
      },
      false,
    );
  };

  const handleImportPackage = async () => {
    if (!isTauri()) {
      showToast('Importing .cadencetheme requires the desktop app', 'error');
      return;
    }
    const picked = await open({
      multiple: false,
      filters: [{ name: 'Cadence Theme Package', extensions: ['cadencetheme', 'zip'] }],
    });
    if (!picked || Array.isArray(picked)) return;
    try {
      const res = await ipc.installThemeFile(picked);
      await loadInstalled();
      showToast(`Installed "${res.manifest.name}" v${res.manifest.version}`, 'success');
      setTab('installed');
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    }
  };

  const handleExportCurrent = async () => {
    if (!isTauri()) {
      showToast('Exporting .cadencetheme requires the desktop app', 'error');
      return;
    }
    const active = THEME_PRESETS.find((p) => p.id === settings.theme.activePresetId) ?? THEME_PRESETS[0];
    const outPath = await save({
      defaultPath: `${active.id}.cadencetheme`,
      filters: [{ name: 'Cadence Theme Package', extensions: ['cadencetheme'] }],
    });
    if (!outPath) return;
    const manifest: ThemeManifest = {
      schemaVersion: 1,
      id: `${active.id}-custom`,
      name: `${active.name} (Export)`,
      author: 'Local User',
      description: active.description,
      version: '1.0.0',
      category: active.category,
      tags: active.tags,
      license: 'MIT',
      checksums: {},
      minCadenceVersion: '1.1.0',
      compatibleFeatures: ['wallpaper', 'island', 'lyrics', 'desktop', 'clock', 'beatGlow'],
      recommendedFps: settings.wallpaper.fpsLimit,
      config: {
        theme: settings.theme,
        wallpaper: { activeId: settings.wallpaper.activeId, perScene: settings.wallpaper.perScene[settings.wallpaper.activeId] ?? null },
        island: { material: settings.island.material, accentColor: settings.island.accentColor, surfaceColor: settings.island.surfaceColor },
        lyrics: {
          style: settings.lyrics.style,
          backgroundMode: settings.lyrics.backgroundMode,
          fontFamily: settings.lyrics.fontFamily,
          customTextColor: settings.lyrics.customTextColor,
          customAccentColor: settings.lyrics.customAccentColor,
          useAlbumColors: settings.lyrics.useAlbumColors,
        },
        clock: { style: settings.clock.style, color: settings.clock.color, glassEffect: settings.clock.glassEffect },
        beatGlow: { style: settings.beatGlow.style, primaryColor: settings.beatGlow.primaryColor, secondaryColor: settings.beatGlow.secondaryColor },
      },
    };
    try {
      const size = await ipc.exportThemePackage(manifest, outPath);
      showToast(`Exported .cadencetheme (${Math.round(size / 1024)} KiB)`, 'success');
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    }
  };

  const handleFetchCatalog = async () => {
    const trimmed = catalogUrl.trim();
    if (!trimmed) {
      setCatalogError('Enter an HTTPS community catalog URL (JSON array of ThemeCatalogEntry).');
      return;
    }
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const entries = await ipc.fetchThemeCatalog(trimmed);
      setCatalog(entries);
      await updateSettings((p) => ({ ...p, theme: { ...p.theme, catalogUrl: trimmed } }), false);
      showToast(`Loaded ${entries.length} community themes`, 'success');
    } catch (e: any) {
      setCatalogError(String(e?.message || e));
    } finally {
      setLoadingCatalog(false);
    }
  };

  const categories = ['All', 'Featured', 'Trending', 'Favorites', 'Dark', 'Neon', 'Atmospheric', 'Minimal', 'Retro', 'Cosmic'];
  const filteredPresets = THEME_PRESETS.filter((p) => {
    if (category === 'Featured' && !p.featured) return false;
    if (category === 'Trending' && !p.trending) return false;
    if (category === 'Favorites' && !settings.theme.favorites.includes(p.id)) return false;
    if (!['All', 'Featured', 'Trending', 'Favorites'].includes(category) && p.category !== category) return false;
    if (search.trim() && !`${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Theme Ecosystem</h1>
          <p className="page-subtitle">
            12 original complete themes + secure declarative `.cadencetheme` package manager.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={handleExportCurrent}>
            <Package size={13} />
            <span>Export Current</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleImportPackage}>
            <FolderPlus size={13} />
            <span>Import .cadencetheme</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`btn btn-sm ${tab === 'presets' ? 'btn-primary' : ''}`} onClick={() => setTab('presets')}>
            <Sparkles size={13} />
            <span>Built-in Presets (12)</span>
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'installed' ? 'btn-primary' : ''}`} onClick={() => setTab('installed')}>
            <Package size={13} />
            <span>Installed ({installed.length})</span>
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'community' ? 'btn-primary' : ''}`} onClick={() => setTab('community')}>
            <Globe size={13} />
            <span>Community Sources</span>
          </button>
        </div>
        {tab === 'presets' && (
          <input
            type="search"
            placeholder="Search themes or tags…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
        )}
      </div>

      {tab === 'presets' && (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${category === cat ? 'btn-primary' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {filteredPresets.map((preset) => {
              const active = settings.theme.activePresetId === preset.id;
              const fav = settings.theme.favorites.includes(preset.id);
              const isHovered = hoveredId === preset.id;
              return (
                <div
                  key={preset.id}
                  className="card"
                  onMouseEnter={() => setHoveredId(preset.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  style={{
                    padding: 0,
                    overflow: 'hidden',
                    borderColor: active ? preset.ui.accent : undefined,
                  }}
                >
                  {/* Static snapshot when idle, live animated ONLY on hover (saves ~90% CPU!) */}
                  <div
                    style={{ height: 140, position: 'relative', background: preset.previewGradient, cursor: 'pointer' }}
                    onClick={() => setPreviewPreset(preset)}
                  >
                    <WallpaperCanvas
                      sceneId={preset.wallpaper.sceneId}
                      config={preset.wallpaper.config}
                      albumPalette={playback.track?.palette}
                      isPlaying
                      fpsLimit={24}
                      staticSnapshot={!isHovered}
                      perfId={`theme-preview:${preset.id}`}
                    />
                    <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 5 }}>
                      <span className="badge" style={{ background: 'rgba(6,8,14,0.72)', backdropFilter: 'blur(8px)', fontSize: 10 }}>
                        {preset.category}
                      </span>
                      <span className="badge" style={{ background: 'rgba(6,8,14,0.72)', backdropFilter: 'blur(8px)', fontSize: 10 }}>
                        {preset.recommendedFps} FPS
                      </span>
                    </div>
                    <button
                      type="button"
                      title="Toggle favorite"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFav(preset.id);
                      }}
                      style={{
                        position: 'absolute',
                        top: 9,
                        right: 9,
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: 'rgba(6,8,14,0.68)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Heart size={13} fill={fav ? '#fb7185' : 'none'} color={fav ? '#fb7185' : '#fff'} />
                    </button>
                  </div>

                  <div style={{ padding: '12px 14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{preset.name}</div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {[preset.ui.accent, preset.ui.accent2, preset.ui.bgBase].map((c, idx) => (
                          <span key={idx} style={{ width: 11, height: 11, borderRadius: '50%', background: c, border: '1px solid rgba(255,255,255,0.22)' }} />
                        ))}
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4, minHeight: 32, lineHeight: 1.4 }}>
                      {preset.description}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8, fontSize: 10, color: 'var(--text-secondary)' }}>
                      <span className="badge" style={{ fontSize: 9.5 }}>{preset.wallpaper.sceneId}</span>
                      <span className="badge" style={{ fontSize: 9.5 }}>{preset.lyrics.style}</span>
                      <span className="badge" style={{ fontSize: 9.5 }}>{preset.clock.style}</span>
                      <span className="badge" style={{ fontSize: 9.5 }}>{preset.desktop.playerMode}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 11 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                        style={{ flex: 1 }}
                        onClick={() => handleApplyPreset(preset)}
                      >
                        {active ? 'Active Theme' : 'Apply Theme'}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setPreviewPreset(preset)}>
                        Preview
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'installed' && (
        <div className="card">
          <div className="card-title">Installed `.cadencetheme` Packages</div>
          {installed.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '24px 0', textAlign: 'center' }}>
              No external themes installed yet. Import a `.cadencetheme` file or download from a community HTTPS catalog.
            </div>
          ) : (
            <div className="grid-auto">
              {installed.map((item) => (
                <div key={item.manifest.id} className="card" style={{ padding: 12 }}>
                  {item.previewPath && (
                    <img
                      src={isTauri() ? convertFileSrc(item.previewPath) : item.previewPath}
                      alt={item.manifest.name}
                      style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 10, marginBottom: 10 }}
                    />
                  )}
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{item.manifest.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    by {item.manifest.author} · v{item.manifest.version} · {item.manifest.license}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6 }}>
                    {item.manifest.description}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={async () => {
                        await ipc.uninstallTheme(item.manifest.id);
                        await loadInstalled();
                        showToast(`Removed "${item.manifest.name}"`, 'info');
                      }}
                    >
                      <Trash2 size={12} />
                      <span>Uninstall</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'community' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-title">
              <Globe size={15} color="var(--accent-3)" />
              <span>Community Catalog URL (HTTPS)</span>
              <span className="badge success" style={{ marginLeft: 'auto' }}>
                <ShieldCheck size={11} /> Zero Code Execution
              </span>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
              Connect any public HTTPS Cadence catalog JSON (e.g. hosted on GitHub Releases). Packages are validated for HTTPS origin, safe archive paths, file extensions (no JS/HTML/SVG/executables), size limits, and SHA-256 checksums before atomic install.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                style={{ flex: 1 }}
                placeholder="https://example.com/cadence-catalog.json"
                value={catalogUrl}
                onChange={(e) => setCatalogUrl(e.target.value)}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleFetchCatalog} disabled={loadingCatalog}>
                <RefreshCw size={13} />
                <span>{loadingCatalog ? 'Loading…' : 'Fetch Catalog'}</span>
              </button>
            </div>
            {catalogError && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#fca5a5' }}>{catalogError}</div>
            )}

            {catalog.length > 0 && (
              <div className="grid-auto" style={{ marginTop: 14 }}>
                {catalog.map((c) => (
                  <div key={c.id} className="card" style={{ padding: 12 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>{c.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {c.author} · v{c.version} · {c.license}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6 }}>{c.description}</div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ width: '100%', marginTop: 10 }}
                      disabled={busyId === c.id}
                      onClick={async () => {
                        setBusyId(c.id);
                        try {
                          await ipc.installThemeUrl(c.downloadUrl, c.sha256);
                          await loadInstalled();
                          showToast(`Installed "${c.name}"`, 'success');
                        } catch (e: any) {
                          showToast(String(e?.message || e), 'error');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      <Download size={12} />
                      <span>{busyId === c.id ? 'Installing…' : 'Install'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Honest Official Needle Reference */}
          <div className="card">
            <div className="card-title">External Reference — Needle (needlemac.com)</div>
            <p style={{ fontSize: 12.2, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 12 }}>
              Needle publicly documents 10+ live wallpapers and 90+ painted wallpapers for macOS, with no verified public theme-download API. Cadence does <strong>not</strong> scrape proprietary assets or bypass licensing — use official links below or import your own legitimately licensed `.cadencetheme` / local image/video wallpapers.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => isTauri() && openExternal('https://needlemac.com/')}
              >
                <ExternalLink size={13} />
                <span>needlemac.com</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => isTauri() && openExternal('https://needlemac.com/changelog.html')}
              >
                <ExternalLink size={13} />
                <span>Needle Changelog</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-size Preview Modal */}
      {previewPreset && (
        <div
          onClick={() => setPreviewPreset(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999,
            background: 'rgba(4, 6, 12, 0.8)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 28,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(760px, 100%)', padding: 0, overflow: 'hidden' }}
          >
            <div style={{ height: 320, position: 'relative' }}>
              <WallpaperCanvas
                sceneId={previewPreset.wallpaper.sceneId}
                config={previewPreset.wallpaper.config}
                albumPalette={playback.track?.palette}
                isPlaying
                fpsLimit={previewPreset.recommendedFps}
                perfId={`modal-preview:${previewPreset.id}`}
              />
            </div>
            <div style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{previewPreset.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {previewPreset.description}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button type="button" className="btn btn-sm" onClick={() => setPreviewPreset(null)}>Close</button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    await handleApplyPreset(previewPreset);
                    setPreviewPreset(null);
                  }}
                >
                  Apply Theme
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
