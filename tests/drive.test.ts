import { describe, expect, it } from 'vitest';
import { Drivetrain, MODES } from '../src/drive';

const run = (d: Drivetrain, target: number, seconds: number, max: number) => {
  let state = d.step(target, 0.04, max);
  for (let t = 0.04; t < seconds; t += 0.04) state = d.step(target, 0.04, max);
  return state;
};

describe('Drivetrain', () => {
  it.each([MODES.walk, MODES.bike])('reaches full revs at the top speed of $label', ({ max }) => {
    const state = run(new Drivetrain(), max, 10, max);
    expect(state.x).toBeCloseTo(1, 2);
    expect(state.rev).toBeGreaterThan(0.98);
    expect(run(new Drivetrain(), max * 2, 10, max).x).toBe(1);
  });

  it.each([MODES.walk, MODES.bike])('reacts within 0.3 s to 2 km/h more in $label', ({ max }) => {
    const d = new Drivetrain();
    const before = run(d, 5.4, 10, max);
    const after = run(d, 7.4, 0.3, max);
    expect(after.load).toBeGreaterThan(0.4);
    expect(after.rev - before.rev).toBeGreaterThan(0.1);
  });

  it('does not flap between gears on GPS noise', () => {
    const d = new Drivetrain();
    run(d, 10.2, 10, 25);
    const gears = new Set<number>();
    for (let i = 0; i < 20; i++) gears.add(run(d, i % 2 ? 9.7 : 10.3, 1, 25).gear);
    expect(gears.size).toBe(1);
  });

  it('returns to idle at standstill', () => {
    const d = new Drivetrain();
    run(d, 25, 5, 25);
    const state = run(d, 0, 8, 25);
    expect(state.speed).toBe(0);
    expect(state.rev).toBe(0);
    expect(state.gear).toBe(0);
  });
});
