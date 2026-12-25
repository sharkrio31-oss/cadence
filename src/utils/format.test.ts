import { describe, expect, it } from 'vitest';
import { deepMerge, formatDurationLong, formatTemp, formatTimeMs, hexToRgba, weatherLabel } from './format';

describe('format utilities', () => {
  it('formats track durations cleanly', () => {
    expect(formatTimeMs(0)).toBe('0:00');
    expect(formatTimeMs(65_000)).toBe('1:05');
    expect(formatTimeMs(183_900)).toBe('3:03');
    expect(formatDurationLong(45 * 60_000)).toBe('45m');
    expect(formatDurationLong(125 * 60_000)).toBe('2h 5m');
  });

  it('formats temperature and weather symbols', () => {
    expect(formatTemp(20, 'C')).toBe('20°C');
    expect(formatTemp(20, 'F')).toBe('68°F');
    expect(weatherLabel('partlycloudy_day')).toBe('Partly cloudy');
    expect(weatherLabel('lightrain')).toBe('Rain');
  });

  it('converts hex colors to rgba safely', () => {
    expect(hexToRgba('#6366f1', 0.5)).toBe('rgba(99, 102, 241, 0.5)');
  });

  it('deep merges nested settings cleanly', () => {
    const merged = deepMerge(
      { a: { x: 1, y: 2 }, b: 'hi' },
      { a: { y: 9 } } as any,
    );
    expect(merged).toEqual({ a: { x: 1, y: 9 }, b: 'hi' });
  });
});
