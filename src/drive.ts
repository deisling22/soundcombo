export type ModeId = 'walk' | 'bike';

export const MODES: Record<ModeId, { label: string; max: number; ticks: number[] }> = {
  walk: { label: 'Fußgänger', max: 13, ticks: [0, 3, 6, 9, 13] },
  bike: { label: 'Radfahrer', max: 25, ticks: [0, 5, 10, 15, 20, 25] },
};

export interface DriveState {
  /** Smoothed speed in km/h. */
  speed: number;
  /** Speed relative to the mode's top speed, 0..1. */
  x: number;
  /** Engine revs, 0 (idle) .. 1 (redline). */
  rev: number;
  /** -1 (braking) .. 1 (full acceleration). */
  load: number;
  gear: number;
}

const GEARS = 4;
const DOWNSHIFT_HYSTERESIS = 0.2;
const SPEED_TAU = 0.6;
/** Steps arrive more often than GPS fixes and need less smoothing. */
export const STEP_TAU = 0.35;
const NOISE_DEADBAND = 0.15;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Turns the coarse, roughly once-per-second GPS speed into continuous revs and load.
 * A virtual gearbox lets the revs sweep widely within only a few km/h.
 */
export class Drivetrain {
  private speed = 0;
  private load = 0;
  private gear = 0;

  reset() {
    this.speed = this.load = this.gear = 0;
  }

  step(target: number, dt: number, max: number, tau = SPEED_TAU): DriveState {
    const diff = target - this.speed;
    this.speed += diff * (1 - Math.exp(-dt / tau));
    if (target === 0 && this.speed < 0.1) this.speed = 0;

    const effective = Math.sign(diff) * Math.max(0, Math.abs(diff) - NOISE_DEADBAND);
    const wanted = clamp(effective / (max * 0.08), -1, 1);
    const loadTau = Math.abs(wanted) > Math.abs(this.load) ? 0.07 : 0.35;
    this.load += (wanted - this.load) * (1 - Math.exp(-dt / loadTau));

    const x = clamp(this.speed / max, 0, 1);
    const pos = x * GEARS;
    while (this.gear < GEARS - 1 && pos > this.gear + 1) this.gear++;
    while (this.gear > 0 && pos < this.gear - DOWNSHIFT_HYSTERESIS) this.gear--;

    const inGear = clamp(pos - this.gear, -DOWNSHIFT_HYSTERESIS, 1);
    const sweep = this.gear === 0 ? inGear : 0.42 + 0.58 * inGear;
    const redline = 0.72 + 0.28 * x;
    const rev = clamp(sweep * redline + Math.max(0, this.load) * 0.08, 0, 1);

    return { speed: this.speed, x, rev, load: this.load, gear: this.gear };
  }
}
