import type { SoundBank } from './bank';
import { ElectricVoice, ENGINES, EngineVoice, FartVoice, type Rng, type SynthInput, type Voice } from './voices';

export type { SynthInput } from './voices';
export type ThemeId = 'lambo' | 'eres6' | 'posche' | 'volt' | 'furz';

/** Mixes the chosen theme and fades between themes without clicks. */
export class EngineSynth {
  private banks = new Map<ThemeId, SoundBank>();
  private voice: Voice | null = null;
  private pending: ThemeId | null = null;
  private input: SynthInput = { rev: 0, load: 0, x: 0, gear: 0 };
  private target: SynthInput = { ...this.input };
  private on = false;
  private gain = 0;
  private dcIn = 0;
  private dcOut = 0;

  constructor(private sr: number, private theme: ThemeId = 'lambo', private rng: Rng = Math.random) {}

  setBank(theme: ThemeId, bank: SoundBank) {
    this.banks.set(theme, bank);
    if (theme === this.theme && !this.voice) this.voice = this.create(theme);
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

      const audible = this.on && this.pending === null && this.voice !== null;
      this.gain = Math.min(1, Math.max(0, this.gain + (audible ? fade : -fade)));
      if (this.gain === 0 || !this.voice) {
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

  /** Stays silent until the theme's recording has been loaded. */
  private create(theme: ThemeId): Voice | null {
    const bank = this.banks.get(theme);
    if (!bank) return null;
    if (theme === 'volt') return new ElectricVoice(this.sr, this.rng, bank);
    if (theme === 'furz') return new FartVoice(this.sr, this.rng, bank);
    return new EngineVoice(this.sr, this.rng, bank, ENGINES[theme]);
  }
}
