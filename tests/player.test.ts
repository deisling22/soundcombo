import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineMessage } from '../src/audio/engine.worklet';
import { Player } from '../src/audio/player';

class FakeContext extends EventTarget {
  state: AudioContextState = 'suspended';
  destination = {};
  audioWorklet = { addModule: vi.fn(() => Promise.resolve()) };
  resume = vi.fn(() => new Promise<void>(() => {}));
  suspend = vi.fn(() => Promise.resolve());
}

class FakeNode {
  static messages: EngineMessage[] = [];
  port = { postMessage: (message: EngineMessage) => FakeNode.messages.push(message) };
  connect() {}
}

let context: FakeContext;

beforeEach(() => {
  vi.useFakeTimers();
  FakeNode.messages = [];
  context = new FakeContext();
  vi.stubGlobal('AudioContext', class { constructor() { return context; } });
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(46) })));
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Player', () => {
  it('prepares playback even if the browser leaves resume pending during a permission prompt', async () => {
    const state = vi.fn();
    const player = new Player(state);
    await player.start('lambo');

    expect(context.resume).toHaveBeenCalled();
    expect(FakeNode.messages).toContainEqual({ on: true });
    expect(FakeNode.messages).toContainEqual({ theme: 'lambo' });
    expect(state).toHaveBeenLastCalledWith(true);

    context.state = 'running';
    context.dispatchEvent(new Event('statechange'));
    expect(state).toHaveBeenLastCalledWith(false);
    player.stop();
    expect(state).toHaveBeenLastCalledWith(false);
  });

  it('retries interruptions and allows another user gesture to resume audio', async () => {
    const state = vi.fn();
    const player = new Player(state);
    await player.start('lambo');
    context.state = 'running';
    context.dispatchEvent(new Event('statechange'));
    context.state = 'suspended';
    context.dispatchEvent(new Event('statechange'));
    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(state).toHaveBeenLastCalledWith(true);
    player.recover();
    expect(context.resume).toHaveBeenCalledTimes(3);
  });

  it('keeps the most recently selected theme while the worklet is loading', async () => {
    let finish!: () => void;
    context.audioWorklet.addModule.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const player = new Player();
    const start = player.start('lambo');
    const select = player.setTheme('posche');
    finish();
    await Promise.all([start, select]);
    expect(FakeNode.messages.filter((message) => message.theme)).toEqual([{ theme: 'posche' }, { theme: 'posche' }]);
    expect(FakeNode.messages.some((message) => message.bank?.theme === 'posche')).toBe(true);
  });

  it('does not turn playback on after it was stopped while loading', async () => {
    let finish!: () => void;
    context.audioWorklet.addModule.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const player = new Player();
    const start = player.start('lambo');
    player.stop();
    finish();
    await start;
    expect(FakeNode.messages).not.toContainEqual({ on: true });
  });
});
