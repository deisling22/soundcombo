export type ThemeId = 'lambo' | 'eres6' | 'volt' | 'furz';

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

interface PistonConfig {
  idleRpm: number;
  redlineRpm: number;
  /** Relative strength of each cylinder's firing; unevenness creates the V8 burble. */
  firing: number[];
  /** Exhaust resonances: frequency, Q, gain. */
  pipes: [number, number, number][];
  brightness: number;
  roughness: number;
  turbo: number;
  crackle: number;
}

const PISTON_ENGINES: Record<'lambo' | 'eres6', PistonConfig> = {
  // V12: twelve nearly even firings give a dense, smooth roar.
  lambo: {
    idleRpm: 520,
    redlineRpm: 3900,
    firing: [1, 0.9, 0.97, 0.88, 1, 0.92, 0.86, 0.96, 0.9, 1, 0.88, 0.94],
    pipes: [[75, 1.4, 1.5], [165, 2, 1.5], [390, 2.4, 1.1], [900, 2, 0.55]],
    brightness: 0.8,
    roughness: 0.45,
    turbo: 0,
    crackle: 0.9,
  },
  // V8: uneven firings give a deep, lazy burble.
  eres6: {
    idleRpm: 430,
    redlineRpm: 3300,
    firing: [1, 0.5, 0.92, 0.4, 0.98, 0.65, 0.45, 0.85],
    pipes: [[58, 1.6, 1.9], [125, 2, 1.7], [290, 2.3, 1], [650, 2, 0.7]],
    brightness: 0.75,
    roughness: 0.35,
    turbo: 0.05,
    crackle: 0.55,
  },
};

class PistonVoice implements Voice {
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

  constructor(private sr: number, private rng: Rng, private cfg: PistonConfig) {
    this.pipes = cfg.pipes.map(([f, q, gain]) => ({ filter: new Bandpass(sr, f, q), gain }));
    this.hiss = new Bandpass(sr, 2600, 0.8);
    this.tone = new Lowpass(sr);
  }

  next({ rev, load, gear }: SynthInput): number {
    const { cfg, sr, rng } = this;
    const throttle = Math.max(0, load);
    const rpm = cfg.idleRpm + (cfg.redlineRpm - cfg.idleRpm) * rev;

    if (this.tick++ % CONTROL === 0) {
      this.decay = Math.exp(-1 / (sr * (0.0055 - 0.0032 * rev)));
      this.tone.tune((900 + 2600 * rev + 4200 * throttle) * cfg.brightness);
      const seconds = CONTROL / sr;
      const wantedBoost = Math.min(1, rev * 0.45 + throttle * 0.75);
      if (load < -0.05 && this.boost > 0.5) {
        this.release = Math.max(this.release, this.boost);
        this.boost *= 0.6;
      }
      this.boost += (wantedBoost - this.boost) * (1 - Math.exp(-seconds / 0.3));
      if (load < -0.12 && rev > 0.2 && rng() < seconds * 10 * cfg.crackle) {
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
    const cylinder = Math.floor(this.phase * cfg.firing.length);
    if (cylinder !== this.lastCylinder) {
      this.lastCylinder = cylinder;
      const ignition = this.cut > 0 ? 0.15 : 1;
      this.pulse += cfg.firing[cylinder] * ignition * (1 + (rng() - 0.5) * 0.35 * (1 - rev * 0.6));
    }
    if (this.cut > 0) this.cut--;
    this.pulse *= this.decay;
    this.soft += (this.pulse - this.soft) * 0.35;
    this.pop *= 1 - 55 / sr;
    this.release *= 1 - 7 / sr;

    const noise = rng() * 2 - 1;
    const source = this.soft * (1 + noise * cfg.roughness * (0.5 + throttle)) + this.pop * noise * 1.6;
    let body = 0;
    for (const pipe of this.pipes) body += pipe.filter.run(source) * pipe.gain;
    const exhaust = this.tone.run(Math.tanh(body * (2 + 4 * rev * rev + 2.6 * throttle)));

    this.whistle += (1300 + 2300 * this.boost) / sr;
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
      this.tone.tune(600 + 1900 * x + 2800 * throttle);
      this.wind.tune(400 + 1300 * x, 0.7);
    }
    const base = 78 * Math.pow(2, 2.4 * Math.pow(x, 0.85) + 0.22 * load);
    let sum = 0;
    ElectricVoice.PARTIALS.forEach(([ratio, gain], i) => {
      this.phases[i] = (this.phases[i] + (base * ratio) / this.sr) % 1;
      const bright = i > 2 ? 0.5 + throttle : 1;
      sum += Math.sin(TAU * this.phases[i]) * gain * bright;
    });
    this.throb = (this.throb + (2 + 5 * x) / this.sr) % 1;
    const pulse = 1 - (0.3 - 0.2 * x) * (0.5 + 0.5 * Math.sin(TAU * this.throb));
    const wind = this.wind.run(this.rng() * 2 - 1) * x * 0.45;
    const out = this.tone.run(Math.tanh(sum * (0.8 + 1.3 * throttle))) * pulse + wind;
    return out * (0.22 + 0.5 * x + 0.3 * throttle);
  }
}

/** Seconds between two farts; shrinks as the speed rises. */
export const fartInterval = (x: number) => 4.5 * Math.pow(0.18, Math.min(1, x));
export const fartLoudness = (x: number) => 0.3 + 0.7 * Math.min(1, x);

class FartVoice implements Voice {
  private wait = 0;
  private age = 0;
  private duration = 0;
  private level = 0;
  private pitch = 60;
  private bend = 0;
  private phase = 0;
  private jitter = 1;
  private flap = 1;
  private sputter = 0;
  private sputterRate = 10;
  private bubble = 0;
  private bubbleFreq = 300;
  private bubblePhase = 0;
  private filters: { filter: Bandpass; gain: number }[];

  constructor(private sr: number, private rng: Rng) {
    this.filters = (
      [[105, 1.2, 1.7], [250, 1.7, 1.5], [580, 2.2, 0.9], [1250, 2.2, 0.35]] as const
    ).map(([f, q, gain]) => ({ filter: new Bandpass(sr, f, q), gain }));
  }

  next({ x, load }: SynthInput): number {
    const { rng, sr } = this;
    const throttle = Math.max(0, load);
    if (x > 0.03) {
      this.wait -= (1 + throttle) / sr;
      if (this.wait <= 0 && this.age >= this.duration) {
        const interval = fartInterval(x) * (0.8 + rng() * 0.4);
        this.wait = interval;
        this.age = 0;
        this.duration = Math.min(interval * 0.85, 0.65 + rng() * 0.9);
        this.level = fartLoudness(x) * (0.88 + rng() * 0.12);
        this.pitch = 44 + rng() * 34 + 20 * x;
        this.bend = (rng() - 0.6) * 0.9;
        this.sputterRate = 7 + rng() * 7;
      }
    }

    let source = 0;
    if (this.age < this.duration) {
      const t = this.age / this.duration;
      const envelope = Math.min(1, this.age / 0.02) * Math.min(1, (1 - t) * 3.5);
      this.phase += (this.pitch * Math.pow(2, this.bend * t) * this.jitter) / sr;
      if (this.phase >= 1) {
        this.phase -= 1;
        // Skipped beats and uneven strokes keep the flutter loose.
        this.jitter = rng() < 0.14 ? 0.5 : 0.76 + rng() * 0.48;
        this.flap = 0.5 + rng() * 0.5;
      }
      this.sputter = (this.sputter + (this.sputterRate * (1 - 0.35 * t)) / sr) % 1;
      const depth = 0.3 + 0.55 * t;
      const gate = 1 - depth * (0.5 + 0.5 * Math.sin(TAU * this.sputter));
      const lips = Math.exp(-this.phase * 5) - 0.19;
      const spray = (rng() * 2 - 1) * 0.5 * Math.max(0, lips);

      // Bubbles: short blips with rising pitch make it sound wet.
      if (this.bubble < 0.05 && rng() < 45 / sr) {
        this.bubble = 0.5 + rng() * 0.5;
        this.bubbleFreq = 170 + rng() * 380;
      }
      source = ((lips + spray) * this.flap * gate + Math.sin(TAU * this.bubblePhase) * this.bubble * 0.4) * envelope;
      this.age += 1 / sr;
    }
    this.bubble *= 1 - 55 / sr;
    this.bubbleFreq *= 1 + 22 / sr;
    this.bubblePhase = (this.bubblePhase + this.bubbleFreq / sr) % 1;

    let out = 0;
    for (const { filter, gain } of this.filters) out += filter.run(source) * gain;
    return Math.tanh(out * 4.5) * this.level;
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

  constructor(private sr: number, private theme: ThemeId = 'lambo', private rng: Rng = Math.random) {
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
    // Revs follow more slowly than the throttle, like a heavy flywheel.
    const flywheel = 1 - Math.exp(-1 / (this.sr * 0.14));
    const fade = 1 / (this.sr * 0.06);
    const { input, target } = this;
    for (let i = 0; i < out.length; i++) {
      input.rev += (target.rev - input.rev) * flywheel;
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
    return new PistonVoice(this.sr, this.rng, PISTON_ENGINES[theme]);
  }
}
