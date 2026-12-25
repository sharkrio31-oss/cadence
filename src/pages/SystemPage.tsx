import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Cloud,
  Headphones,
  MapPin,
  Monitor,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { ipc } from '@/services/ipc';
import { formatTemp, weatherLabel } from '@/utils/format';
import { SettingRow, SliderField, Toggle } from '@/components/ui';
import type { CitySearchResult } from '@/types';

export const SystemPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const audio = useAppStore((s) => s.audio);
  const audioSessions = useAppStore((s) => s.audioSessions);
  const monitors = useAppStore((s) => s.monitors);
  const bluetoothDevices = useAppStore((s) => s.bluetoothDevices);
  const weather = useAppStore((s) => s.weather);
  const weatherError = useAppStore((s) => s.weatherError);
  const capabilities = useAppStore((s) => s.capabilities);

  const updateSettings = useAppStore((s) => s.updateSettings);
  const refreshAudioSessions = useAppStore((s) => s.refreshAudioSessions);
  const refreshMonitors = useAppStore((s) => s.refreshMonitors);
  const refreshBluetooth = useAppStore((s) => s.refreshBluetooth);
  const refreshWeather = useAppStore((s) => s.refreshWeather);
  const showToast = useAppStore((s) => s.showToast);

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);

  useEffect(() => {
    refreshAudioSessions();
    refreshMonitors();
    refreshBluetooth();
    if (settings.weather.enabled) refreshWeather(false);
  }, []);

  const searchCity = async () => {
    if (cityQuery.trim().length < 2) return;
    try {
      const res = await ipc.searchWeatherCity(cityQuery);
      setCityResults(res);
    } catch (e: any) {
      showToast(String(e?.message || e), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Audio, Displays &amp; System</h1>
          <p className="page-subtitle">
            Native Windows WASAPI loopback, Core Audio per-app mixer, DDC/CI brightness, Bluetooth battery, and MET Norway weather.
          </p>
        </div>
      </div>

      {/* Audio-Reactive Engine */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-title">
          <Activity size={15} color="var(--accent)" />
          <span>Audio-Reactive Engine (WASAPI Loopback)</span>
          <span className={`badge ${audio.isSynthetic ? 'warning' : audio.active ? 'success' : ''}`} style={{ marginLeft: 'auto' }}>
            {audio.isSynthetic ? 'Synthetic Signal' : audio.active ? 'Loopback Live' : 'Idle'}
          </span>
        </div>

        <div className="grid-2">
          <div>
            <SettingRow
              label="Enable Audio Analysis"
              description="Processes system output in memory only — never saves or transmits audio"
            >
              <Toggle
                checked={settings.audio.enabled}
                onChange={(v) => updateSettings((p) => ({ ...p, audio: { ...p.audio, enabled: v } }), false)}
              />
            </SettingRow>
            <SettingRow
              label="Synthetic Test Mode"
              description="Generates a 120 BPM test signal for previewing visuals without music"
            >
              <Toggle
                checked={settings.audio.syntheticMode}
                onChange={(v) => updateSettings((p) => ({ ...p, audio: { ...p.audio, syntheticMode: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Sensitivity">
              <SliderField
                value={settings.audio.sensitivity}
                min={0.3}
                max={2.2}
                step={0.05}
                display={`${settings.audio.sensitivity.toFixed(2)}×`}
                onChange={(v) => updateSettings((p) => ({ ...p, audio: { ...p.audio, sensitivity: v } }), false)}
              />
            </SettingRow>
            <SettingRow label="Attack / Release">
              <SliderField
                value={settings.audio.attack}
                min={0.1}
                max={0.95}
                step={0.05}
                width={80}
                display={`A ${settings.audio.attack.toFixed(1)}`}
                onChange={(v) => updateSettings((p) => ({ ...p, audio: { ...p.audio, attack: v } }), false)}
              />
              <SliderField
                value={settings.audio.release}
                min={0.05}
                max={0.5}
                step={0.02}
                width={80}
                display={`R ${settings.audio.release.toFixed(2)}`}
                onChange={(v) => updateSettings((p) => ({ ...p, audio: { ...p.audio, release: v } }), false)}
              />
            </SettingRow>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 108, padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
              {audio.spectrum.map((v, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: `${Math.max(5, Math.round(v * 100))}%`,
                    borderRadius: 4,
                    background: 'linear-gradient(to top, var(--accent), var(--accent-3))',
                    transition: 'height 65ms linear',
                  }}
                />
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center', fontSize: 11.5 }}>
              {[
                { label: 'RMS', val: audio.rms },
                { label: 'Bass', val: audio.bass },
                { label: 'Mid', val: audio.mid },
                { label: 'High', val: audio.high },
              ].map((m) => (
                <div key={m.label} style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.04)' }}>
                  <div style={{ color: 'var(--text-muted)', fontSize: 10 }}>{m.label}</div>
                  <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{Math.round(m.val * 100)}%</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 18 }}>
        {/* Per-App Volume Mixer */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Volume2 size={15} color="var(--success)" />
              <span>Per-Application Volume</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={refreshAudioSessions}>
              <RefreshCw size={12} />
            </button>
          </div>

          {audioSessions.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '16px 0' }}>
              No active Windows audio sessions detected.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {audioSessions.map((s) => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.035)' }}>
                  <button
                    type="button"
                    onClick={async () => {
                      await ipc.setAudioSessionMute(s.id, !s.muted);
                      refreshAudioSessions();
                    }}
                    style={{ color: s.muted ? 'var(--danger)' : 'var(--text-secondary)' }}
                  >
                    {s.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <div style={{ width: 130, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {s.state === 'active' ? 'Active' : 'Idle'} · PID {s.pid}
                    </div>
                  </div>
                  <input
                    type="range"
                    className="cadence-slider"
                    style={{ flex: 1 }}
                    min={0}
                    max={1}
                    step={0.02}
                    value={s.volume}
                    onChange={async (e) => {
                      const val = parseFloat(e.target.value);
                      await ipc.setAudioSessionVolume(s.id, val);
                      refreshAudioSessions();
                    }}
                  />
                  <span style={{ fontSize: 11.5, width: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--text-secondary)' }}>
                    {Math.round(s.volume * 100)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Displays & Brightness */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Monitor size={15} color="var(--accent-3)" />
              <span>Displays &amp; Brightness</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={refreshMonitors}>
              <RefreshCw size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {monitors.map((m) => (
              <div key={m.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {m.friendlyName} {m.isPrimary ? '· Primary' : ''}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {m.width}×{m.height} · Scale {Math.round(m.scaleFactor * 100)}% · ({m.x}, {m.y})
                    </div>
                  </div>
                  <span className={`badge ${m.brightnessSupported ? 'success' : ''}`}>
                    {m.brightnessSupported ? `DDC/CI ${m.brightness ?? 0}%` : 'No DDC/CI'}
                  </span>
                </div>
                {m.brightnessSupported ? (
                  <input
                    type="range"
                    className="cadence-slider"
                    style={{ width: '100%' }}
                    min={0}
                    max={100}
                    value={m.brightness ?? 50}
                    onChange={async (e) => {
                      const val = parseInt(e.target.value, 10);
                      try {
                        await ipc.setMonitorBrightness(m.id, val);
                        refreshMonitors();
                      } catch (err: any) {
                        showToast(String(err?.message || err), 'error');
                      }
                    }}
                  />
                ) : (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Hardware brightness unavailable on this display (no unsupported commands issued).
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Bluetooth Devices */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Bluetooth size={15} color="var(--accent)" />
              <span>Bluetooth &amp; Headphones</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={refreshBluetooth}>
              <RefreshCw size={12} />
            </button>
          </div>
          {bluetoothDevices.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '10px 0' }}>
              No Bluetooth audio devices detected. {capabilities?.bluetoothNote}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {bluetoothDevices.map((d) => (
                <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 11px', borderRadius: 10, background: 'rgba(255,255,255,0.035)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <Headphones size={16} color="var(--accent)" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{d.name}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        {d.batteryAvailable ? `Battery exposed by Windows` : d.batteryNote || 'Battery unavailable'}
                      </div>
                    </div>
                  </div>
                  <span className={`badge ${d.batteryAvailable ? 'success' : ''}`}>
                    {d.batteryAvailable ? `${d.batteryPercent}%` : 'N/A'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Weather (MET Norway) */}
        <div className="card">
          <div className="card-title">
            <Cloud size={15} color="var(--accent-3)" />
            <span>Weather (MET Norway)</span>
          </div>
          <SettingRow
            label="Enable Weather Service"
            description="No location data is transmitted while disabled"
          >
            <Toggle
              checked={settings.weather.enabled}
              onChange={(v) => updateSettings((p) => ({ ...p, weather: { ...p.weather, enabled: v } }), false)}
            />
          </SettingRow>
          <SettingRow label="Temperature Unit">
            <select
              value={settings.weather.unit}
              onChange={(e) => updateSettings((p) => ({ ...p, weather: { ...p.weather, unit: e.target.value as 'C' | 'F' } }), false)}
            >
              <option value="C">Celsius (°C)</option>
              <option value="F">Fahrenheit (°F)</option>
            </select>
          </SettingRow>

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              type="search"
              style={{ flex: 1 }}
              placeholder="Search city…"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') searchCity();
              }}
            />
            <button type="button" className="btn btn-sm" onClick={searchCity}>
              <Search size={13} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title="Use approximate IP geolocation (opt-in)"
              onClick={async () => {
                try {
                  const loc = await ipc.detectApproximateLocation();
                  await updateSettings(
                    (p) => ({
                      ...p,
                      weather: {
                        ...p.weather,
                        enabled: true,
                        allowApproxLocation: true,
                        locationName: loc.name,
                        latitude: loc.latitude,
                        longitude: loc.longitude,
                      },
                    }),
                    false,
                  );
                  refreshWeather(true);
                  showToast(`Location set to ${loc.name}`, 'success');
                } catch (e: any) {
                  showToast(String(e?.message || e), 'error');
                }
              }}
            >
              <MapPin size={13} />
            </button>
          </div>

          {cityResults.length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {cityResults.map((c, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={async () => {
                    setCityResults([]);
                    await updateSettings(
                      (p) => ({
                        ...p,
                        weather: {
                          ...p.weather,
                          enabled: true,
                          locationName: c.name,
                          latitude: c.latitude,
                          longitude: c.longitude,
                        },
                      }),
                      false,
                    );
                    refreshWeather(true);
                  }}
                >
                  <span>{c.name}{c.admin1 ? `, ${c.admin1}` : ''}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{c.country}</span>
                </button>
              ))}
            </div>
          )}

          {weatherError && (
            <div style={{ marginTop: 10, fontSize: 11.5, color: '#fca5a5' }}>{weatherError}</div>
          )}

          {weather && settings.weather.enabled && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{weather.locationName}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {weatherLabel(weather.currentSymbol)} {weather.fromCache ? '· cached' : ''}
                  </div>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>
                  {formatTemp(weather.currentTempC, settings.weather.unit)}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                {weather.hours.slice(0, 6).map((h, i) => (
                  <div key={i} style={{ padding: '6px 4px', borderRadius: 9, background: 'rgba(255,255,255,0.04)', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{new Date(h.timeIso).getHours()}:00</div>
                    <div style={{ fontSize: 12, fontWeight: 600, marginTop: 3 }}>{formatTemp(h.temperatureC, settings.weather.unit)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
