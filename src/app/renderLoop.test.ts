import { afterEach, expect, it, vi } from 'vitest';
import { RenderLoop } from './renderLoop';

afterEach(() => vi.unstubAllGlobals());

it('sleeps at rest, coalesces wakeups and excludes idle time on resume', () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  const update = vi.fn(() => false);
  const loop = new RenderLoop(update);
  loop.start();
  frames.shift()!(10);
  expect(frames).toHaveLength(0);
  loop.wake();
  loop.wake();
  expect(frames).toHaveLength(1);
  frames.shift()!(5000);
  expect(update).toHaveBeenLastCalledWith({ nowMs: 5000, deltaSeconds: 0 });
  loop.stop();
  loop.wake();
  expect(frames).toHaveLength(0);
});
