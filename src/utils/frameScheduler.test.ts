import { describe, expect, it } from 'vitest';
import { percentile } from './frameScheduler';

describe('frameScheduler math helpers', () => {
  it('computes accurate percentiles on sorted frame timings', () => {
    const samples = [10, 12, 14, 15, 16, 16, 17, 18, 22, 40];
    expect(percentile(samples, 50)).toBe(16);
    expect(percentile(samples, 95)).toBe(22);
    expect(percentile(samples, 99)).toBe(22);
    expect(percentile([], 95)).toBe(0);
  });

  it('handles single-element samples safely', () => {
    expect(percentile([16.7], 50)).toBe(16.7);
    expect(percentile([16.7], 99)).toBe(16.7);
  });
});
