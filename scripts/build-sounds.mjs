/**
 * Builds public/sounds/*.wav and src/audio/sounds.json from the raw recordings.
 * Usage: put mono 44.1 kHz WAVs of the sources listed in the README into aufnahmen/work,
 * then run `node scripts/build-sounds.mjs`.
 *
 * For the engines, the script follows the revs through the recording and stores the position
 * of every firing period, so the app can replay real engine cycles at any speed.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const SOURCE_RATE = 44100;
const RATE = 24000;
const root = new URL('../', import.meta.url);

function readWav(name) {
  const b = readFileSync(new URL(`aufnahmen/work/${name}.wav`, root));
  const start = b.indexOf('data') + 8;
  return Float32Array.from({ length: (b.length - start) >> 1 }, (_, i) => b.readInt16LE(start + i * 2) / 32768);
}

function writeWav(name, samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(new URL(`public/sounds/${name}.wav`, root), b);
}

/** Band-limited resampling with a windowed sinc. */
function resample(x) {
  const ratio = SOURCE_RATE / RATE;
  const cut = 0.94 / ratio;
  const half = 32;
  return Float32Array.from({ length: Math.floor(x.length / ratio) }, (_, i) => {
    const centre = i * ratio;
    let sum = 0;
    for (let k = Math.ceil(centre - half); k <= centre + half; k++) {
      const d = k - centre;
      const sinc = d === 0 ? cut : Math.sin(Math.PI * cut * d) / (Math.PI * d);
      sum += (x[k] ?? 0) * sinc * (0.5 + 0.5 * Math.cos((Math.PI * d) / half));
    }
    return sum;
  });
}

/** Evens out loudness; the app sets the final level from speed and load. */
function level(x, seconds, target, amount, maxGain = 12) {
  const c = 1 - Math.exp(-1 / (seconds * RATE));
  const energy = Float64Array.from(x, (v) => v * v);
  let s = energy[0];
  for (let i = 0; i < x.length; i++) energy[i] = s += c * (energy[i] - s);
  for (let i = x.length - 1; i >= 0; i--) energy[i] = s += c * (energy[i] - s);
  return x.map((v, i) => {
    const y = v * Math.min(maxGain, (target / Math.sqrt(energy[i] + 1e-9)) ** amount);
    return Math.abs(y) < 0.6 ? y : Math.sign(y) * (0.6 + 0.38 * Math.tanh((Math.abs(y) - 0.6) / 0.38));
  });
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len);
      const s = Math.sin((-2 * Math.PI * k) / len);
      for (let p = k; p < n; p += len) {
        const q = p + len / 2;
        const tr = re[q] * c - im[q] * s;
        const ti = re[q] * s + im[q] * c;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
    }
  }
}

/** Follows the base frequency with a harmonic comb and dynamic programming. */
function trackRevs(x, { lo, hi, comb, guide }) {
  const dec = 4;
  const rate = RATE / dec;
  const size = 8192;
  const hop = 30;
  const win = Math.round(0.095 * rate);
  const y = Float32Array.from({ length: Math.floor(x.length / dec) }, (_, i) => (x[i * dec] + x[i * dec + 1] + x[i * dec + 2] + x[i * dec + 3]) / 4);
  const steps = Math.round(48 * Math.log2(hi / lo));
  const freqs = Array.from({ length: steps }, (_, i) => lo * 2 ** (i / 48));
  const expected = (t) => {
    let i = 1;
    while (i < guide.length - 1 && guide[i][0] < t) i++;
    const [t0, f0] = guide[i - 1];
    const [t1, f1] = guide[i];
    return f0 * (f1 / f0) ** Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  };
  const back = [];
  let prev = null;
  for (let c = 0; c < y.length; c += hop) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let k = 0; k < win; k++) re[k] = (y[c - (win >> 1) + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / win));
    fft(re, im);
    const mag = re.map((v, k) => Math.hypot(v, im[k]));
    let mean = 1e-6;
    for (let k = 5; k < 1400; k++) mean += mag[k] / 1400;
    const at = (f) => {
      const p = (f / rate) * size;
      const i = Math.floor(p);
      return mag[i] + (mag[i + 1] - mag[i]) * (p - i);
    };
    const score = freqs.map((f) => {
      const fit = comb.reduce((sum, [h, w]) => sum + w * Math.log(1 + at(f * h) / mean), 0);
      return fit - (guide ? 30 * Math.log2(f / expected((c * dec) / RATE)) ** 2 : 0);
    });
    if (!prev) {
      prev = score;
      continue;
    }
    const from = new Int16Array(steps);
    prev = score.map((v, i) => {
      let best = -Infinity;
      for (let j = Math.max(0, i - 2); j <= Math.min(steps - 1, i + 2); j++) {
        const total = prev[j] - 0.02 * Math.abs(i - j);
        if (total > best) {
          best = total;
          from[i] = j;
        }
      }
      return best + v;
    });
    back.push(from);
  }
  let i = prev.indexOf(Math.max(...prev));
  const path = [i];
  for (let t = back.length - 1; t >= 0; t--) path.push((i = back[t][i]));
  path.reverse();
  const smooth = path.map((_, n) => {
    let sum = 0;
    let weight = 0;
    for (let k = -4; k <= 4; k++) {
      const p = path[n + k];
      if (p === undefined) continue;
      sum += p * (5 - Math.abs(k));
      weight += 5 - Math.abs(k);
    }
    return lo * 2 ** (sum / weight / 48);
  });
  return (sample) => {
    const p = Math.min(smooth.length - 1.001, sample / (hop * dec));
    const n = Math.floor(p);
    return smooth[n] + (smooth[n + 1] - smooth[n]) * (p - n);
  };
}

/** Positions of successive periods, phase-locked to one strong harmonic. */
function markPeriods(x, revs, start, end, harmonic) {
  const phase = new Float64Array(end - start);
  for (let i = 1; i < phase.length; i++) phase[i] = phase[i - 1] + revs(start + i) / RATE;
  const step = 240;
  const half = Math.round(0.05 * RATE);
  const offsets = [];
  let last = 0;
  for (let c = 0; c < phase.length; c += step) {
    let re = 0;
    let im = 0;
    for (let k = Math.max(0, c - half); k < Math.min(phase.length, c + half); k++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * (k - c)) / half);
      const a = 2 * Math.PI * harmonic * phase[k];
      re += x[start + k] * w * Math.cos(a);
      im -= x[start + k] * w * Math.sin(a);
    }
    let angle = Math.atan2(im, re) / (2 * Math.PI);
    angle += Math.round(last - angle);
    offsets.push((last = angle));
  }
  const marks = [];
  let next = null;
  for (let i = 0; i < phase.length; i++) {
    const p = i / step;
    const n = Math.min(offsets.length - 2, Math.floor(p));
    const locked = phase[i] + (offsets[n] + (offsets[n + 1] - offsets[n]) * Math.min(1, p - n)) / harmonic;
    next ??= Math.ceil(locked);
    if (locked >= next) {
      marks.push(start + i);
      next++;
    }
  }
  return marks;
}

function buildEngine(name, { source, offset = 0, duration, revs, segments, harmonic, pops = [] }) {
  const all = resample(readWav(source));
  const clip = all.slice(Math.round(offset * RATE), Math.round((offset + duration) * RATE));
  const track = trackRevs(clip, revs);
  const flat = level(clip, 0.05, 0.2, 0.9);
  const audio = [];
  const out = [];
  for (const [kind, from, to] of segments) {
    const start = Math.round((from - offset) * RATE);
    const end = Math.round((to - offset) * RATE);
    const marks = markPeriods(flat, track, start, end, harmonic);
    out.push({ kind, marks: marks.map((m) => m - start + audio.length) });
    for (let i = start; i < end; i++) audio.push(flat[i]);
  }
  const clips = pops.map(([file, from, to]) => {
    const part = shape(resample(readWav(file)).slice(Math.round(from * RATE), Math.round(to * RATE)), 0.004, 0.09, 0.95);
    const range = [audio.length, audio.length + part.length];
    audio.push(...part);
    return range;
  });
  writeWav(name, audio);
  for (const { kind, marks } of out) {
    const f = marks.slice(1).map((m, i) => RATE / (m - marks[i]));
    console.log(name, kind.padEnd(5), String(marks.length).padStart(4), 'Perioden', Math.min(...f).toFixed(0), '-', Math.max(...f).toFixed(0), 'Hz');
  }
  return { segments: out, clips };
}

function shape(x, fadeIn, fadeOut, peak) {
  const max = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return x.map((v, i) => (v / max) * peak * Math.min(1, i / (fadeIn * RATE)) * Math.min(1, (x.length - 1 - i) / (fadeOut * RATE)));
}

function buildClips(name, clips) {
  const cache = {};
  const audio = [];
  const ranges = clips.map(([source, from, to]) => {
    cache[source] ??= resample(readWav(source));
    const part = shape(cache[source].slice(Math.round(from * RATE), Math.round(to * RATE)), 0.004, 0.06, 1);
    const loud = shape(level(part, 0.12, 0.26, 0.55, 4), 0.002, 0.03, 0.97);
    const range = [audio.length, audio.length + loud.length];
    audio.push(...loud);
    return range;
  });
  writeWav(name, audio);
  return { clips: ranges };
}

const EXHAUST_POPS = [['v8-505321', 1.03, 1.3], ['v8-505321', 3.5, 3.85]];

const sounds = {
  rate: RATE,
  lambo: buildEngine('lambo', {
    source: 'v12-ng',
    offset: 5,
    duration: 25,
    revs: { lo: 38, hi: 400, comb: [[1, 1], [2, 1.6], [3, 0.6], [4, 1], [6, 0.5]] },
    harmonic: 2,
    segments: [
      ['idle', 6.2, 9.4],
      ['up', 19.7, 20.12], ['down', 20.12, 20.85],
      ['up', 21.62, 22.02], ['down', 22.02, 22.7],
      ['up', 23.3, 23.68], ['down', 23.68, 24.25],
      ['up', 24.42, 24.75], ['down', 24.75, 25.5],
      ['up', 25.6, 25.92], ['down', 25.92, 26.55],
      ['up', 27.98, 28.25], ['down', 28.25, 28.85],
    ],
    pops: EXHAUST_POPS,
  }),
  eres6: buildEngine('eres6', {
    source: 'v8-505321',
    duration: 6.2,
    revs: {
      lo: 50,
      hi: 420,
      comb: [[0.375, 0.7], [0.625, 0.7], [1, 1.2], [1.5, 0.7], [2, 0.5]],
      guide: [[0, 60], [0.42, 60], [0.62, 180], [0.9, 150], [1.4, 90], [1.65, 130], [2, 195], [2.3, 170], [2.7, 110], [2.95, 190], [3.27, 367], [3.5, 320], [3.8, 187], [4.5, 122], [5.6, 58], [6.2, 60]],
    },
    harmonic: 1,
    segments: [
      ['idle', 0.03, 0.43], ['idle', 5.5, 6.17],
      ['up', 0.4, 0.75], ['up', 1.55, 2.1], ['up', 2.75, 3.4],
      ['down', 0.75, 1.5], ['down', 3.6, 5.5],
    ],
    pops: EXHAUST_POPS,
  }),
  posche: buildEngine('posche', {
    source: 'b6-55727',
    duration: 9,
    revs: {
      lo: 34,
      hi: 120,
      comb: [[1, 1], [2, 1.6], [3, 0.6], [4, 0.8], [5, 0.5]],
      guide: [[1.9, 40], [2.3, 47], [3.3, 60], [4.5, 65], [5, 67], [6, 78], [7, 91], [7.3, 94]],
    },
    harmonic: 2,
    segments: [['idle', 1.95, 2.6], ['up', 2.4, 4.5], ['up', 4.3, 7.15]],
    pops: EXHAUST_POPS,
  }),
  volt: buildClips('volt', [['ev-761685', 0.06, 5.12]]),
  furz: buildClips('furz', [
    ['furz-555418', 0.08, 1.18],
    ['furz-465486', 0, 1.4],
    ['furz-381948', 0.08, 1.7],
    ['furz-685269', 0.55, 1.8],
    ['furz-405902', 2.2, 2.75],
    ['furz-405902', 2.92, 3.68],
    ['furz-405902', 3.78, 4.95],
    ['furz-405870', 0.22, 1.45],
    ['furz-405870', 1.45, 2.35],
    ['furz-405870', 2.48, 3.95],
    ['furz-405902', 0, 1.95],
    ['furz-183551', 0.05, 2.75],
  ]),
};
writeFileSync(new URL('src/audio/sounds.json', root), JSON.stringify(sounds) + '\n');
