import React, { useState } from 'react';
import { Download, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { usePlaybackClock } from '@/hooks/usePlaybackClock';
import { describeLyricsSyncMode, makeTrackKey } from '@/utils/lyricsSync';
import { LYRIC_STYLES } from '@/features/lyrics/styles';
import { LyricRenderer } from '@/features/lyrics/LyricRenderer';
import { ColorField, SettingRow, SliderField, Toggle } from '@/components/ui';
import type { LyricBackgroundMode, LyricsSearchCandidate } from '@/types';

export const LyricsPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const playback = useAppStore((s) => s.playback);
  const lyrics = useAppStore((s) => s.lyrics);
  const audio = useAppStore((s) => s.audio);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setLyrics = useAppStore((s) => s.setLyrics);
  const showToast = useAppStore((s) => s.showToast);

  const posMs = usePlaybackClock(playback.track, 85);
  const [searchQuery, setSearchQuery] = useState('');
  const [candidates, setCandidates] = useState<LyricsSearchCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  const ls = settings.lyrics;
  const track = playback.track;

  const handleSearch = async () => {
    const q = searchQuery.trim() || (track ? `${track.title} ${track.artist}` : '');
    if (!q) return;
    setSearching(true);
    try {
      const res = await ipc.searchLyrics(q);
      setCandidates(res);
      if (res.length === 0) showToast('No LRCLIB matches found', 'info');
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleApplyCandidate = async (c: LyricsSearchCandidate) => {
    const tk = lyrics?.trackKey || (track ? makeTrackKey(track) : `manual-${Date.now()}`);
    try {
      const updated = await ipc.applyLyricsCandidate(tk, c);
      setLyrics(updated);
      showToast(`Applied lyrics: ${c.trackName}`, 'success');
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    }
  };

  const handleImportLrc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const tk = lyrics?.trackKey || (track ? makeTrackKey(track) : `import-${Date.now()}`);
    try {
      const updated = await ipc.importLyricsLrc(tk, text);
      setLyrics(updated);
      showToast(`Imported ${file.name} (${describeLyricsSyncMode(updated)})`, 'success');
    } catch (err: any) {
      showToast(String(err?.message || err), 'error');
    }
    e.target.value = '';
  };

  const handleOffsetChange = async (offsetMs: number) => {
    if (!lyrics) return;
    setLyrics({ ...lyrics, offsetMs });
    await ipc.setLyricsOffset(lyrics.trackKey, offsetMs).catch(() => {});
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Lyrics Engine</h1>
          <p className="page-subtitle">
            Powered by LRCLIB with authentic word/line sync fidelity, 14 styles, and local SQLite caching.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`badge ${lyrics?.hasWordSync ? 'success' : 'accent'}`}>
            {describeLyricsSyncMode(lyrics)}
          </span>
          {track && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const res = await ipc.getLyrics(track.title, track.artist, track.album, track.durationMs, true);
                setLyrics(res);
                showToast('Refreshed lyrics from LRCLIB', 'info');
              }}
            >
              <RefreshCw size={13} />
              <span>Re-fetch</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Large Preview */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', height: 220, marginBottom: 18 }}>
        <LyricRenderer
          lyrics={lyrics}
          track={track}
          audio={audio}
          positionMs={posMs}
          settings={ls}
          previewMode={!lyrics || !lyrics.lines.length}
          reducedMotion={settings.general.reducedMotion}
        />
      </div>

      {/* Style Gallery (14 live previews) */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">Visualization Styles (14)</div>
        <div className="grid-auto">
          {LYRIC_STYLES.map((st) => {
            const active = ls.style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, style: st.id } }))}
                style={{
                  borderRadius: 12,
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                  background: active ? 'rgba(124,157,255,0.1)' : 'rgba(255,255,255,0.025)',
                  overflow: 'hidden',
                  textAlign: 'left',
                  padding: 0,
                  cursor: 'pointer',
                }}
              >
                <div style={{ height: 78, overflow: 'hidden' }}>
                  <LyricRenderer
                    lyrics={null}
                    track={track}
                    audio={audio}
                    positionMs={posMs}
                    settings={{ ...ls, backgroundMode: 'aura', fontSize: 22 }}
                    styleOverride={st.id}
                    previewMode
                    compact
                  />
                </div>
                <div style={{ padding: '8px 10px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{st.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{st.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 18 }}>
        {/* Customization */}
        <div className="card">
          <div className="card-title">Display &amp; Typography</div>
          <SettingRow label="Desktop Lyrics Overlay" description="Show lyrics as a floating overlay on your monitor">
            <Toggle
              checked={ls.overlayEnabled}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, overlayEnabled: v } }))}
            />
          </SettingRow>
          <SettingRow label="Show on Live Wallpaper" description="Render synced lyrics directly inside the live wallpaper host">
            <Toggle
              checked={ls.showOnWallpaper}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, showOnWallpaper: v } }))}
            />
          </SettingRow>
          <SettingRow label="Background Mode">
            <select
              value={ls.backgroundMode}
              onChange={(e) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, backgroundMode: e.target.value as LyricBackgroundMode } }))}
            >
              <option value="transparent">Transparent</option>
              <option value="black">Black</option>
              <option value="white">White</option>
              <option value="artwork">Album Artwork</option>
              <option value="aura">Album-Color Aura</option>
            </select>
          </SettingRow>
          <SettingRow label="Alignment">
            <select
              value={ls.alignment}
              onChange={(e) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, alignment: e.target.value as any } }))}
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </SettingRow>
          <SettingRow label="Font Family">
            <select
              value={ls.fontFamily}
              onChange={(e) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, fontFamily: e.target.value } }))}
            >
              <option value="Inter, Segoe UI Variable, system-ui, sans-serif">Modern Sans</option>
              <option value="Georgia, Cambria, serif">Editorial Serif</option>
              <option value="Cascadia Code, Consolas, monospace">Monospace</option>
              <option value="Impact, Arial Black, sans-serif">Display Bold</option>
            </select>
          </SettingRow>
          <SettingRow label="Font Size">
            <SliderField
              value={ls.fontSize}
              min={16}
              max={64}
              step={1}
              display={`${ls.fontSize}px`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, fontSize: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Font Weight">
            <SliderField
              value={ls.fontWeight}
              min={300}
              max={800}
              step={100}
              display={`${ls.fontWeight}`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, fontWeight: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Opacity">
            <SliderField
              value={ls.opacity}
              min={0.2}
              max={1}
              step={0.02}
              display={`${Math.round(ls.opacity * 100)}%`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, opacity: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Word / Line Spacing">
            <SliderField
              value={ls.wordSpacing}
              min={0}
              max={0.6}
              step={0.02}
              width={78}
              display={`W ${ls.wordSpacing.toFixed(2)}`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, wordSpacing: v } }), false)}
            />
            <SliderField
              value={ls.lineSpacing}
              min={1.0}
              max={2.2}
              step={0.05}
              width={78}
              display={`L ${ls.lineSpacing.toFixed(2)}`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, lineSpacing: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Animation Speed / Intensity">
            <SliderField
              value={ls.animationSpeed}
              min={0.4}
              max={2.0}
              step={0.1}
              width={78}
              display={`${ls.animationSpeed.toFixed(1)}×`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, animationSpeed: v } }), false)}
            />
            <SliderField
              value={ls.animationIntensity}
              min={0}
              max={1.4}
              step={0.05}
              width={78}
              display={`${Math.round(ls.animationIntensity * 100)}%`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, animationIntensity: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Use Album-Derived Colors">
            <Toggle
              checked={ls.useAlbumColors}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, useAlbumColors: v } }), false)}
            />
          </SettingRow>
          {!ls.useAlbumColors && (
            <SettingRow label="Custom Text / Accent">
              <ColorField
                value={ls.customTextColor}
                onChange={(hex) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, customTextColor: hex } }), false)}
              />
              <ColorField
                value={ls.customAccentColor}
                onChange={(hex) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, customAccentColor: hex } }), false)}
              />
            </SettingRow>
          )}
        </div>

        {/* Timing, Search, Import */}
        <div className="card">
          <div className="card-title">Sync, Offset &amp; LRCLIB Search</div>
          <SettingRow
            label="Approximate Line Sweep"
            description="Only animates words approximately when real word timestamps are missing"
          >
            <Toggle
              checked={ls.approximateWordMotion}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, approximateWordMotion: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Lyric Timing Offset" description="Shift lyrics earlier or later for the current track">
            <SliderField
              value={lyrics?.offsetMs ?? 0}
              min={-5000}
              max={5000}
              step={100}
              display={`${lyrics?.offsetMs ?? 0}ms`}
              onChange={handleOffsetChange}
            />
          </SettingRow>
          <SettingRow label="Vertical Position">
            <SliderField
              value={ls.positionY}
              min={15}
              max={88}
              step={1}
              display={`${ls.positionY}%`}
              onChange={(v) => updateSettings((p) => ({ ...p, lyrics: { ...p.lyrics, positionY: v } }), false)}
            />
          </SettingRow>

          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} />
              <span>Import .LRC / YAML</span>
              <input type="file" accept=".lrc,.txt,.yaml,.yml" onChange={handleImportLrc} style={{ display: 'none' }} />
            </label>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await ipc.clearLyricsCache();
                showToast('Cleared local LRCLIB cache', 'info');
              }}
            >
              <Trash2 size={13} />
              <span>Clear Cache</span>
            </button>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Manual LRCLIB Search</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="search"
                style={{ flex: 1 }}
                placeholder={track ? `${track.title} ${track.artist}` : 'Search song or artist…'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearch();
                }}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSearch} disabled={searching}>
                <Search size={13} />
                <span>{searching ? 'Searching…' : 'Search'}</span>
              </button>
            </div>

            {candidates.length > 0 && (
              <div style={{ marginTop: 10, maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {candidates.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.04)',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.trackName}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {c.artistName}
                        {c.hasWordSync ? ' · Word-synced' : c.hasSynced ? ' · Line-synced' : c.instrumental ? ' · Instrumental' : ' · Plain'}
                      </div>
                    </div>
                    <button type="button" className="btn btn-sm" onClick={() => handleApplyCandidate(c)}>
                      <Download size={12} />
                      <span>Use</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
