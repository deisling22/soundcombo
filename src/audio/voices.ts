import type { Segment, SoundBank } from './bank';

export interface SynthInput {
  rev: number;
  load: number;
  x: number;
  gear: number;
}

export type Rng = () => number;

export interface Voice {
  next(input: SynthInput): number;
}

const TAU = Math.PI * 2;
/** Slow parameters are refreshed once per this many samples. */
const CONTROL = 32;

class Bandpass {
  private b0 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(private sr: number, freq: number, q: number) {
    this.tune(freq, q);
  }

  tune(freq: number, q: number) {
    const w = (TAU * Math.min(freq, this.sr * 0.45)) / this.sr;
    const alpha = Math.sin(w) / (2 * q);
    this.b0 = alpha / (1 + alpha);
    this.a1 = (-2 * Math.cos(w)) / (1 + alpha);
    this.a2 = (1 - alpha) / (1 + alpha);
  }

  run(x: number): number {
    const y = this.b0 * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

class Lowpass {
  private a = 1;
  private s1 = 0;
  private s2 = 0;

  constructor(private sr: number) {}

  tune(freq: number) {
    this.a = 1 - Math.exp((-TAU * freq) / this.sr);
  }

  run(x: number): number {
    this.s1 += this.a * (x - this.s1);
    this.s2 += this.a * (this.s1 - this.s2);
    return this.s2;
  }
}

/** Cubic interpolation between samples. */
function read(samples: Float32Array, position: number): number {
  const i = Math.floor(position);
  if (i < 1 || i + 2 >= samples.length) return 0;
  const t = position - i;
  const a = samples[i - 1];
  const b = samples[i];
  const c = samples[i + 1];
  const d = samples[i + 2];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Plays one stretch of a recording once. */
class OneShot {
  private position = 0;
  private end = 0;
  private step = 1;
  private gain = 0;
  private fade = 0;

  constructor(private bank: SoundBank, private sr: number) {}

  get playing() {
    return this.position < this.end;
  }

  start([from, to]: number[], rate: number, gain: number) {
    this.position = from;
    this.end = to;
    this.step = (this.bank.rate / this.sr) * rate;
    this.gain = gain;
    this.fade = 0;
  }

  release(seconds: number) {
    this.fade = this.gain / (seconds * this.sr);
  }

  next(): number {
    if (!this.playing) return 0;
    const value = read(this.bank.samples, this.position) * this.gain;
    this.position += this.step;
    this.gain -= this.fade;
    if (this.gain <= 0) this.position = this.end;
    return value;
  }
}

export interface EngineConfig {
  /** Base frequency of the recording's firing pattern at idle and at full revs. */
  idleHz: number;
  redlineHz: number;
  /** Above 1, faster recordings are slowed down, which makes the engine sound bigger. */
  depth: number;
  drive: number;
}

export const ENGINES: Record<'lambo' | 'eres6' | 'posche', EngineConfig> = {
  posche: { idleHz: 34, redlineHz: 150, depth: 1, drive: 1.6 },
  lambo: { idleHz: 37, redlineHz: 124, depth: 1.14, drive: 1.5 },
  eres6: { idleHz: 53, redlineHz: 205, depth: 1.14, drive: 1.6 },
};

interface Grain {
  segment: Segment;
  /** Added to the engine phase, gives the position in periods within the segment. */
  offset: number;
  /** Engine phase at which the segment runs out. */
  until: number;
  since: number;
}

/**
 * Replays real engine cycles. The firing periods of the recording are mapped to the wanted
 * revs, and stretches recorded at similar revs are cross-faded in phase.
 */
export class EngineVoice implements Voice {
  private static readonly SPAN = 6;
  private phase = 0;
  private current: Grain | null = null;
  private previous: Grain | null = null;
  private blend = 1;
  private blendStep = 0;
  private recent: { segment: Segment; at: number }[] = [];
  private tick = 0;
  private gear = 0;
  private cut = 0;
  private wasPushing = false;
  private popWait = 0;
  private pop: OneShot;
  private tone: Lowpass;
  /** Range of revs the recording covers. */
  private lowest = Infinity;
  private highest = 0;

  constructor(private sr: number, private rng: Rng, private bank: SoundBank, private cfg: EngineConfig) {
    this.pop = new OneShot(bank, sr);
    this.tone = new Lowpass(sr);
    for (const segment of bank.segments) {
      for (let at = 0; at < segment.marks.length; at++) {
        const hz = this.recordedHz(segment, at);
        this.lowest = Math.min(this.lowest, hz);
        this.highest = Math.max(this.highest, hz);
      }
    }
  }

  next({ rev, load, gear }: SynthInput): number {
    const { cfg, sr } = this;
    const throttle = Math.max(0, load);
    const hz = cfg.idleHz + (cfg.redlineHz - cfg.idleHz) * rev;

    if (this.tick++ % CONTROL === 0) {
      this.tone.tune(2600 + 3400 * rev + 5000 * throttle);
      this.shiftAndPop(rev, load, gear);
      this.arrange(hz, rev, load);
    }

    this.phase += hz / sr;
    let sound = this.current ? this.play(this.current) : 0;
    if (this.blend < 1 && this.previous) {
      const w = 0.5 - 0.5 * Math.cos(Math.PI * this.blend);
      sound = sound * w + this.play(this.previous) * (1 - w);
      this.blend += this.blendStep;
    }

    this.cut = Math.max(0, this.cut - 1 / sr);
    const ignition = this.cut > 0 ? 0.25 : 1;
    const body = Math.tanh(this.tone.run(sound * ignition) * cfg.drive * (1 + 0.7 * rev + 0.9 * throttle));
    return body * (0.42 + 0.5 * rev + 0.3 * throttle) + this.pop.next();
  }

  private shiftAndPop(rev: number, load: number, gear: number) {
    this.popWait -= CONTROL / this.sr;
    if (gear > this.gear) {
      this.cut = 0.07;
      this.bang(0.45 + 0.25 * rev);
    }
    this.gear = gear;
    if (load > 0.35) this.wasPushing = true;
    if (load < -0.1 && this.wasPushing) {
      this.wasPushing = false;
      if (rev > 0.3) this.bang(0.4 + 0.3 * rev);
    }
  }

  private bang(gain: number) {
    const { clips } = this.bank;
    if (!clips.length || this.popWait > 0) return;
    this.pop.start(clips[Math.floor(this.rng() * clips.length)], 0.8 + this.rng() * 0.25, gain);
    this.popWait = 0.35 + this.rng() * 0.5;
  }

  /** Starts a new stretch when the current one ends or no longer matches the revs. */
  private arrange(hz: number, rev: number, load: number) {
    const grain = this.current;
    if (grain && this.blend < 1) return;
    const wanted = Math.min(this.highest, Math.max(this.lowest, hz * this.cfg.depth));
    if (grain) {
      const fade = Math.max(2, hz * 0.045);
      const at = Math.floor(this.phase + grain.offset);
      const age = (this.phase - grain.since) / hz;
      const drift = Math.abs(Math.log2(this.recordedHz(grain.segment, at) / wanted));
      const idling = grain.segment.kind === 'idle' && rev < 0.05;
      const ending = grain.until - this.phase < fade * 1.5;
      if (!ending && (idling || drift < 0.16 || age < 0.06)) return;
      this.blendStep = 1 / ((fade / hz) * this.sr);
      this.blend = 0;
    }
    this.previous = grain;
    this.current = this.choose(wanted, rev, load, hz);
  }

  private choose(wanted: number, rev: number, load: number, hz: number): Grain {
    const { rng, bank } = this;
    const needed = Math.ceil(Math.max(EngineVoice.SPAN * 2, hz * 0.12));
    let best = bank.segments[0];
    let bestAt = 0;
    let bestCost = Infinity;
    for (const segment of bank.segments) {
      const { kind, marks } = segment;
      let bias = 0;
      if (kind === 'idle') bias = rev < 0.05 ? -2 : 0.6;
      else if (load > 0.1 && kind === 'down') bias = 0.9 * load;
      else if (load < -0.05 && kind === 'up') bias = 0.9 * -load;
      const last = marks.length - 1 - Math.min(needed, (marks.length - 1) * 0.6);
      for (let at = 0; at <= last; at++) {
        const middle = Math.min(marks.length - 2, at + Math.min(EngineVoice.SPAN, needed >> 1));
        let cost = 11 * Math.abs(Math.log2(this.recordedHz(segment, middle) / wanted)) + bias + rng() * 0.8;
        for (const used of this.recent) {
          if (used.segment === segment && Math.abs(used.at - at) < 8) cost += 0.7;
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = segment;
          bestAt = at;
        }
      }
    }
    this.recent.push({ segment: best, at: bestAt });
    if (this.recent.length > 5) this.recent.shift();
    // Whole-period offsets keep both stretches in phase during the cross-fade.
    const offset = bestAt - Math.floor(this.phase);
    return { segment: best, offset, until: best.marks.length - 1 - offset, since: this.phase };
  }

  private recordedHz({ marks }: Segment, at: number): number {
    const half = EngineVoice.SPAN / 2;
    const from = Math.max(0, Math.min(marks.length - 2, at - half));
    const to = Math.min(marks.length - 1, Math.max(from + 1, at + half));
    return (this.bank.rate * (to - from)) / (marks[to] - marks[from]);
  }

  private play({ segment: { marks }, offset }: Grain): number {
    const position = this.phase + offset;
    const i = Math.floor(position);
    if (i < 0 || i + 1 >= marks.length) return 0;
    return read(this.bank.samples, marks[i] + (marks[i + 1] - marks[i]) * (position - i));
  }
}

/** Road and drive noise of a real electric car, with the inverter whine on top. */
export class ElectricVoice implements Voice {
  private static readonly GRAIN = 0.24;
  private static readonly HUM: [number, number][] = [[0.5, 0.5], [1, 0.7], [1.006, 0.5], [2.01, 0.3], [3, 0.16]];
  private static readonly WHINE: [number, number][] = [[1, 0.5], [0.588, 0.42], [1.004, 0.3], [2, 0.1]];
  private phases = new Float64Array(9);
  private grains = [{ age: 0, from: 2 }, { age: 0.5, from: 2 }];
  private tick = 0;
  private flutter = 0;
  private flutterTarget = 0;
  private tone: Lowpass;
  private wind: Bandpass;

  constructor(private sr: number, private rng: Rng, private bank: SoundBank) {
    this.tone = new Lowpass(sr);
    this.wind = new Bandpass(sr, 900, 0.7);
  }

  next({ x, load }: SynthInput): number {
    const { sr, rng, bank } = this;
    const throttle = Math.max(0, load);
    if (this.tick++ % CONTROL === 0) {
      this.tone.tune(500 + 1500 * x + 1800 * throttle);
      this.wind.tune(500 + 1500 * x, 0.6);
      if (rng() < 0.03) this.flutterTarget = rng() - 0.5;
      this.flutter += (this.flutterTarget - this.flutter) * 0.02;
    }

    let road = 0;
    const length = ElectricVoice.GRAIN * bank.rate;
    for (const grain of this.grains) {
      grain.age += 1 / (ElectricVoice.GRAIN * sr);
      if (grain.age >= 1) {
        grain.age -= 1;
        const range = bank.samples.length - length - 8;
        grain.from = Math.max(2, Math.min(range, x * range + (rng() - 0.5) * 0.24 * bank.rate));
      }
      road += read(bank.samples, grain.from + grain.age * length) * Math.sin(Math.PI * grain.age);
    }

    const drift = 1 + this.flutter * 0.012;
    const base = 74 * Math.pow(2, 2.1 * Math.pow(x, 0.85) + 0.25 * load) * drift;
    const inverter = (320 + 2150 * Math.pow(x, 0.8)) * (1 + 0.05 * load) * drift;
    let hum = 0;
    let whine = 0;
    ElectricVoice.HUM.forEach(([ratio, gain], i) => (hum += this.partial(i, base * ratio) * gain));
    ElectricVoice.WHINE.forEach(([ratio, gain], i) => (whine += this.partial(5 + i, inverter * ratio) * gain));

    const wind = this.wind.run(rng() * 2 - 1) * x * x * 0.5;
    return (
      this.tone.run(Math.tanh(hum * (0.9 + 1.4 * throttle))) * (0.2 + 0.22 * x + 0.3 * throttle) +
      road * (0.12 + 0.75 * x + 0.2 * throttle) +
      whine * (0.015 + 0.09 * x + 0.13 * throttle) +
      wind
    );
  }

  private partial(i: number, hz: number): number {
    this.phases[i] = (this.phases[i] + hz / this.sr) % 1;
    return Math.sin(TAU * this.phases[i]);
  }
}

/** Seconds between two farts; shrinks as the speed rises. */
export const fartInterval = (x: number) => 4.2 * Math.pow(0.19, Math.min(1, x));
export const fartLoudness = (x: number) => 0.35 + 0.65 * Math.min(1, x);

/** Real farts. The clips are sorted from a short toot to a full accident. */
export class FartVoice implements Voice {
  private wait = 0;
  private followUp = 0;
  private last = -1;
  private slot = 0;
  private shots: OneShot[];

  constructor(private sr: number, private rng: Rng, private bank: SoundBank) {
    this.shots = [new OneShot(bank, sr), new OneShot(bank, sr), new OneShot(bank, sr)];
  }

  next({ x, load }: SynthInput): number {
    const { rng, sr } = this;
    if (x > 0.03) {
      this.wait -= (1 + Math.max(0, load)) / sr;
      if (this.wait <= 0) {
        this.wait = fartInterval(x) * (0.8 + rng() * 0.4);
        this.fire(x, x * 0.7 + rng() * 0.4);
        // Once it has started, more tends to follow.
        this.followUp = rng() < 0.3 + 0.4 * x ? 0.3 + rng() * 0.45 : 0;
      }
      if (this.followUp > 0) {
        this.followUp -= 1 / sr;
        if (this.followUp <= 0) this.fire(x, 0.35 + rng() * 0.5);
      }
    }
    let sum = 0;
    for (const shot of this.shots) sum += shot.next();
    return Math.tanh(sum * (2 + 1.4 * x)) * fartLoudness(x);
  }

  private fire(x: number, size: number) {
    const { clips } = this.bank;
    let index = Math.min(clips.length - 1, Math.floor(size * clips.length));
    if (index === this.last) index = (index + 1 + Math.floor(this.rng() * 2)) % clips.length;
    this.last = index;
    for (const shot of this.shots) if (shot.playing) shot.release(0.22);
    this.slot = (this.slot + 1) % this.shots.length;
    this.shots[this.slot].start(clips[index], 0.78 + this.rng() * 0.16 - 0.04 * x, 0.9 + this.rng() * 0.1);
  }
}
