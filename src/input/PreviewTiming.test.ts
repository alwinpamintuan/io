import { expect, it } from 'vitest';
import { PreviewTiming } from './PreviewTiming';

function fakeVideo() {
  let id = 0;
  const pending = new Map<number, (time: number) => void>();
  const video = {
    requestVideoFrameCallback(callback: (time: number) => void) {
      pending.set(id, callback);
      return id++;
    },
    cancelVideoFrameCallback(handle: number) {
      pending.delete(handle);
    },
  } as HTMLVideoElement;
  function frame(time: number) {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(time);
  }
  return { video, frame, pending };
}

it('counts callbacks inside five seconds and measures waits independently of polls', () => {
  const check = new PreviewTiming();
  const { video, frame, pending } = fakeVideo();
  check.start(video, 10000);
  const initial = check.current;
  check.poll(9995);
  frame(9999);
  frame(10100);
  check.poll(10250);
  expect(check.current).toBe(initial);
  for (let now = 10500; now <= 15000; now += 250) {
    if (now === 11000 || now === 14000 || now === 15000) frame(now);
    check.poll(now);
    if (now === 11000) expect(check.current).toEqual({ phase: 'running', secondsLeft: 4 });
  }
  expect(pending.size).toBe(0);
  check.interrupt();
  expect(check.current).toEqual({ phase: 'complete', frames: 3, fps: 0.6, longestGapMs: 3000 });
});

it.each([null, 500, 4000])('finishes with sparse delivery at %s ms', time => {
  const check = new PreviewTiming();
  const { video, frame, pending } = fakeVideo();
  check.start(video, 0);
  for (let now = 500; now <= 5000; now += 500) {
    if (now === time) frame(now);
    check.poll(now === 5000 ? 4999 : now);
  }
  check.poll(5010);
  expect(pending.size).toBe(0);
  expect(check.current).toEqual({
    phase: 'complete', frames: time ? 1 : 0, fps: time ? 0.2 : null,
    longestGapMs: time ? Math.max(time, 5000 - time) : null,
  });
});

it('interrupts when the shared clock stalls even if a late callback arrives first', () => {
  const check = new PreviewTiming();
  const { video, frame, pending } = fakeVideo();
  check.start(video, 0);
  frame(20);
  check.poll(25);
  frame(5100);
  check.poll(5100);
  expect(check.current.phase).toBe('interrupted');
  expect(pending.size).toBe(0);
});

it('cancels on restart, interruption and reset and ignores queued work from a prior run', () => {
  const check = new PreviewTiming();
  const { video, pending } = fakeVideo();
  check.start(video, 0);
  const stale = pending.get(0)!;
  check.start(video, 100);
  stale(200);
  expect([...pending.keys()]).toEqual([1]);
  check.interrupt();
  expect(pending.size).toBe(0);
  expect(check.current.phase).toBe('interrupted');
  check.start(video, 300);
  check.reset();
  expect(pending.size).toBe(0);
  expect(check.current.phase).toBe('idle');
});

it('reports unavailable callback support without using repaint counts', () => {
  const check = new PreviewTiming();
  check.start({} as HTMLVideoElement, 0);
  check.poll(5000);
  expect(check.current.phase).toBe('unsupported');
});
