import { parseBank } from './bank';
import type { EngineMessage } from './engine.worklet';
import type { SynthInput, ThemeId } from './synth';
import workletUrl from './engine.worklet.ts?worker&url';

const ALL_THEMES: ThemeId[] = ['lambo', 'eres6', 'posche', 'volt', 'furz'];

export class Player {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private ready: Promise<void> | null = null;
  private banks = new Map<ThemeId, Promise<void>>();
  private sleepTimer = 0;
  private playing = false;
  private generation = 0;
  private theme: ThemeId = 'lambo';

  constructor(private onAudioState: (needsTap: boolean) => void = () => {}) {}

  /** Must be called directly from a tap, otherwise browsers keep audio locked. */
  async start(theme: ThemeId): Promise<void> {
    this.playing = true;
    this.theme = theme;
    const generation = ++this.generation;
    clearTimeout(this.sleepTimer);
    if (!this.ctx) {
      // Without this, the iPhone mute switch silences Web Audio.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx.addEventListener('statechange', () => {
        this.reportState();
        if (this.playing && this.ctx?.state !== 'running' && document.visibilityState === 'visible') this.recover();
      });
    }
    this.recover();
    this.ready ??= this.load(this.ctx).catch((error) => {
      this.ready = null;
      throw error;
    });
    await this.ready;
    if (!this.playing || generation !== this.generation) return;
    this.send({ on: true });
    await this.applyTheme(generation);
    // The other recordings follow in the background, so switching is instant.
    for (const other of ALL_THEMES) {
      void this.loadBank(other).catch((error: unknown) => console.warn(`Sound ${other} konnte nicht vorgeladen werden.`, error));
    }
  }

  stop() {
    this.playing = false;
    ++this.generation;
    this.send({ on: false });
    this.reportState();
    clearTimeout(this.sleepTimer);
    this.sleepTimer = window.setTimeout(() => {
      if (!this.playing) void this.ctx?.suspend().catch((error: unknown) => console.warn('Ton konnte nicht pausiert werden.', error));
    }, 250);
  }

  /** Phone calls and app switches can interrupt the audio context. */
  recover() {
    if (!this.playing || !this.ctx) return;
    this.reportState();
    if (this.ctx.state === 'running') return;
    void this.ctx.resume().then(
      () => this.reportState(),
      (error: unknown) => {
        console.warn('Ton konnte nicht fortgesetzt werden.', error);
        this.reportState();
      },
    );
  }

  /** Resolves once the theme can be heard. */
  async setTheme(theme: ThemeId): Promise<void> {
    this.theme = theme;
    await this.applyTheme(this.generation);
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

  private async applyTheme(generation: number) {
    await this.ready;
    if (!this.playing || generation !== this.generation) return;
    const theme = this.theme;
    await this.loadBank(theme);
    if (this.playing && generation === this.generation && theme === this.theme) this.send({ theme });
  }

  private reportState() {
    this.onAudioState(this.playing && this.ctx !== null && this.ctx.state !== 'running');
  }

  private loadBank(theme: ThemeId): Promise<void> {
    let loading = this.banks.get(theme);
    if (!loading) {
      loading = this.fetchBank(theme).catch((error) => {
        this.banks.delete(theme);
        throw error;
      });
      this.banks.set(theme, loading);
    }
    return loading;
  }

  private async fetchBank(theme: ThemeId) {
    const response = await fetch(`${import.meta.env.BASE_URL}sounds/${theme}.wav`);
    if (!response.ok) throw new Error(`Sound ${theme}: HTTP ${response.status}`);
    this.send({ bank: { theme, data: parseBank(theme, await response.arrayBuffer()) } });
  }

  private send(message: EngineMessage) {
    this.node?.port.postMessage(message);
  }
}
