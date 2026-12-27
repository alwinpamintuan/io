import { expect, it } from 'vitest';
import { LevelComparison } from './MicrophoneComparison';

function compare(rmsAt: (ms: number) => number, peakAt?: (ms: number) => number) {
  const check = new LevelComparison();
  for (let ms = 0; ms <= 12000; ms += 20) {
    const rms = rmsAt(ms);
    check.sample(ms, rms, peakAt?.(ms) ?? rms);
  }
  return check.current;
}

it('uses the first sample as its time origin and advances through the three prompts', () => {
  const check = new LevelComparison();
  for (let ms = 0; ms <= 12000; ms += 100) {
    check.sample(40000 + ms, ms < 3000 ? 0.01 : ms < 8000 ? 0.1 : 0.4, 0.5);
    if (ms === 0) expect(check.current).toEqual({ phase: 'quiet', secondsLeft: 3 });
    if (ms === 2000) expect(check.current).toEqual({ phase: 'quiet', secondsLeft: 1 });
    if (ms === 3000) expect(check.current).toEqual({ phase: 'normal', secondsLeft: 5 });
    if (ms === 8000) expect(check.current).toEqual({ phase: 'louder', secondsLeft: 4 });
  }
  expect(check.current).toMatchObject({
    phase: 'complete', finding: 'rise', nearLimit: false,
    quiet: expect.closeTo(0.01), normal: expect.closeTo(0.1), louder: expect.closeTo(0.4),
  });
});

it('weights sampled energy by time even with unequal frame rates', () => {
  const check = new LevelComparison();
  for (let ms = 0; ms < 1500; ms += 10) check.sample(ms, 0, 0);
  for (let ms = 1500; ms <= 12000; ms += 100) check.sample(ms, 0.5, 0.5);
  expect(check.current).toMatchObject({ phase: 'complete', quiet: expect.closeTo(Math.sqrt(0.125)) });
});

it('does not treat silence, one click or steady background noise as a sustained rise', () => {
  expect(compare(() => 0)).toMatchObject({ finding: 'silent', advice: expect.stringContaining('mute') });
  expect(compare(ms => ms === 4000 ? 0.7 : 0.0001)).toMatchObject({ finding: 'silent' });
  expect(compare(ms => ms === 4000 ? 0.7 : 0.005)).toMatchObject({ finding: 'little-change' });
  expect(compare(ms => ms < 3000 ? 0.1 : 0.15)).toMatchObject({ finding: 'little-change' });
});

it('distinguishes repeated near-limit peaks from multiple frames covering one transient', () => {
  const rms = (ms: number) => ms < 3000 ? 0.01 : 0.2;
  expect(compare(rms, ms => ms >= 5000 && ms < 5100 ? 1 : 0.5)).toMatchObject({ nearLimit: false });
  expect(compare(rms, ms => ms === 5000 || ms === 5100 ? 0.98 : 0.5)).toMatchObject({
    finding: 'rise', nearLimit: true, advice: expect.stringContaining('gain'),
  });
});

it('does not infer silence or a finished result after a long gap or persistently sparse sampling', () => {
  const check = new LevelComparison();
  check.sample(10, 0, 0);
  check.sample(520, 0, 0);
  expect(check.current.phase).toBe('interrupted');
  const sparse = new LevelComparison();
  for (let ms = 0; ms <= 12000; ms += 300) sparse.sample(ms, 0, 0);
  expect(sparse.current.phase).toBe('interrupted');
});
