import React, { useEffect, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  Check,
  Download,
  FolderPlus,
  Globe,
  Package,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc, isTauri } from '@/services/ipc';
import type {
  InstalledVisualizer,
  LyricLiveSettings,
  VisualizerCatalogEntry,
  VisualizerManifest,
} from '@/types';
import { applyVisualizerManifest, BUILTIN_VISUALIZERS } from './builtinCatalog';

interface VisualizerBrowserProps {
  onPreview: (previewCfg: LyricLiveSettings) => void;
}

export const VisualizerBrowser: React.FC<VisualizerBrowserProps> = ({ onPreview }) => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);

  const [installed, setInstalled] = useState<InstalledVisualizer[]>([]);
  const [remoteCatalog, setRemoteCatalog] = useState<VisualizerCatalogEntry[]>([]);
  const [catalogUrl, setCatalogUrl] = useState(settings.lyricLive.visualizerCatalogUrl ?? '');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshInstalled = async () => {
    try {
      const list = await ipc.listInstalledVisualizers();
      setInstalled(list);
    } catch (e) {
      console.warn('listInstalledVisualizers failed:', e);
    }
  };

  useEffect(() => {
    refreshInstalled();
  }, []);

  const applyManifest = (manifest: VisualizerManifest) => {
    updateSettings(
      (p) => ({
        ...p,
        lyricLive: applyVisualizerManifest(p.lyricLive, manifest),
      }),
      false,
    );
    showToast(`Activated visualizer: ${manifest.name}`, 'success');
  };

  const handleImportFile = async () => {
    if (!isTauri()) {
      showToast('Package import requires desktop runtime', 'error');
      return;
    }
    setErrorMsg(null);
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Cadence Visualizer', extensions: ['cadencevisualizer', 'zip'] }],
    });
    if (!selected || Array.isArray(selected)) return;
    setBusyId('import');
    try {
      const res = await ipc.installVisualizerFile(selected);
      await refreshInstalled();
      showToast(`Installed "${res.manifest.name}" v${res.manifest.version}`, 'success');
    } catch (e: any) {
      const msg = String(e?.message || e);
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCurrent = async () => {
    if (!isTauri()) {
      showToast('Package export requires desktop runtime', 'error');
      return;
    }
    const ll = settings.lyricLive;
    const outPath = await save({
      defaultPath: `cadence-${ll.mode}-custom.cadencevisualizer`,
      filters: [{ name: 'Cadence Visualizer', extensions: ['cadencevisualizer'] }],
    });
    if (!outPath) return;
    const manifest: VisualizerManifest = {
      schemaVersion: 1,
      id: `custom-${ll.mode}-${Date.now().toString(36)}`,
      name: `Custom ${ll.mode.charAt(0).toUpperCase() + ll.mode.slice(1)}`,
      author: 'Local User',
      description: `Exported declarative ${ll.mode} visualizer profile.`,
      version: '1.0.0',
      baseMode: ll.mode,
      category: 'Custom',
      tags: [ll.mode, 'exported'],
      license: 'MIT',
      checksums: {},
      minCadenceVersion: '1.2.0',
      recommendedFps: ll.fpsLimit,
      config: {
        mode: ll.mode,
        backgroundScene: ll.backgroundScene,
        moodProfile: ll.moodProfile,
        animationIntensity: ll.animationIntensity,
        audioSensitivity: ll.audioSensitivity,
        environmentalIntensity: ll.environmentalIntensity,
        particleDensity: ll.particleDensity,
        wordTransitionSpeed: ll.wordTransitionSpeed,
        useAlbumColors: ll.useAlbumColors,
        customPrimaryColor: ll.customPrimaryColor,
        customAccentColor: ll.customAccentColor,
        customSecondaryColor: ll.customSecondaryColor,
        showArtworkCore: ll.showArtworkCore,
        showTrackInfo: ll.showTrackInfo,
      },
    };
    try {
      const bytes = await ipc.exportVisualizerPackage(manifest, outPath);
      showToast(`Exported package (${Math.round(bytes)} bytes)`, 'success');
    } catch (e: any) {
      const msg = String(e?.message || e);
      setErrorMsg(msg);
      showToast(msg, 'error');
    }
  };

  const handleFetchCatalog = async () => {
    const trimmed = catalogUrl.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setBusyId('catalog');
    try {
      const entries = await ipc.fetchVisualizerCatalog(trimmed);
      setRemoteCatalog(entries);
      updateSettings(
        (p) => ({ ...p, lyricLive: { ...p.lyricLive, visualizerCatalogUrl: trimmed } }),
        false,
      );
      showToast(`Loaded ${entries.length} remote visualizer(s)`, 'success');
    } catch (e: any) {
      const msg = String(e?.message || e);
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallRemote = async (entry: VisualizerCatalogEntry) => {
    setErrorMsg(null);
    setBusyId(entry.id);
    try {
      const res = await ipc.installVisualizerUrl(entry.downloadUrl, entry.sha256);
      await refreshInstalled();
      showToast(`Installed "${res.manifest.name}"`, 'success');
    } catch (e: any) {
      const msg = String(e?.message || e);
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (id: string, name: string) => {
    setBusyId(id);
    try {
      await ipc.uninstallVisualizer(id);
      await refreshInstalled();
      showToast(`Removed "${name}"`, 'info');
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const activeId = settings.lyricLive.activeVisualizerId;
  const installedIds = new Set(installed.map((v) => v.manifest.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Security & Import Header */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ShieldCheck size={18} color="var(--success)" />
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 650 }}>Safe Declarative `.cadencevisualizer` Format</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              ZIP + JSON manifest verified via SHA-256 &amp; CRC32. No downloaded JS, scripts, or native binaries are ever executed.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={handleImportFile} disabled={busyId === 'import'}>
            <FolderPlus size={13} />
            <span>{busyId === 'import' ? 'Installing…' : 'Install File'}</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportCurrent}>
            <Upload size={13} />
            <span>Export Current</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="card" style={{ borderColor: 'rgba(244,63,94,0.45)', background: 'rgba(244,63,94,0.08)', fontSize: 12.5, color: '#fecdd3' }}>
          <strong>Package Error:</strong> {errorMsg}
        </div>
      )}

      {/* Remote HTTPS Catalog */}
      <div className="card">
        <div className="card-title">
          <Globe size={15} color="var(--accent)" />
          <span>Remote Visualizer Catalog (HTTPS)</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="url"
            placeholder="https://example.com/cadence-visualizers.json"
            value={catalogUrl}
            onChange={(e) => setCatalogUrl(e.target.value)}
            style={{
              flex: 1,
              minWidth: 260,
              padding: '7px 11px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'rgba(0,0,0,0.28)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
            }}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={handleFetchCatalog}
            disabled={busyId === 'catalog' || !catalogUrl.trim()}
          >
            <RefreshCw size={13} />
            <span>{busyId === 'catalog' ? 'Fetching…' : 'Fetch Catalog'}</span>
          </button>
        </div>

        {remoteCatalog.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10, marginTop: 12 }}>
            {remoteCatalog.map((entry) => {
              const isInst = installedIds.has(entry.id);
              return (
                <div key={entry.id} className="card" style={{ padding: 12 }}>
                  <div style={{ fontWeight: 650, fontSize: 13 }}>{entry.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    by {entry.author} · v{entry.version} · {entry.baseMode} · ≥{entry.minCadenceVersion}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.4 }}>
                    {entry.description}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onPreview({
                          ...settings.lyricLive,
                          ...entry.config,
                          mode: entry.baseMode,
                        })
                      }
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busyId === entry.id || isInst}
                      onClick={() => handleInstallRemote(entry)}
                    >
                      <Download size={12} />
                      <span>{isInst ? 'Installed' : busyId === entry.id ? 'Installing…' : 'Install'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Installed Offline Packages */}
      {installed.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase' }}>
            Installed Offline ({installed.length})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {installed.map((item) => {
              const m = item.manifest;
              const isActive = activeId === m.id;
              return (
                <div
                  key={m.id}
                  className="card"
                  style={{
                    padding: 12,
                    borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 650, fontSize: 13 }}>{m.name}</span>
                    <span className="badge">{m.baseMode}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    by {m.author} · v{m.version} · {m.license} · {(item.sizeBytes / 1024).toFixed(1)} KiB
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.4 }}>
                    {m.description}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onPreview(applyVisualizerManifest(settings.lyricLive, m))}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isActive ? '' : 'btn-primary'}`}
                      onClick={() => applyManifest(m)}
                    >
                      {isActive ? <Check size={12} /> : <Package size={12} />}
                      <span>{isActive ? 'Active' : 'Use'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => handleUninstall(m.id, m.name)}
                      disabled={busyId === m.id}
                      title="Uninstall package"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Built-in Showcase Catalog */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase' }}>
          Built-in Visualizer Catalog ({BUILTIN_VISUALIZERS.length})
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
          {BUILTIN_VISUALIZERS.map((m) => {
            const isActive = activeId === m.id;
            return (
              <div
                key={m.id}
                className="card"
                style={{
                  padding: 12,
                  borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 650, fontSize: 13 }}>{m.name}</span>
                  <span className="badge">{m.category}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  by {m.author} · v{m.version} · {m.baseMode} · {m.recommendedFps ?? 60} FPS
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.4 }}>
                  {m.description}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onPreview(applyVisualizerManifest(settings.lyricLive, m))}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${isActive ? '' : 'btn-primary'}`}
                    onClick={() => applyManifest(m)}
                  >
                    {isActive ? <Check size={12} /> : null}
                    <span>{isActive ? 'Active' : 'Apply'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
