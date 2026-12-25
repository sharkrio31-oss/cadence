import React, { useEffect, useState } from 'react';
import type { KeyboardTickEvent } from '@/types';

/**
 * Michael — a lightweight animated typing companion.
 * Only displays aggregate press count & WPM from the privacy-first counter hook.
 */
export const MichaelWidget: React.FC<{
  stats: KeyboardTickEvent;
  enabled: boolean;
  compact?: boolean;
}> = ({ stats, enabled, compact = false }) => {
  const [bounce, setBounce] = useState(false);

  useEffect(() => {
    if (stats.count === 0) return;
    setBounce(true);
    const t = window.setTimeout(() => setBounce(false), 110);
    return () => window.clearTimeout(t);
  }, [stats.count]);

  const mood = !enabled ? 'sleeping' : stats.wpm >= 75 ? 'hyper' : stats.wpm >= 30 ? 'happy' : 'chill';

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: compact ? '6px 10px' : '8px 14px',
        borderRadius: 16,
        background: 'rgba(13, 17, 28, 0.82)',
        border: '1px solid rgba(255,255,255,0.12)',
        backdropFilter: 'blur(16px)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.4)',
      }}
    >
      {/* Original minimalist SVG mascot "Michael" */}
      <svg
        width={compact ? 30 : 38}
        height={compact ? 30 : 38}
        viewBox="0 0 40 40"
        style={{
          transform: bounce ? 'translateY(-3px) scale(1.06)' : 'translateY(0) scale(1)',
          transition: 'transform 100ms ease-out',
        }}
      >
        <defs>
          <linearGradient id="michael-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={mood === 'hyper' ? '#f472b6' : '#7c9dff'} />
            <stop offset="100%" stopColor={mood === 'hyper' ? '#fbbf24' : '#22d3ee'} />
          </linearGradient>
        </defs>
        <rect x="4" y="7" width="32" height="27" rx="12" fill="url(#michael-g)" />
        {/* Ears */}
        <circle cx="11" cy="9" r="4" fill="url(#michael-g)" />
        <circle cx="29" cy="9" r="4" fill="url(#michael-g)" />
        {/* Eyes */}
        {mood === 'sleeping' ? (
          <>
            <path d="M12 20 Q15 22 18 20" stroke="#08090f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <path d="M22 20 Q25 22 28 20" stroke="#08090f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="15" cy="19" r={bounce ? 2.6 : 2.1} fill="#08090f" />
            <circle cx="25" cy="19" r={bounce ? 2.6 : 2.1} fill="#08090f" />
          </>
        )}
        {/* Mouth */}
        <path
          d={mood === 'hyper' ? 'M16 25 Q20 29 24 25' : mood === 'happy' ? 'M17 25 Q20 27.5 23 25' : 'M17.5 25.5 L22.5 25.5'}
          stroke="#08090f"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>

      <div>
        <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Michael</span>
          <span className="badge" style={{ fontSize: 9.5, padding: '1px 6px' }}>
            {mood === 'sleeping' ? 'Off' : `${stats.wpm} WPM`}
          </span>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
          {stats.count.toLocaleString()} key presses
        </div>
      </div>
    </div>
  );
};
