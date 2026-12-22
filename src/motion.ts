import type { ModeId } from './drive';

const MIN_STEP_MS = 250;
const MAX_STEP_MS = 950;
const STEPS_TO_START = 3;
const STILL_MS = 1000;
/** m/s²; standing people sway less than this, rolling wheels and steps shake more. */
const STILL_LEVEL = 0.1;
const MIN_SWING = 0.7;
const SENSOR_TIMEOUT_MS = 1000;
/** Metres per step at 1 m/s² of swing; the step length grows with its fourth root (Weinberg). */
const STEP_LENGTH = 0.5;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

/** Recognises steps from the acceleration, however the phone is held. */
export class StepTracker {
  private lastSample = -Infinity;
  private mean = 9.81;
  private fast = 0;
  private smooth = 0;
  private activity = 1;
  private stillSince: number | null = null;
  private high = 0;
  private low = 0;
  private swing = 0;
  private armed = false;
  private lastStep = -Infinity;
  private intervals: number[] = [];
  private speed = 0;

  /** Acceleration including gravity in m/s², time in milliseconds. */
  add(x: number, y: number, z: number, now: number) {
    const dt = (now - this.lastSample) / 1000;
    const size = Math.hypot(x, y, z);
    if (!(dt < 0.5)) {
      this.reset();
      this.mean = size;
      this.lastSample = now;
      return;
    }
    if (dt <= 0) return;
    this.lastSample = now;

    this.mean += (size - this.mean) * (1 - Math.exp(-dt / 1.2));
    const deviation = size - this.mean;
    const smoothing = 1 - Math.exp(-dt / 0.035);
    this.fast += (deviation - this.fast) * smoothing;
    this.smooth += (this.fast - this.smooth) * smoothing;

    this.activity += (Math.abs(deviation) - this.activity) * (1 - Math.exp(-dt / 0.3));
    if (this.activity > STILL_LEVEL) this.stillSince = null;
    else this.stillSince ??= now;

    this.high = Math.max(this.high, this.smooth);
    this.low = Math.min(this.low, this.smooth);
    if (now - this.lastStep > MAX_STEP_MS) this.swing *= Math.exp(-dt / 0.5);
    const threshold = Math.max(MIN_SWING / 2, this.swing * 0.22);
    if (this.smooth < -threshold) this.armed = true;
    if (this.armed && this.smooth > threshold && now - this.lastStep >= MIN_STEP_MS) this.step(now);
  }

  /** Speed in km/h before calibration, 0 while no steps are recognised. */
  current(now: number): number {
    return this.walking(now) ? this.speed : 0;
  }

  walking(now: number): boolean {
    if (this.intervals.length < STEPS_TO_START - 1) return false;
    return now - this.lastStep < Math.min(MAX_STEP_MS, median(this.intervals) * 1.8);
  }

  msSinceSteps(now: number): number {
    return this.speed > 0 ? now - this.lastStep : Infinity;
  }

  still(now: number): boolean {
    return this.available(now) && this.stillSince !== null && now - this.stillSince > STILL_MS;
  }

  available(now: number): boolean {
    return now - this.lastSample < SENSOR_TIMEOUT_MS;
  }

  reset() {
    this.lastSample = this.lastStep = -Infinity;
    this.fast = this.smooth = this.high = this.low = this.swing = this.speed = 0;
    this.activity = 1;
    this.stillSince = null;
    this.armed = false;
    this.intervals = [];
  }

  private step(now: number) {
    const interval = now - this.lastStep;
    const swing = this.high - this.low;
    this.swing += (swing - this.swing) * (this.swing ? 0.4 : 1);
    this.high = this.low = this.smooth;
    this.armed = false;
    this.lastStep = now;

    if (interval > MAX_STEP_MS) {
      this.intervals = [];
      return;
    }
    // A single knock is not a rhythm.
    const usual = this.intervals.length ? median(this.intervals) : interval;
    if (interval > usual * 1.7 || interval < usual / 1.7) this.intervals = [];
    this.intervals.push(interval);
    if (this.intervals.length > 4) this.intervals.shift();
    if (this.intervals.length < STEPS_TO_START - 1) return;

    const perSecond = 1000 / (this.intervals.reduce((a, b) => a + b) / this.intervals.length);
    const kmh = perSecond * STEP_LENGTH * this.swing ** 0.25 * 3.6;
    this.speed += (kmh - this.speed) * (this.speed ? 0.6 : 1);
  }
}

/**
 * Combines both sensors. Steps react within about a second but only estimate the step
 * length, GPS is slow but right on average, so GPS keeps correcting the step length.
 */
export class SpeedFusion {
  private average = 0;
  private steadySince: number | null = null;
  private lastUpdate = 0;

  constructor(readonly steps: StepTracker, public scale = 1) {}

  current(mode: ModeId, gpsKmh: number, now: number): number {
    const { steps } = this;
    if (steps.still(now)) return 0;
    if (mode === 'bike') return gpsKmh;

    const raw = steps.current(now);
    this.followAverage(raw, now);
    if (raw > 0) return raw * this.scale;
    // GPS still reports the old speed for a few seconds after stopping.
    if (steps.available(now) && steps.msSinceSteps(now) < 5000) return 0;
    return gpsKmh;
  }

  /** Call for every new GPS speed while walking. */
  calibrate(gpsKmh: number, accuracy: number, now: number) {
    if (accuracy > 20 || gpsKmh < 2.5 || gpsKmh > 20) return;
    if (this.steadySince === null || now - this.steadySince < 4000) return;
    const wanted = gpsKmh / this.average;
    if (wanted < 0.4 || wanted > 2.2) return;
    this.scale = Math.min(1.8, Math.max(0.5, this.scale + (wanted - this.scale) * 0.12));
  }

  private followAverage(raw: number, now: number) {
    const dt = (now - this.lastUpdate) / 1000;
    this.lastUpdate = now;
    if (raw === 0) {
      this.average = 0;
      this.steadySince = null;
      return;
    }
    this.average = this.average ? this.average + (raw - this.average) * (1 - Math.exp(-dt / 2)) : raw;
    if (Math.abs(raw / this.average - 1) > 0.15) this.steadySince = null;
    else this.steadySince ??= now;
  }
}

type PermissionedMotion = typeof DeviceMotionEvent & { requestPermission?: () => Promise<PermissionState> };

/** Must be called from a tap, because iPhones ask for permission. */
export async function requestMotion(): Promise<boolean> {
  if (!('DeviceMotionEvent' in window)) return false;
  const { requestPermission } = DeviceMotionEvent as PermissionedMotion;
  if (!requestPermission) return true;
  try {
    return (await requestPermission.call(DeviceMotionEvent)) === 'granted';
  } catch {
    return false;
  }
}
