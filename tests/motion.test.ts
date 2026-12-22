import { describe, expect, it } from 'vitest';
import { SpeedFusion, StepTracker } from '../src/motion';

const HZ = 60;
let seed = 1;
const noise = (size: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * size;

interface Gait {
  /** Steps per second. */
  cadence: number;
  /** Peak-to-peak acceleration in m/s². */
  swing: number;
}
const WALK: Gait = { cadence: 1.85, swing: 6 };
const JOG: Gait = { cadence: 2.6, swing: 20 };
const RUN: Gait = { cadence: 2.9, swing: 30 };

class Phone {
  now = 0;
  private phase = 0;
  readonly steps = new StepTracker();

  /** Feeds sensor data with heel strikes, uneven left and right steps and a tilted phone. */
  move(seconds: number, gait: Gait | null, each?: () => void, jitter = 0.03) {
    for (let i = 0; i < seconds * HZ; i++) {
      this.now += 1000 / HZ;
      let a = 9.81 + noise(jitter);
      if (gait) {
        this.phase += gait.cadence / HZ;
        const uneven = Math.floor(this.phase) % 2 ? 1.12 : 0.88;
        const p = this.phase % 1;
        a += (gait.swing / 2) * uneven * (0.85 * Math.sin(2 * Math.PI * p) + 0.3 * Math.sin(4 * Math.PI * p + 0.8)) + noise(0.6);
      }
      this.steps.add(a * 0.48, a * -0.6, a * 0.64, this.now);
      each?.();
    }
  }
}

describe('StepTracker', () => {
  it.each([
    ['walking', WALK, 3.5, 6.5],
    ['jogging', JOG, 7, 11],
    ['running', RUN, 9, 14],
  ] as const)('estimates a plausible speed when %s', (name, gait, low, high) => {
    const phone = new Phone();
    phone.move(8, gait);
    const kmh = phone.steps.current(phone.now);
    if (process.env.REPORT) console.log(name, kmh.toFixed(1), 'km/h');
    expect(kmh).toBeGreaterThan(low);
    expect(kmh).toBeLessThan(high);
  });

  it('reacts within a few steps and stops at once', () => {
    const phone = new Phone();
    phone.move(3, null);
    const start = phone.now;
    let started = 0;
    phone.move(4, WALK, () => { if (!started && phone.steps.walking(phone.now)) started = phone.now - start; });
    const end = phone.now;
    let stopped = 0;
    phone.move(3, null, () => { if (!stopped && !phone.steps.walking(phone.now)) stopped = phone.now - end; });
    if (process.env.REPORT) console.log('start', started.toFixed(0), 'ms, stop', stopped.toFixed(0), 'ms');
    expect(started).toBeGreaterThan(0);
    expect(started).toBeLessThan(2000);
    expect(stopped).toBeGreaterThan(0);
    expect(stopped).toBeLessThan(1100);
  });

  it('ignores standing around and a single knock', () => {
    const phone = new Phone();
    let walked = false;
    const watch = () => { walked ||= phone.steps.walking(phone.now); };
    phone.move(5, null, watch, 0.08);
    phone.move(0.4, { cadence: 2.5, swing: 15 }, watch);
    phone.move(5, null, watch, 0.08);
    expect(walked).toBe(false);
    expect(phone.steps.still(phone.now)).toBe(true);
  });
});

describe('SpeedFusion', () => {
  it('uses the steps at once and lets GPS correct the step length', () => {
    const phone = new Phone();
    const fusion = new SpeedFusion(phone.steps);
    let n = 0;
    phone.move(60, WALK, () => {
      fusion.current('walk', 4, phone.now);
      if (++n % HZ === 0) fusion.calibrate(4, 5, phone.now);
    });
    expect(fusion.current('walk', 4, phone.now)).toBeGreaterThan(3.6);
    expect(fusion.current('walk', 4, phone.now)).toBeLessThan(4.4);
  });

  it('does not trust a lagging GPS after stopping', () => {
    const phone = new Phone();
    const fusion = new SpeedFusion(phone.steps);
    phone.move(5, WALK);
    phone.move(1, null);
    expect(fusion.current('walk', 5, phone.now)).toBe(0);
  });

  it('falls back to GPS without a motion sensor', () => {
    const fusion = new SpeedFusion(new StepTracker());
    expect(fusion.current('walk', 6, 1000)).toBe(6);
    expect(fusion.current('bike', 18, 1000)).toBe(18);
  });

  it('never counts pedalling as steps, but notices when the bike stands', () => {
    const phone = new Phone();
    const fusion = new SpeedFusion(phone.steps);
    phone.move(5, WALK);
    expect(fusion.current('bike', 18, phone.now)).toBe(18);
    phone.move(3.5, null);
    expect(fusion.current('bike', 18, phone.now)).toBe(0);
  });
});
