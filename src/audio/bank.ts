import type { ThemeId } from './synth';
import sounds from './sounds.json';

export interface Segment {
  kind: string;
  /** Sample position of every firing period. */
  marks: number[];
}

/** A theme's recording together with the positions needed to replay it. */
export interface SoundBank {
  rate: number;
  samples: Float32Array;
  segments: Segment[];
  clips: number[][];
}

const WAV_HEADER = 44;

export function parseBank(theme: ThemeId, wav: ArrayBuffer): SoundBank {
  const pcm = new DataView(wav, WAV_HEADER);
  const samples = new Float32Array(pcm.byteLength >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = pcm.getInt16(i * 2, true) / 32768;
  const info: { segments?: Segment[]; clips?: number[][] } = sounds[theme];
  return { rate: sounds.rate, samples, segments: info.segments ?? [], clips: info.clips ?? [] };
}
