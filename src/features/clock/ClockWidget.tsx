import React, { useEffect, useState } from 'react';
import type { AppSettings, ClockStyleId } from '@/types';

export const CLOCK_STYLES: Array<{ id: ClockStyleId; name: string }> = [
  { id: 'minimal', name: 'Minimal' },
  { id: 'editorial', name: 'Serif Editorial' },
  { id: 'flip', name: 'Split Flip' },
  { id: 'orbital', name: 'Orbital Ring' },
  { id: 'brutalist', name: 'Brutalist Mono' },
  { id: 'glass', name: 'Glass Pill' },
  { id: 'vertical', name: 'Vertical Stack' },
];

export const ClockWidget: React.FC<{
  settings: AppSettings['clock'];
  styleOverride?: ClockStyleId;
  scaleOverride?: number;
  preview?: boolean;
}> = ({ settings, styleOverride, scaleOverride, preview = false }) => {
  const [now, setNow] = useState(() => new Date());
  const styleId = styleOverride ?? settings.style;
  const scale = scaleOverride ?? (preview ? 0.56 : settings.scale);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), settings.showSeconds ? 1000 : 15000);
    return () => window.clearInterval(id);
  }, [settings.showSeconds]);

  const h24 = now.getHours();
  const h12 = h24 % 12 || 12;
  const hh = String(settings.use24Hour ? h24 : h12).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = settings.use24Hour ? '' : h24 >= 12 ? 'PM' : 'AM';
  const dateStr = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const color = settings.color || '#f8fafc';

  const glass: React.CSSProperties =
    settings.glassEffect && !preview
      ? {
          background: 'rgba(12, 16, 28, 0.42)',
          backdropFilter: 'blur(18px)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 18,
          padding: '12px 20px',
        }
      : {};

  const wrap: React.CSSProperties = {
    color,
    opacity: settings.opacity,
    transform: `scale(${scale})`,
    transformOrigin: preview ? 'center' : 'top left',
    fontFamily: settings.fontFamily,
    userSelect: 'none',
    display: 'inline-flex',
    flexDirection: 'column',
    alignItems: preview ? 'center' : 'flex-start',
    ...glass,
  };

  switch (styleId) {
    case 'editorial':
      return (
        <div style={{ ...wrap, fontFamily: 'Georgia, "Times New Roman", serif' }}>
          <div style={{ fontSize: 64, fontWeight: 400, lineHeight: 0.96, letterSpacing: '-0.03em' }}>
            {hh}:{mm}
            {settings.showSeconds && <span style={{ fontSize: 28, opacity: 0.65 }}>:{ss}</span>}
          </div>
          {settings.showDate && (
            <div style={{ fontSize: 13, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.72, marginTop: 6 }}>
              {dateStr} {ampm}
            </div>
          )}
        </div>
      );

    case 'flip':
      return (
        <div style={{ ...wrap, gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {[hh, mm].map((seg, i) => (
              <div
                key={i}
                style={{
                  position: 'relative',
                  background: 'linear-gradient(180deg, rgba(28,33,48,0.95) 0%, rgba(16,19,29,0.96) 50%, rgba(22,27,40,0.95) 51%, rgba(11,14,22,0.98) 100%)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 12,
                  padding: '8px 14px',
                  fontSize: 46,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                }}
              >
                {seg}
                <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, background: 'rgba(0,0,0,0.65)' }} />
              </div>
            ))}
          </div>
          {settings.showDate && (
            <div style={{ fontSize: 11.5, opacity: 0.7, letterSpacing: '0.08em' }}>
              {dateStr} {ampm}
            </div>
          )}
        </div>
      );

    case 'orbital': {
      const pct = (now.getMinutes() + now.getSeconds() / 60) / 60;
      const r = 48;
      const c = 2 * Math.PI * r;
      return (
        <div style={{ ...wrap, alignItems: 'center', position: 'relative' }}>
          <div style={{ position: 'relative', width: 112, height: 112, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width={112} height={112} style={{ transform: 'rotate(-90deg)' }}>
              <circle cx={56} cy={56} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={4} />
              <circle
                cx={56}
                cy={56}
                r={r}
                fill="none"
                stroke="currentColor"
                strokeWidth={4}
                strokeDasharray={c}
                strokeDashoffset={c * (1 - pct)}
                strokeLinecap="round"
              />
            </svg>
            <div style={{ position: 'absolute', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{hh}:{mm}</div>
              {settings.showDate && <div style={{ fontSize: 9.5, opacity: 0.65, marginTop: 2 }}>{dateStr}</div>}
            </div>
          </div>
        </div>
      );
    }

    case 'brutalist':
      return (
        <div style={{ ...wrap, fontFamily: 'var(--font-mono)' }}>
          <div style={{ fontSize: 52, fontWeight: 800, letterSpacing: '0.04em', lineHeight: 1 }}>
            {hh}.{mm}
          </div>
          <div style={{ height: 3, width: '100%', background: color, marginTop: 6, marginBottom: 6 }} />
          {settings.showDate && (
            <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', opacity: 0.78 }}>
              {dateStr} // {ampm || '24H'}
            </div>
          )}
        </div>
      );

    case 'glass':
      return (
        <div
          style={{
            ...wrap,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: 999,
            padding: '9px 18px',
            background: 'rgba(255,255,255,0.1)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        >
          <span style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {hh}:{mm}
          </span>
          {settings.showDate && (
            <span style={{ fontSize: 12, opacity: 0.78, paddingLeft: 10, borderLeft: '1px solid rgba(255,255,255,0.2)' }}>
              {dateStr}
            </span>
          )}
        </div>
      );

    case 'vertical':
      return (
        <div style={{ ...wrap, alignItems: 'center' }}>
          <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 0.88, letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums' }}>
            {hh}
          </div>
          <div style={{ fontSize: 64, fontWeight: 300, lineHeight: 0.92, letterSpacing: '-0.04em', opacity: 0.82, fontVariantNumeric: 'tabular-nums' }}>
            {mm}
          </div>
          {settings.showDate && (
            <div style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.68, marginTop: 8 }}>
              {dateStr}
            </div>
          )}
        </div>
      );

    case 'minimal':
    default:
      return (
        <div style={wrap}>
          <div style={{ fontSize: 58, fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
            {hh}:{mm}
            {settings.showSeconds && <span style={{ fontSize: 26, opacity: 0.55 }}>:{ss}</span>}
            {ampm && <span style={{ fontSize: 16, fontWeight: 500, opacity: 0.6, marginLeft: 8 }}>{ampm}</span>}
          </div>
          {settings.showDate && (
            <div style={{ fontSize: 13, opacity: 0.72, marginTop: 6 }}>{dateStr}</div>
          )}
        </div>
      );
  }
};
