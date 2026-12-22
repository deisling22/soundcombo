export type ThemeId = 'toro' | 'avant' | 'volt' | 'furz';

export interface SynthInput {
  rev: number;
  load: number;
  x: number;
  gear: number;
}

type Rng = () => number;

interface Voice {
  next(input: SynthInput): number;
}

const TAU = Math.PI * 2;
/** Filter coefficients are refreshed once per this many samples. */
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

interface V8Config {
  idleRpm: number;
  redlineRpm: number;
  /** Relative strength of each firing; unevenness creates the V8 burble. */
  firing: number[];
  /** Exhaust resonances: frequency, Q, gain. */
  pipes: [number, number, number][];
  brightness: number;
  roughness: number;
  turbo: number;
  crackle: number;
}

const V8S: Record<'toro' | 'avant', V8Config> = {
  toro: {
    idleRpm: 850,
    redlineRpm: 7600,
    firing: [1, 0.86, 0.97, 0.8, 1, 0.88, 0.82, 0.95],
    pipes: [[130, 1.6, 1.1], [310, 2.2, 1.3], [720, 2.5, 1.2], [1650, 2, 0.9]],
    brightness: 1.35,
    roughness: 0.55,
    turbo: 0.035,
    crackle: 1,
  },
  avant: {
    idleRpm: 620,
    redlineRpm: 5700,
    firing: [1, 0.55, 0.92, 0.45, 0.98, 0.7, 0.5, 0.85],
    pipes: [[85, 1.8, 1.7], [190, 2.2, 1.6], [430, 2.4, 1], [980, 2, 0.45]],
    brightness: 0.75,
    roughness: 0.35,
    turbo: 0.11,
    crackle: 0.55,
  },
};

class V8Voice implements Voice {
  private phase = 0;
  private lastCylinder = -1;
  private pulse = 0;
  private soft = 0;
  private pop = 0;
  private boost = 0;
  private release = 0;
  private whistle = 0;
  private gear = 0;
  private cut = 0;
  private tick = 0;
  private decay = 0;
  private pipes: { filter: Bandpass; gain: number }[];
  private hiss: Bandpass;
  private tone: Lowpass;

  constructor(private sr: number, private rng: Rng, private cfg: V8Config) {
    this.pipes = cfg.pipes.map(([f, q, gain]) => ({ filter: new Bandpass(sr, f, q), gain }));
    this.hiss = new Bandpass(sr, 3800, 0.8);
    this.tone = new Lowpass(sr);
  }

  next({ rev, load, gear }: SynthInput): number {
    const { cfg, sr, rng } = this;
    const throttle = Math.max(0, load);
    const rpm = cfg.idleRpm + (cfg.redlineRpm - cfg.idleRpm) * rev;

    if (this.tick++ % CONTROL === 0) {
      this.decay = Math.exp(-1 / (sr * (0.0038 - 0.0026 * rev)));
      this.tone.tune((900 + 2600 * rev + 4200 * throttle) * cfg.brightness);
      const seconds = CONTROL / sr;
      const wantedBoost = Math.min(1, rev * 0.45 + throttle * 0.75);
      if (load < -0.05 && this.boost > 0.5) {
        this.release = Math.max(this.release, this.boost);
        this.boost *= 0.6;
      }
      this.boost += (wantedBoost - this.boost) * (1 - Math.exp(-seconds / 0.3));
      if (load < -0.12 && rev > 0.2 && rng() < seconds * 16 * cfg.crackle) {
        this.pop = 0.6 + rng() * 0.9;
      }
      if (gear > this.gear) {
        this.cut = 0.055 * sr;
        this.pop = 1.1 * cfg.crackle;
      }
      this.gear = gear;
    }

    this.phase += rpm / 120 / sr;
    if (this.phase >= 1) this.phase -= 1;
    const cylinder = Math.floor(this.phase * 8);
    if (cylinder !== this.lastCylinder) {
      this.lastCylinder = cylinder;
      const ignition = this.cut > 0 ? 0.15 : 1;
      this.pulse += cfg.firing[cylinder] * ignition * (1 + (rng() - 0.5) * 0.35 * (1 - rev * 0.6));
    }
    if (this.cut > 0) this.cut--;
    this.pulse *= this.decay;
    this.soft += (this.pulse - this.soft) * 0.35;
    this.pop *= 1 - 90 / sr;
    this.release *= 1 - 7 / sr;

    const noise = rng() * 2 - 1;
    const source = this.soft * (1 + noise * cfg.roughness * (0.5 + throttle)) + this.pop * noise * 1.6;
    let body = 0;
    for (const pipe of this.pipes) body += pipe.filter.run(source) * pipe.gain;
    const exhaust = this.tone.run(Math.tanh(body * (2 + 4 * rev * rev + 2.6 * throttle)));

    this.whistle += (2100 + 4300 * this.boost) / sr;
    if (this.whistle >= 1) this.whistle -= 1;
    const turbo =
      Math.sin(TAU * this.whistle) * this.boost * this.boost * cfg.turbo +
      this.hiss.run(noise) * (this.release * 1.4 + this.boost * 0.35) * cfg.turbo * 3;

    return (exhaust + turbo) * (0.35 + 0.6 * rev + 0.25 * throttle);
  }
}

class ElectricVoice implements Voice {
  private phases = [0, 0, 0, 0, 0, 0, 0];
  private throb = 0;
  private tone: Lowpass;
  private wind: Bandpass;
  private tick = 0;
  private static readonly PARTIALS: [number, number][] = [
    [0.5, 0.45], [1, 0.8], [1.007, 0.6], [2.01, 0.42], [3, 0.26], [4.98, 0.16], [8.03, 0.1],
  ];

  constructor(private sr: number, private rng: Rng) {
    this.tone = new Lowpass(sr);
    this.wind = new Bandpass(sr, 900, 0.7);
  }

  next({ x, load }: SynthInput): number {
    const throttle = Math.max(0, load);
    if (this.tick++ % CONTROL === 0) {
      this.tone.tune(900 + 3000 * x + 4500 * throttle);
      this.wind.tune(600 + 2200 * x, 0.7);
    }
    const base = 120 * Math.pow(2, 2.9 * Math.pow(x, 0.85) + 0.22 * load);
    let sum = 0;
    ElectricVoice.PARTIALS.forEach(([ratio, gain], i) => {
      this.phases[i] = (this.phases[i] + (base * ratio) / this.sr) % 1;
      const bright = i > 2 ? 0.5 + throttle : 1;
      sum += Math.sin(TAU * this.phases[i]) * gain * bright;
    });
    this.throb = (this.throb + (3 + 9 * x) / this.sr) % 1;
    const pulse = 1 - (0.3 - 0.2 * x) * (0.5 + 0.5 * Math.sin(TAU * this.throb));
    const wind = this.wind.run(this.rng() * 2 - 1) * x * 0.45;
    const out = this.tone.run(Math.tanh(sum * (0.8 + 1.3 * throttle))) * pulse + wind;
    return out * (0.22 + 0.5 * x + 0.3 * throttle);
  }
}

/** Seconds between two farts; shrinks as the speed rises. */
export const fartInterval = (x: number) => 3 * Math.pow(0.075, Math.min(1, x));
export const fartLoudness = (x: number) => 0.25 + 0.75 * Math.min(1, x);

class FartVoice implements Voice {
  private wait = 0;
  private age = 0;
  private duration = 0;
  private level = 0;
  private pitch = 90;
  private bend = 0;
  private phase = 0;
  private jitter = 1;
  private flap = 1;
  private filters: { filter: Bandpass; gain: number }[];

  constructor(private sr: number, private rng: Rng) {
    this.filters = (
      [[210, 1.5, 1.3], [520, 2.2, 1.3], [1150, 2.5, 0.8], [2300, 2, 0.35]] as const
    ).map(([f, q, gain]) => ({ filter: new Bandpass(sr, f, q), gain }));
  }

  next({ x, load }: SynthInput): number {
    const { rng, sr } = this;
    const throttle = Math.max(0, load);
    if (x > 0.03) {
      this.wait -= (1 + 1.5 * throttle) / sr;
      if (this.wait <= 0 && this.age >= this.duration) {
        const interval = fartInterval(x) * (0.75 + rng() * 0.5);
        this.wait = interval;
        this.age = 0;
        this.duration = Math.min(interval * 0.8, 0.3 + rng() * 0.65);
        this.level = fartLoudness(x) * (0.85 + rng() * 0.15);
        this.pitch = 65 + rng() * 75 + 50 * x;
        this.bend = (rng() - 0.35) * 1.1;
      }
    }

    let source = 0;
    if (this.age < this.duration) {
      const t = this.age / this.duration;
      const envelope = Math.min(1, this.age / 0.015) * Math.min(1, (1 - t) * 4);
      this.phase += (this.pitch * Math.pow(2, this.bend * t) * this.jitter) / sr;
      if (this.phase >= 1) {
        this.phase -= 1;
        this.jitter = 0.78 + rng() * 0.44;
        this.flap = 0.55 + rng() * 0.45;
      }
      const lips = Math.exp(-this.phase * 7) - 0.14;
      source = (lips + (rng() * 2 - 1) * 0.22 * Math.max(0, lips)) * this.flap * envelope;
      this.age += 1 / sr;
    }
    let out = 0;
    for (const { filter, gain } of this.filters) out += filter.run(source) * gain;
    return Math.tanh(out * 4) * this.level;
  }
}

export class EngineSynth {
  private voice: Voice;
  private pending: ThemeId | null = null;
  private input: SynthInput = { rev: 0, load: 0, x: 0, gear: 0 };
  private target: SynthInput = { ...this.input };
  private on = false;
  private gain = 0;
  private dcIn = 0;
  private dcOut = 0;

  constructor(private sr: number, private theme: ThemeId = 'toro', private rng: Rng = Math.random) {
    this.voice = this.create(theme);
  }

  setTheme(theme: ThemeId) {
    this.pending = theme === this.theme ? null : theme;
  }

  setInput(input: SynthInput) {
    this.target = input;
  }

  setOn(on: boolean) {
    this.on = on;
  }

  render(out: Float32Array) {
    const glide = 1 - Math.exp(-1 / (this.sr * 0.045));
    const fade = 1 / (this.sr * 0.06);
    const { input, target } = this;
    for (let i = 0; i < out.length; i++) {
      input.rev += (target.rev - input.rev) * glide;
      input.load += (target.load - input.load) * glide;
      input.x += (target.x - input.x) * glide;
      input.gear = target.gear;

      const audible = this.on && this.pending === null;
      this.gain = Math.min(1, Math.max(0, this.gain + (audible ? fade : -fade)));
      if (this.gain === 0) {
        if (this.pending) {
          this.theme = this.pending;
          this.voice = this.create(this.theme);
          this.pending = null;
        }
        out[i] = 0;
        continue;
      }
      const raw = this.voice.next(input);
      this.dcOut = raw - this.dcIn + 0.997 * this.dcOut;
      this.dcIn = raw;
      out[i] = Math.tanh(this.dcOut) * this.gain;
    }
  }

  private create(theme: ThemeId): Voice {
    if (theme === 'volt') return new ElectricVoice(this.sr, this.rng);
    if (theme === 'furz') return new FartVoice(this.sr, this.rng);
    return new V8Voice(this.sr, this.rng, V8S[theme]);
  }
}
