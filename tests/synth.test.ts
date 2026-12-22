import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBank } from '../src/audio/bank';
import { EngineSynth, type SynthInput, type ThemeId } from '../src/audio/synth';
import { fartInterval, fartLoudness } from '../src/audio/voices';

const SR = 44100;
const THEMES = ['lambo', 'eres6', 'posche', 'volt', 'furz'] as const;

const load = (theme: ThemeId) => {
  const file = readFileSync(new URL(`../public/sounds/${theme}.wav`, import.meta.url));
  return parseBank(theme, new Uint8Array(file).buffer);
};
const banks = Object.fromEntries(THEMES.map((theme) => [theme, load(theme)])) as Record<ThemeId, ReturnType<typeof load>>;

const seeded = () => {
  let s = 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const create = (theme: ThemeId) => {
  const synth = new EngineSynth(SR, theme, seeded());
  synth.setBank(theme, banks[theme]);
  synth.setOn(true);
  return synth;
};
const render = (theme: ThemeId, input: SynthInput, seconds = 6) => {
  const synth = create(theme);
  synth.setInput(input);
  const out = new Float32Array(SR * seconds);
  synth.render(out);
  return out.subarray(SR / 2);
};
const rms = (b: Float32Array) => Math.sqrt(b.reduce((a, v) => a + v * v, 0) / b.length);

/** Strength of one frequency relative to the whole signal. */
const tone = (b: Float32Array, hz: number) => {
  let re = 0;
  let im = 0;
  b.forEach((v, i) => {
    re += v * Math.cos((2 * Math.PI * hz * i) / SR);
    im += v * Math.sin((2 * Math.PI * hz * i) / SR);
  });
  return Math.hypot(re, im) / b.length / rms(b);
};

const idle = { rev: 0, load: 0, x: 0, gear: 0 };
const cruise = { rev: 0.5, load: 0, x: 0.5, gear: 2 };
const push = { rev: 0.6, load: 0.8, x: 0.55, gear: 2 };
const top = { rev: 1, load: 0.1, x: 1, gear: 3 };

describe('EngineSynth', () => {
  it.each(THEMES)('%s gets louder with speed without clipping', (theme) => {
    const levels = [idle, cruise, push, top].map((input) => render(theme, input));
    const r = levels.map(rms);
    if (process.env.REPORT) console.log(theme, 'rms', r.map((v) => v.toFixed(3)).join(' '));
    for (const buffer of levels) {
      expect(buffer.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    }
    expect(r[1]).toBeGreaterThan(r[0]);
    expect(r[2]).toBeGreaterThan(r[1] * 1.1);
    expect(r[3]).toBeGreaterThan(r[1]);
    expect(r[3]).toBeGreaterThan(0.12);
  });

  it.each([
    ['lambo', 37, 124],
    ['eres6', 53, 205],
    ['posche', 34, 150],
  ] as const)('%s follows the revs and keeps the engine tone in phase', (theme, low, high) => {
    for (const rev of [0, 0.5, 1]) {
      const hz = low + (high - low) * rev;
      const sound = render(theme, { ...cruise, rev });
      const strongest = Math.max(...[1, 2, 4].map((h) => tone(sound, hz * h)));
      const beside = Math.max(...[1, 2, 4].map((h) => tone(sound, hz * h * 1.09)));
      if (process.env.REPORT) console.log(theme, rev, 'tone', strongest.toFixed(3), 'beside', beside.toFixed(3));
      expect(strongest).toBeGreaterThan(beside * 3);
    }
  });

  it.each(['lambo', 'eres6', 'posche'] as const)('%s never drops out while the revs sweep', (theme) => {
    const synth = create(theme);
    const block = new Float32Array(SR * 0.04);
    const levels: number[] = [];
    for (let i = 0; i < 300; i++) {
      const rev = 0.5 - 0.5 * Math.cos(i / 22);
      synth.setInput({ rev, load: Math.sin(i / 22), x: 0.5, gear: 1 });
      synth.render(block);
      if (i > 10) levels.push(rms(block));
    }
    if (process.env.REPORT) console.log(theme, 'sweep', Math.min(...levels).toFixed(3), Math.max(...levels).toFixed(3));
    expect(Math.min(...levels)).toBeGreaterThan(0.03);
  });

  it('farts more often and louder with speed, and not at standstill', () => {
    expect(fartInterval(0.2)).toBeGreaterThan(fartInterval(0.6));
    expect(fartInterval(1)).toBeLessThan(1);
    expect(fartLoudness(1)).toBeGreaterThan(fartLoudness(0.2));
    expect(rms(render('furz', idle))).toBe(0);
  });

  it('is silent when switched off or while the recording is still loading', () => {
    const out = new Float32Array(1000);
    const synth = new EngineSynth(SR);
    synth.setOn(true);
    synth.render(out);
    expect(out.every((v) => v === 0)).toBe(true);
    synth.setOn(false);
    synth.setBank('lambo', banks.lambo);
    synth.render(out);
    expect(out.every((v) => v === 0)).toBe(true);
  });

  it('starts a theme whose recording arrives after it was chosen', () => {
    const synth = create('lambo');
    const out = new Float32Array(SR);
    synth.render(out);
    synth.setTheme('eres6');
    synth.render(out);
    expect(out.subarray(SR / 2).every((v) => v === 0)).toBe(true);
    synth.setBank('eres6', banks.eres6);
    synth.render(out);
    expect(rms(out)).toBeGreaterThan(0.03);
  });
});
