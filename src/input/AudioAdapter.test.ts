import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioAdapter } from './AudioAdapter';
import { TONES } from './speakerSounds';

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const node = () => ({ connect: (next: unknown) => next, disconnect: vi.fn() });
  const param = () => ({
    value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(),
  });
  const clock = { currentTime: 4 };
  const context = {
    ...clock, resume: vi.fn(async () => {}), close: vi.fn(async () => {}),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createStereoPanner: vi.fn(() => ({ ...node(), pan: param() })),
    createOscillator: vi.fn(() => ({
      ...node(), context: clock, frequency: param(), start: vi.fn(), stop: vi.fn(),
      onended: null as (() => void) | null,
    })),
  };
  const AudioContext = function () { return context; };
  vi.stubGlobal('window', { AudioContext });
  vi.stubGlobal('AudioContext', AudioContext);
  const audio = new AudioAdapter();
  audio.enter();
  return { audio, context, sources: context.createOscillator.mock.results };
}

describe('single channel reference', () => {
  it('plays identical quiet tones once on opposite sides and preserves manual looping', async () => {
    const { audio, context, sources } = setup();
    audio.looping = true;
    for (const [index, side] of (['left', 'right'] as const).entries()) {
      const result = audio.playReference(side);
      await Promise.resolve();
      const source = sources[index]!.value;
      expect(source.frequency.value).toBe(440);
      expect(source.start).toHaveBeenCalledWith(4);
      expect(source.stop).toHaveBeenCalledWith(5);
      const gain = context.createGain.mock.results[index + 1]!.value;
      expect(gain.channelCount).toBe(1);
      expect(gain.gain.linearRampToValueAtTime.mock.calls).toEqual([[0.04, 4.03], [0, 5]]);
      const panner = context.createStereoPanner.mock.results[index]!.value;
      expect(panner.pan.setValueAtTime).toHaveBeenCalledWith(index ? 1 : -1, 4);
      source.onended();
      expect(await result).toBe('finished');
      expect(audio.snapshot().output).toBe(false);
    }
    expect(sources).toHaveLength(2);
    expect(audio.looping).toBe(true);
    await audio.play('both', TONES[0]!);
    audio.setVolume(0);
    sources[2]!.value.onended();
    expect(sources).toHaveLength(4);
    audio.exit();
  });

  it.each(['stop', 'exit', 'mute', 'replace'])('settles during resume on %s and ignores late resume', async action => {
    const { audio, context, sources } = setup();
    let resume!: () => void;
    context.resume.mockReturnValueOnce(new Promise<void>(resolve => { resume = resolve; }));
    const result = audio.playReference('left');
    if (action === 'stop') audio.stopOutput();
    if (action === 'exit') audio.exit();
    if (action === 'mute') audio.setVolume(0);
    if (action === 'replace') await audio.play('right', TONES[0]!);
    expect(await result).toBe(action === 'mute' ? 'muted' : 'stopped');
    resume();
    await Promise.resolve();
    expect(sources).toHaveLength(action === 'replace' ? 1 : 0);
    expect(audio.snapshot().loading).toBe(false);
    audio.exit();
  });

  it('ignores a stale end event after replacement and stops immediately on mute', async () => {
    const { audio, sources } = setup();
    const first = audio.playReference('left');
    await Promise.resolve();
    const lateEnd = sources[0]!.value.onended;
    const second = audio.playReference('right');
    expect(await first).toBe('stopped');
    lateEnd();
    expect(audio.snapshot().channel).toBe('right');
    audio.setVolume(0);
    expect(await second).toBe('muted');
    expect(sources[1]!.value.disconnect).toHaveBeenCalledOnce();
    expect(audio.snapshot().output).toBe(false);
    expect(await audio.playReference('left')).toBe('muted');
    expect(sources).toHaveLength(2);
    audio.exit();
  });

  it('reports unsupported audio, resume failures and source failures', async () => {
    const { audio, context } = setup();
    context.resume.mockRejectedValueOnce({ name: 'NotAllowedError' });
    expect(await audio.playReference('left')).toBe('error');
    expect(audio.snapshot().error).toBe('permission-denied');
    context.createOscillator.mockImplementationOnce(() => { throw new Error(); });
    expect(await audio.playReference('right')).toBe('error');
    expect(audio.snapshot()).toMatchObject({ loading: false, output: false, error: 'unknown' });
    vi.stubGlobal('window', {});
    expect(await audio.playReference('left')).toBe('error');
    expect(audio.snapshot().error).toBe('unsupported');
    audio.exit();
  });
});
