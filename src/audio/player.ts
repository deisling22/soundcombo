import type { EngineMessage } from './engine.worklet';
import type { SynthInput, ThemeId } from './synth';
import workletUrl from './engine.worklet.ts?worker&url';

export class Player {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private ready: Promise<void> | null = null;
  private sleepTimer = 0;
  private playing = false;

  /** Must be called directly from a tap, otherwise browsers keep audio locked. */
  async start(theme: ThemeId): Promise<void> {
    this.playing = true;
    clearTimeout(this.sleepTimer);
    if (!this.ctx) {
      // Without this, the iPhone mute switch silences Web Audio.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
    }
    const resumed = this.ctx.resume();
    this.ready ??= this.load(this.ctx).catch((error) => {
      this.ready = null;
      throw error;
    });
    await Promise.all([this.ready, resumed]);
    this.send({ theme, on: this.playing });
  }

  stop() {
    this.playing = false;
    this.send({ on: false });
    clearTimeout(this.sleepTimer);
    this.sleepTimer = window.setTimeout(() => void this.ctx?.suspend(), 250);
  }

  /** Phone calls and app switches can interrupt the audio context. */
  recover() {
    if (this.playing) void this.ctx?.resume();
  }

  setTheme(theme: ThemeId) {
    this.send({ theme });
  }

  setInput(input: SynthInput) {
    this.send({ input });
  }

  private async load(ctx: AudioContext) {
    await ctx.audioWorklet.addModule(workletUrl);
    this.node = new AudioWorkletNode(ctx, 'soundcombo-engine', {
      numberOfInputs: 0,
      outputChannelCount: [2],
    });
    this.node.connect(ctx.destination);
  }

  private send(message: EngineMessage) {
    this.node?.port.postMessage(message);
  }
}
