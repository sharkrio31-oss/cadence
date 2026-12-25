import React from 'react';

export const Toggle: React.FC<{
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}> = ({ checked, onChange, disabled, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    className={`toggle ${checked ? 'on' : ''}`}
    onClick={() => onChange(!checked)}
  >
    <span className="toggle-thumb" />
  </button>
);

export const SettingRow: React.FC<{
  label: string;
  description?: string;
  children: React.ReactNode;
}> = ({ label, description, children }) => (
  <div className="setting-row">
    <div style={{ minWidth: 0, flex: 1 }}>
      <div className="setting-label">{label}</div>
      {description && <div className="setting-desc">{description}</div>}
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>{children}</div>
  </div>
);

export const SliderField: React.FC<{
  value: number;
  min: number;
  max: number;
  step?: number;
  width?: number;
  display?: string;
  onChange: (val: number) => void;
}> = ({ value, min, max, step = 0.01, width = 130, display, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
    <input
      type="range"
      className="cadence-slider"
      style={{ width }}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
    {display && (
      <span
        style={{
          fontSize: 11.5,
          color: 'var(--text-secondary)',
          minWidth: 38,
          textAlign: 'right',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {display}
      </span>
    )}
  </div>
);

export const ColorField: React.FC<{
  value: string;
  onChange: (hex: string) => void;
}> = ({ value, onChange }) => (
  <label
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 7,
      padding: '4px 8px',
      borderRadius: 8,
      border: '1px solid var(--border-subtle)',
      background: 'rgba(255,255,255,0.04)',
      cursor: 'pointer',
      fontSize: 12,
      fontFamily: 'var(--font-mono)',
    }}
  >
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: 18, height: 18, border: 'none', background: 'transparent', cursor: 'pointer' }}
    />
    <span>{value}</span>
  </label>
);

export const EqIndicator: React.FC<{ playing: boolean; color?: string }> = ({
  playing,
  color = 'var(--accent)',
}) => (
  <span className={`eq-bars ${playing ? '' : 'paused'}`} style={{ color }}>
    <span />
    <span />
    <span />
  </span>
);
