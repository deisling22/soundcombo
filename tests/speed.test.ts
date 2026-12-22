import { describe, expect, it } from 'vitest';
import { SpeedTracker, type Fix } from '../src/speed';

const METER = 1 / 111195;
const fix = (seconds: number, meters: number, extra: Partial<Fix> = {}): Fix => ({
  latitude: 48 + meters * METER,
  longitude: 9,
  accuracy: 5,
  speed: null,
  timestamp: seconds * 1000,
  ...extra,
});

describe('SpeedTracker', () => {
  it('converts the reported speed to km/h', () => {
    const t = new SpeedTracker();
    t.add(fix(0, 0, { speed: 5 }), 0);
    expect(t.current(10)).toBeCloseTo(18);
  });

  it('derives speed from positions when none is reported', () => {
    const t = new SpeedTracker();
    for (let s = 0; s <= 8; s++) t.add(fix(s, s * 3), s * 1000);
    expect(t.current(8000)).toBeCloseTo(10.8, 1);
  });

  it('ignores jitter and inaccurate positions', () => {
    const t = new SpeedTracker();
    for (let s = 0; s <= 8; s++) t.add(fix(s, s % 2 ? 0.6 : 0), s * 1000);
    expect(t.current(8000)).toBe(0);
    t.add(fix(9, 500, { accuracy: 300 }), 9000);
    expect(t.current(9000)).toBe(0);
  });

  it('drops to zero when the signal is lost', () => {
    const t = new SpeedTracker();
    t.add(fix(0, 0, { speed: 5 }), 0);
    expect(t.current(7000)).toBe(0);
    expect(t.isStale(7000)).toBe(true);
  });
});
