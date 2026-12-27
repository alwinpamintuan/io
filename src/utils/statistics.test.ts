import { describe, expect, it } from 'vitest';
import { TimingWindow } from './statistics';

describe('TimingWindow', () => {
  it('requires both ten repaint intervals and a second of observed timestamps', () => {
    const timing = new TimingWindow(3000);
    for (let t = 0; t <= 900; t += 50) timing.add(t);
    expect(timing.estimate(1000)).toEqual({ hz: 20, ms: 50, samples: 18 });
    expect(timing.repaint(1000)).toBeNull();
    timing.add(1000);
    expect(timing.repaint(1000)).toEqual({
      hz: 20, ms: 50, samples: 19, spanMs: 1000, longestMs: 100, slowFrames: 1,
    });
    timing.reset();
    for (let t = 0; t <= 1000; t += 200) timing.add(t);
    expect(timing.repaint(1000)).toBeNull();
  });

  it('counts intervals at or above 1.5 times the unrounded median', () => {
    const timing = new TimingWindow(3000);
    for (let i = 0; i <= 64; i++) timing.add(i * 16.125);
    timing.add(1056.1875); // exactly 24.1875 ms
    timing.add(1080.34375); // 24.15625 ms would qualify using the rounded median
    expect(timing.repaint(1082)).toEqual({
      hz: 62, ms: 16.1, samples: 66, spanMs: 1080.34375, longestMs: 24.1875, slowFrames: 1,
    });
  });

  it('keeps only complete intervals across capacity wraparound and age expiry', () => {
    const timing = new TimingWindow(1100, 11);
    for (let t = 0; t <= 4000; t += 100) timing.add(t);
    expect(timing.repaint(4100)).toEqual({
      hz: 10, ms: 100, samples: 10, spanMs: 1000, longestMs: 100, slowFrames: 0,
    });
    expect(timing.repaint(4101)).toBeNull();
    expect(timing.estimate(4101)?.samples).toBe(9);
    timing.add(6000);
    expect(timing.estimate(6000)).toBeNull();
  });

  it('ignores invalid and non-increasing timestamps without poisoning the window', () => {
    const timing = new TimingWindow();
    for (const t of [0, 20, NaN, 40, Infinity, 60, 60, 55, 80, 100, 120, 140]) timing.add(t);
    expect(timing.estimate(Infinity)).toBeNull();
    expect(timing.estimate(140)).toEqual({ hz: 50, ms: 20, samples: 7 });
  });
});
