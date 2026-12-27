import { describe, expect, it, vi } from 'vitest';
import { ChannelCheck } from './ChannelCheck';

describe('speaker channel check', () => {
  it.each([
    ['left', 'right', 'matched'],
    ['right', 'left', 'reversed'],
    ['both', 'both', 'both'],
    ['neither', 'neither', 'silent'],
    ['left', 'left', 'inconsistent'],
    ['both', 'neither', 'inconsistent'],
  ] as const)('reports %s then %s as %s only after both answers', async (first, second, outcome) => {
    const play = vi.fn(async () => 'finished' as const);
    const check = new ChannelCheck(play, vi.fn(), vi.fn());
    await check.start();
    await check.next();
    check.answer(first);
    const partial = check.current;
    check.answer(second);
    await check.replay();
    expect(check.current).toBe(partial);
    expect(play.mock.calls).toEqual([['left']]);
    await check.next();
    await check.replay();
    expect(play.mock.calls).toEqual([['left'], ['right'], ['right']]);
    check.answer(second);
    expect(check.current).toEqual({ phase: 'complete', step: 2, answers: [first, second], outcome });
    expect(partial).toEqual({ phase: 'next', step: 1, answers: [first], outcome: null });
    await check.start();
    expect(check.current).toEqual({ phase: 'answer', step: 1, answers: [], outcome: null });
  });

  it('requires a finished replay after a muted, failed or stopped tone', async () => {
    const play = vi.fn<ConstructorParameters<typeof ChannelCheck>[0]>()
      .mockResolvedValueOnce('finished').mockResolvedValueOnce('muted')
      .mockRejectedValueOnce(new Error()).mockResolvedValueOnce('stopped').mockResolvedValueOnce('finished');
    const check = new ChannelCheck(play, vi.fn(), vi.fn());
    await check.start();
    check.answer('left');
    await check.next();
    for (const phase of ['muted', 'error', 'interrupted']) {
      check.answer('right');
      expect(check.current).toEqual({ phase, step: 2, answers: ['left'], outcome: null });
      await check.replay();
    }
    check.answer('right');
    expect(check.current.outcome).toBe('matched');
    expect(play.mock.calls).toEqual([['left'], ['right'], ['right'], ['right'], ['right']]);
  });

  it('ignores duplicate starts, premature answers and stale completions after interruption or reset', async () => {
    const finish: (() => void)[] = [];
    const play = vi.fn(() => new Promise<'finished'>(resolve => finish.push(() => resolve('finished'))));
    const stop = vi.fn();
    const changed = vi.fn();
    const check = new ChannelCheck(play, stop, changed);
    const idle = check.current;
    const first = check.start();
    void check.start();
    void check.replay();
    check.answer('left');
    expect(play).toHaveBeenCalledTimes(1);
    expect(check.current.phase).toBe('playing');
    check.interrupt();
    expect(check.current.phase).toBe('interrupted');
    const replay = check.replay();
    finish[0]!();
    await first;
    expect(check.current.phase).toBe('playing');
    check.cancel();
    expect(stop).toHaveBeenCalledTimes(2);
    changed.mockClear();
    finish[1]!();
    await replay;
    expect(check.current).toEqual(idle);
    expect(changed).not.toHaveBeenCalled();
  });
});
