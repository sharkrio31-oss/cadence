import React, { useState } from 'react';
import {
  Download,
  Keyboard,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Tv2,
  Volume2,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { downloadTextFile, formatDurationLong } from '@/utils/format';
import { soundSynth } from '@/utils/soundSynth';
import { SettingRow, SliderField, Toggle } from '@/components/ui';
import { MichaelWidget } from '@/features/keyboard/MichaelWidget';
import { CLOCK_STYLES } from '@/features/clock/ClockWidget';
import type { KeyboardSoundProfile } from '@/types';

export const DiaryPage: React.FC = () => {
  const entries = useAppStore((s) => s.diaryEntries);
  const stats = useAppStore((s) => s.diaryStats);
  const refreshDiary = useAppStore((s) => s.refreshDiary);
  const showToast = useAppStore((s) => s.showToast);
  const [search, setSearch] = useState('');

  const maxDayMs = Math.max(1, ...(stats?.last7Days.map((d) => d.totalMs) ?? [1]));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Listening Diary</h1>
          <p className="page-subtitle">100% local SQLite listening history — never uploaded anywhere.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const csv = await ipc.exportDiaryCsv();
              downloadTextFile('cadence-diary.csv', csv, 'text/csv;charset=utf-8');
              showToast('Exported listening diary CSV', 'success');
            }}
          >
            <Download size={13} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const json = await ipc.exportDiaryJson();
              downloadTextFile('cadence-diary.json', json, 'application/json;charset=utf-8');
              showToast('Exported listening diary JSON', 'success');
            }}
          >
            <Download size={13} />
            <span>JSON</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={async () => {
              await ipc.clearDiary();
              refreshDiary(search);
              showToast('Cleared listening history', 'info');
            }}
          >
            <Trash2 size={13} />
            <span>Clear All</span>
          </button>
        </div>
      </div>

      {/* Stat Tiles */}
      <div className="grid-3" style={{ marginBottom: 18 }}>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total Plays</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>{stats?.totalPlays ?? 0}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Listening Time</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>
            {formatDurationLong(stats?.totalMs ?? 0)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Unique Tracks / Artists</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>
            {stats?.uniqueTracks ?? 0} <span style={{ fontSize: 16, color: 'var(--text-muted)' }}>/ {stats?.uniqueArtists ?? 0}</span>
          </div>
        </div>
      </div>

      {/* Weekly Recap Chart */}
      {stats && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="card-title">Last 7 Days Recap</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 112 }}>
            {stats.last7Days.map((d) => {
              const pct = Math.max(4, Math.round((d.totalMs / maxDayMs) * 100));
              return (
                <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: 6 }}>
                  <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{d.plays}</div>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 46,
                      height: `${pct}%`,
                      borderRadius: '8px 8px 4px 4px',
                      background: 'linear-gradient(to top, var(--accent), var(--accent-3))',
                      opacity: d.totalMs > 0 ? 1 : 0.25,
                    }}
                  />
                  <div style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>{d.date.slice(5)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Searchable History List */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>Recent History</div>
          <input
            type="search"
            placeholder="Filter by title, artist, album…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              refreshDiary(e.target.value);
            }}
            style={{ width: 240 }}
          />
        </div>
        {entries.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '20px 0', textAlign: 'center' }}>
            No listening history recorded yet. Play music for at least 5 seconds to record entries locally.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
            {entries.map((e) => (
              <div
                key={e.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.03)',
                  gap: 12,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {e.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {e.artist} · {e.sourceApp} · {new Date(e.startedAtMs).toLocaleString()}
                  </div>
                </div>
                <span className="badge">{Math.round(e.listenedMs / 1000)}s</span>
                <button
                  type="button"
                  title="Delete entry"
                  onClick={async () => {
                    await ipc.deleteDiaryEntry(e.id);
                    refreshDiary(search);
                  }}
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const SettingsExtrasPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const capabilities = useAppStore((s) => s.capabilities);
  const keyboardStats = useAppStore((s) => s.keyboardStats);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetSettings = useAppStore((s) => s.resetSettings);

  const kb = settings.keyboard;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Keyboard, Ambient &amp; Settings</h1>
          <p className="page-subtitle">
            Privacy-first keyboard companion, ambient screen, startup, and platform capabilities.
          </p>
        </div>
        <button type="button" className="btn btn-sm btn-danger" onClick={resetSettings}>
          <RotateCcw size={13} />
          <span>Reset Defaults</span>
        </button>
      </div>

      {/* Keyboard Sounds & Michael */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">
          <Keyboard size={15} color="var(--accent-2)" />
          <span>Keyboard Sounds &amp; Michael</span>
          <span className="badge success" style={{ marginLeft: 'auto' }}>Press-Count Only · No Keylogging</span>
        </div>
        <div className="grid-2">
          <div>
            <SettingRow
              label="Enable Global Key-Press Counter (Opt-In)"
              description="Only increments a counter & timestamp for WPM and sound playback. Never reads virtual key codes, typed text, or clipboard. Immediately unhooks when disabled."
            >
              <Toggle
                checked={kb.enabled}
                onChange={(v) => updateSettings((p) => ({ ...p, keyboard: { ...p.keyboard, enabled: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Sound Profile" description="Original Web Audio synthesized tactile profiles (zero third-party samples)">
              <select
                value={kb.soundProfile}
                onChange={(e) =>
                  updateSettings((p) => ({ ...p, keyboard: { ...p.keyboard, soundProfile: e.target.value as KeyboardSoundProfile } }), false)
                }
              >
                <option value="off">Off</option>
                <option value="office">Office (Soft Thock)</option>
                <option value="retro">Retro (Crisp Click)</option>
              </select>
              <button
                type="button"
                className="btn btn-sm"
                title="Preview sound"
                onClick={() => soundSynth.play(kb.soundProfile === 'off' ? 'office' : kb.soundProfile, kb.soundVolume)}
              >
                <Volume2 size={13} />
              </button>
            </SettingRow>
            <SettingRow label="Sound Volume">
              <SliderField
                value={kb.soundVolume}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(kb.soundVolume * 100)}%`}
                onChange={(v) => updateSettings((p) => ({ ...p, keyboard: { ...p.keyboard, soundVolume: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Show Michael on Desktop">
              <Toggle
                checked={kb.showMichael}
                onChange={(v) => updateSettings((p) => ({ ...p, keyboard: { ...p.keyboard, showMichael: v } }))}
              />
            </SettingRow>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 12, padding: 16, borderRadius: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
            <MichaelWidget stats={keyboardStats} enabled={kb.enabled} />
            <button type="button" className="btn btn-sm" onClick={() => ipc.resetKeyboardCount()}>
              Reset Counter
            </button>
          </div>
        </div>
      </div>

      {/* Ambient Lock-Screen Experience */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>
            <Tv2 size={15} color="var(--accent-3)" />
            <span>Ambient Full-Screen (Lock-Screen Alternative)</span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => ipc.setAmbientMode(true, settings.wallpaper.monitorId)}
          >
            Launch Ambient Mode
          </button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
          {capabilities?.lockScreenNote}
        </p>
        <div className="grid-2">
          <SettingRow label="Ambient Clock Style">
            <select
              value={settings.ambient.clockStyle}
              onChange={(e) => updateSettings((p) => ({ ...p, ambient: { ...p.ambient, clockStyle: e.target.value as any } }), false)}
            >
              {CLOCK_STYLES.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Show Lyrics in Ambient">
            <Toggle
              checked={settings.ambient.showLyrics}
              onChange={(v) => updateSettings((p) => ({ ...p, ambient: { ...p.ambient, showLyrics: v } }), false)}
            />
          </SettingRow>
        </div>
      </div>

      {/* General, Startup & Privacy */}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">General &amp; Startup</div>
          <SettingRow label="Start with Windows" description="Uses safe HKCU Run registry key (no administrator required)">
            <Toggle
              checked={settings.general.startWithWindows}
              onChange={(v) => updateSettings((p) => ({ ...p, general: { ...p.general, startWithWindows: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Reduced Motion Mode" description="Calms wallpapers and lowers animation FPS">
            <Toggle
              checked={settings.general.reducedMotion}
              onChange={(v) => updateSettings((p) => ({ ...p, general: { ...p.general, reducedMotion: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Record Local Listening Diary">
            <Toggle
              checked={settings.music.recordDiary}
              onChange={(v) => updateSettings((p) => ({ ...p, music: { ...p.music, recordDiary: v } }), false)}
            />
          </SettingRow>
        </div>

        <div className="card">
          <div className="card-title">
            <ShieldCheck size={15} color="var(--success)" />
            <span>Privacy &amp; System Info</span>
          </div>
          <div style={{ fontSize: 12.2, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
            <div><strong>OS:</strong> {capabilities?.osVersion || 'Detecting…'}</div>
            <div><strong>Media API:</strong> {capabilities?.mediaSessionsSupported ? 'GSMTC Active' : 'Unavailable'}</div>
            <div><strong>Audio Capture:</strong> In-memory WASAPI loopback only (zero recording/upload)</div>
            <div><strong>External APIs:</strong> LRCLIB (track metadata for lyrics) · MET Norway (weather when enabled)</div>
            <div><strong>Telemetry / Accounts:</strong> None. 100% local SQLite storage.</div>
          </div>
        </div>
      </div>
    </div>
  );
};
