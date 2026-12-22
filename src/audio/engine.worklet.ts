import type { SoundBank } from './bank';
import { EngineSynth, type SynthInput, type ThemeId } from './synth';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

export type EngineMessage = {
  bank?: { theme: ThemeId; data: SoundBank };
  theme?: ThemeId;
  input?: SynthInput;
  on?: boolean;
};

registerProcessor(
  'soundcombo-engine',
  class extends AudioWorkletProcessor {
    private synth = new EngineSynth(sampleRate);

    constructor() {
      super();
      this.port.onmessage = ({ data }: MessageEvent<EngineMessage>) => {
        if (data.bank) this.synth.setBank(data.bank.theme, data.bank.data);
        if (data.theme) this.synth.setTheme(data.theme);
        if (data.input) this.synth.setInput(data.input);
        if (data.on !== undefined) this.synth.setOn(data.on);
      };
    }

    process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
      const [first, ...rest] = outputs[0];
      this.synth.render(first);
      for (const channel of rest) channel.set(first);
      return true;
    }
  },
);
