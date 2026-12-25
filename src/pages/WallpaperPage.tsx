import React, { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { convertFileSrc } from '@tauri-apps/api/core';
import { FolderPlus, Heart, Play, Square, Trash2 } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import { DEFAULT_SCENE_CONFIG, type WallpaperSceneConfig } from '@/types';
import { WALLPAPER_PALETTES, WALLPAPER_SCENES } from '@/features/wallpaper/registry';
import { WallpaperCanvas } from '@/features/wallpaper/WallpaperCanvas';
import { SettingRow, SliderField, Toggle } from '@/components/ui';

export const WallpaperPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const monitors = useAppStore((s) => s.monitors);
  const favorites = useAppStore((s) => s.wallpaperFavorites);
  const customWallpapers = useAppStore((s) => s.customWallpapers);
  const wallpaperStatus = useAppStore((s) => s.wallpaperStatus);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const refreshGallery = useAppStore((s) => s.refreshGallery);
  const showToast = useAppStore((s) => s.showToast);

  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [hoveredSceneId, setHoveredSceneId] = useState<string | null>(null);

  const wp = settings.wallpaper;
  const activeCfg: WallpaperSceneConfig = wp.perScene[wp.activeId] ?? DEFAULT_SCENE_CONFIG;

  const updateActiveSceneCfg = (patch: Partial<WallpaperSceneConfig>) => {
    updateSettings(
      (p) => ({
        ...p,
        wallpaper: {
          ...p.wallpaper,
          perScene: {
            ...p.wallpaper.perScene,
            [p.wallpaper.activeId]: {
              ...(p.wallpaper.perScene[p.wallpaper.activeId] ?? DEFAULT_SCENE_CONFIG),
              ...patch,
            },
          },
        },
      }),
      false,
    );
  };

  const handleImport = async () => {
    if (!isTauri()) {
      showToast('Import requires the desktop runtime', 'error');
      return;
    }
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Wallpaper Media', extensions: ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm'] }],
    });
    if (!selected || Array.isArray(selected)) return;
    const ext = selected.split('.').pop()?.toLowerCase() || '';
    const kind = ext === 'mp4' || ext === 'webm' ? 'video' : 'image';
    const name = selected.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Custom Wallpaper';
    await ipc.addCustomWallpaper(name, 'Custom', kind, selected);
    await refreshGallery();
    showToast(`Imported "${name}"`, 'success');
  };

  const categories = ['All', 'Favorites', 'Abstract', 'Nature', 'Cosmos', 'Music', 'Atmospheric', 'Custom'];

  const filteredScenes = WALLPAPER_SCENES.filter((s) => {
    if (category === 'Favorites' && !favorites.includes(s.id)) return false;
    if (category !== 'All' && category !== 'Favorites' && category !== s.category) return false;
    if (search.trim() && !`${s.name} ${s.description}`.toLowerCase().includes(search.toLowerCase())) {
      return false;
    }
    return true;
  });

  const filteredCustom =
    category === 'All' || category === 'Custom' || category === 'Favorites'
      ? customWallpapers.filter((c) => {
          if (category === 'Favorites' && !favorites.includes(c.id)) return false;
          if (search.trim() && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
          return true;
        })
      : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Live Wallpapers &amp; Gallery</h1>
          <p className="page-subtitle">
            10 original procedural scenes rendered safely behind desktop icons via Windows WorkerW.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`badge ${wp.enabled ? 'success' : ''}`}>
            Host: {wp.enabled ? wallpaperStatus : 'stopped'}
          </span>
          <button type="button" className="btn btn-sm" onClick={handleImport}>
            <FolderPlus size={13} />
            <span>Import Local</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${wp.enabled ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, enabled: !p.wallpaper.enabled } }))}
          >
            {wp.enabled ? <Square size={12} /> : <Play size={12} />}
            <span>{wp.enabled ? 'Stop Wallpaper' : 'Apply to Desktop'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
        <input
          type="search"
          placeholder="Search scenes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 200 }}
        />
      </div>

      {/* Procedural + Custom Gallery Grid */}
      <div className="grid-auto" style={{ marginBottom: 20 }}>
        {filteredScenes.map((scene) => {
          const active = wp.activeId === scene.id;
          const fav = favorites.includes(scene.id);
          const isHovered = hoveredSceneId === scene.id;
          return (
            <div
              key={scene.id}
              className="card"
              onMouseEnter={() => setHoveredSceneId(scene.id)}
              onMouseLeave={() => setHoveredSceneId(null)}
              style={{
                padding: 0,
                overflow: 'hidden',
                borderColor: active ? 'var(--accent)' : undefined,
              }}
            >
              <div style={{ height: 128, position: 'relative' }}>
                <WallpaperCanvas
                  sceneId={scene.id}
                  config={wp.perScene[scene.id] ?? DEFAULT_SCENE_CONFIG}
                  albumPalette={playback.track?.palette}
                  isPlaying={playback.track?.status === 'playing'}
                  fpsLimit={isHovered ? 30 : 20}
                  adaptiveQuality={wp.adaptiveQuality}
                  staticSnapshot={!isHovered && !active}
                  reducedMotion={settings.general.reducedMotion}
                  perfId={`gallery:${scene.id}`}
                />
                <button
                  type="button"
                  title="Toggle favorite"
                  onClick={async () => {
                    await ipc.toggleWallpaperFavorite(scene.id);
                    refreshGallery();
                  }}
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'rgba(6,8,14,0.65)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Heart size={13} fill={fav ? '#fb7185' : 'none'} color={fav ? '#fb7185' : '#e2e8f0'} />
                </button>
              </div>
              <div style={{ padding: '11px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{scene.name}</div>
                  <span className="badge" style={{ fontSize: 10 }}>{scene.category}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4, minHeight: 30 }}>
                  {scene.description}
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() =>
                    updateSettings((p) => ({
                      ...p,
                      wallpaper: { ...p.wallpaper, activeId: scene.id, enabled: true },
                    }))
                  }
                >
                  {active && wp.enabled ? 'Active on Desktop' : active ? 'Selected' : 'Apply Scene'}
                </button>
              </div>
            </div>
          );
        })}

        {filteredCustom.map((item) => {
          const active = wp.activeId === item.id;
          return (
            <div
              key={item.id}
              className="card"
              style={{
                padding: 0,
                overflow: 'hidden',
                borderColor: active ? 'var(--accent)' : undefined,
              }}
            >
              <div style={{ height: 128, position: 'relative', background: '#07090f' }}>
                {item.kind === 'image' ? (
                  <img
                    src={isTauri() ? convertFileSrc(item.filePath) : item.filePath}
                    alt={item.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <video
                    src={isTauri() ? convertFileSrc(item.filePath) : item.filePath}
                    muted
                    loop
                    autoPlay
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                )}
                <button
                  type="button"
                  title="Remove custom wallpaper"
                  onClick={async () => {
                    await ipc.removeCustomWallpaper(item.id);
                    refreshGallery();
                  }}
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'rgba(6,8,14,0.72)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Trash2 size={13} color="#fca5a5" />
                </button>
              </div>
              <div style={{ padding: '11px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{item.name}</div>
                  <span className="badge" style={{ fontSize: 10 }}>{item.kind}</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  style={{ width: '100%', marginTop: 10 }}
                  onClick={() =>
                    updateSettings((p) => ({
                      ...p,
                      wallpaper: { ...p.wallpaper, activeId: item.id, enabled: true },
                    }))
                  }
                >
                  {active && wp.enabled ? 'Active on Desktop' : 'Apply Wallpaper'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Per-Scene & Host Settings */}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">Active Scene Controls</div>
          <SettingRow label="Color Palette">
            <select
              value={activeCfg.palette}
              onChange={(e) => updateActiveSceneCfg({ palette: e.target.value as any })}
            >
              <option value="auto">Album-Derived</option>
              {Object.values(WALLPAPER_PALETTES).map((pal) => (
                <option key={pal.id} value={pal.id}>{pal.label}</option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Reaction Intensity">
            <SliderField
              value={activeCfg.reactionIntensity}
              min={0}
              max={1.5}
              step={0.05}
              display={`${Math.round(activeCfg.reactionIntensity * 100)}%`}
              onChange={(v) => updateActiveSceneCfg({ reactionIntensity: v })}
            />
          </SettingRow>
          <SettingRow label="Animation Speed">
            <SliderField
              value={activeCfg.animationSpeed}
              min={0.2}
              max={2.2}
              step={0.05}
              display={`${activeCfg.animationSpeed.toFixed(1)}x`}
              onChange={(v) => updateActiveSceneCfg({ animationSpeed: v })}
            />
          </SettingRow>
          <SettingRow label="Music Sensitivity">
            <SliderField
              value={activeCfg.musicSensitivity}
              min={0.2}
              max={2.0}
              step={0.05}
              display={`${activeCfg.musicSensitivity.toFixed(1)}x`}
              onChange={(v) => updateActiveSceneCfg({ musicSensitivity: v })}
            />
          </SettingRow>
          <SettingRow label="Brightness">
            <SliderField
              value={activeCfg.brightness}
              min={0.25}
              max={1.0}
              step={0.02}
              display={`${Math.round(activeCfg.brightness * 100)}%`}
              onChange={(v) => updateActiveSceneCfg({ brightness: v })}
            />
          </SettingRow>
        </div>

        <div className="card">
          <div className="card-title">Host &amp; Performance</div>
          <SettingRow label="Target Monitor">
            <select
              value={wp.monitorId ?? ''}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  wallpaper: { ...p.wallpaper, monitorId: e.target.value || null },
                }))
              }
            >
              <option value="">Primary Display</option>
              {monitors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.friendlyName} ({m.width}×{m.height})
                </option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Frame Rate Limit" description="30 FPS recommended for older CPUs & smooth idle power draw">
            <select
              value={wp.fpsLimit}
              onChange={(e) =>
                updateSettings(
                  (p) => ({ ...p, wallpaper: { ...p.wallpaper, fpsLimit: Number(e.target.value) as any } }),
                  false,
                )
              }
            >
              <option value={15}>15 FPS (Eco)</option>
              <option value={24}>24 FPS (Film)</option>
              <option value={30}>30 FPS (Low-Power)</option>
              <option value={60}>60 FPS (Balanced)</option>
              <option value={120}>120 FPS (Refresh-Aware)</option>
            </select>
          </SettingRow>
          <SettingRow
            label="Adaptive Quality Scaling"
            description="Lowers internal render resolution automatically if a frame exceeds budget"
          >
            <Toggle
              checked={wp.adaptiveQuality}
              onChange={(v) => updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, adaptiveQuality: v } }), false)}
            />
          </SettingRow>
          <SettingRow
            label="Pause on Fullscreen Apps"
            description="Automatically suspends animation during games and fullscreen video"
          >
            <Toggle
              checked={wp.pauseOnFullscreen}
              onChange={(v) => updateSettings((p) => ({ ...p, wallpaper: { ...p.wallpaper, pauseOnFullscreen: v } }), false)}
            />
          </SettingRow>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.5 }}>
            Asset Attribution: All 10 bundled scenes are original procedural Canvas2D algorithms authored for Cadence with zero external artwork.
          </div>
        </div>
      </div>
    </div>
  );
};
