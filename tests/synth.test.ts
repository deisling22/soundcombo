import { describe, expect, it } from 'vitest';
import { EngineSynth, fartInterval, fartLoudness, type SynthInput, type ThemeId } from '../src/audio/synth';

const SR = 44100;
const seeded = () => {
  let s = 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const render = (theme: ThemeId, input: SynthInput, seconds = 4) => {
  const synth = new EngineSynth(SR, theme, seeded());
  synth.setOn(true);
  synth.setInput(input);
  const out = new Float32Array(SR * seconds);
  synth.render(out);
  return out.subarray(SR / 2);
};
const rms = (b: Float32Array) => Math.sqrt(b.reduce((a, v) => a + v * v, 0) / b.length);
const crossings = (b: Float32Array) =>
  (b.reduce((n, v, i) => n + (i && v >= 0 !== b[i - 1] >= 0 ? 1 : 0), 0) / b.length) * SR;

const idle = { rev: 0, load: 0, x: 0, gear: 0 };
const cruise = { rev: 0.5, load: 0, x: 0.5, gear: 2 };
const push = { rev: 0.6, load: 0.8, x: 0.55, gear: 2 };
const top = { rev: 1, load: 0.1, x: 1, gear: 4 };

describe('EngineSynth', () => {
  it.each(['toro', 'avant', 'volt', 'furz'] as const)('%s gets louder with speed without clipping', (theme) => {
    const levels = [idle, cruise, push, top].map((input) => render(theme, input));
    const r = levels.map(rms);
    if (process.env.REPORT) {
      console.log(theme, 'rms', r.map((v) => v.toFixed(3)).join(' '), 'zc', levels.map((l) => crossings(l).toFixed(0)).join(' '));
    }
    for (const buffer of levels) {
      expect(buffer.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    }
    expect(r[1]).toBeGreaterThan(r[0]);
    expect(r[2]).toBeGreaterThan(r[1] * 1.1);
    expect(r[3]).toBeGreaterThan(r[1]);
    expect(r[3]).toBeGreaterThan(0.12);
  });

  it('farts more often and louder with speed, and not at standstill', () => {
    expect(fartInterval(0.2)).toBeGreaterThan(fartInterval(0.6));
    expect(fartInterval(1)).toBeLessThan(0.3);
    expect(fartLoudness(1)).toBeGreaterThan(fartLoudness(0.2));
    expect(rms(render('furz', idle))).toBe(0);
  });

  it('is silent when switched off', () => {
    const out = new Float32Array(1000);
    new EngineSynth(SR).render(out);
    expect(out.every((v) => v === 0)).toBe(true);
  });
});
