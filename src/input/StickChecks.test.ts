import { expect, it } from 'vitest';
import { CIRCLE_SECTORS, RETURN_TRIALS, StickChecks, hasStickAxes } from './StickChecks';

it('measures stationary input over three seconds even if no controller values change', () => {
  const check = new StickChecks('drift');
  expect(check.current).toMatchObject({ status: 'running', secondsLeft: 3, sticks: [null, null] });
  for (let t = 0; t <= 3000; t += 100) {
    check.sample(56000 + t, [0.03, -0.04, 0, 0, 1, 1]);
    if (t === 2000) expect(check.current).toMatchObject({ status: 'running', secondsLeft: 1 });
  }
  expect(check.current).toEqual({
    mode: 'drift', status: 'complete', secondsLeft: 0,
    sticks: [
      { min: 0.05, max: 0.05, mean: 0.05, jitter: 0 },
      { min: 0, max: 0, mean: 0, jitter: 0 },
    ],
  });
  const result = check.current;
  check.interrupt();
  check.finish();
  check.sample(60000, [1, 1]);
  expect(check.current).toEqual(result);
});

it('separates radial offset from two-axis jitter and keeps early results partial', () => {
  const check = new StickChecks('drift');
  check.sample(0, [0.03, 0.04, 0, 0]);
  check.sample(10, [-0.03, -0.04, 0, 0.2]);
  check.finish();
  expect(check.current).toMatchObject({
    status: 'partial',
    sticks: [
      { min: 0.05, mean: 0.05, max: 0.05, jitter: expect.closeTo(0.05) },
      { min: 0, mean: 0.1, max: 0.2, jitter: 0.1 },
    ],
  });
});

it.each([NaN, -1, 501])('interrupts an invalid or sparse clock at %s ms and never resumes', now => {
  const check = new StickChecks('drift');
  check.sample(0, [0, 0]);
  check.sample(now, [1, 1]);
  check.sample(20, [1, 1]);
  check.finish();
  expect(check.current).toMatchObject({ status: 'interrupted', sticks: [{ max: 0 }, null] });
});

it('rejects missing or invalid pairs without shifting the valid side or inventing coordinates', () => {
  expect(hasStickAxes([NaN, 1, 0, -1])).toBe(true);
  expect(hasStickAxes([NaN, 1, 0, Infinity, 0, 0])).toBe(false);
  expect(hasStickAxes([0, 0])).toBe(true);
  expect(hasStickAxes([0])).toBe(false);
  const check = new StickChecks('return');
  check.sample(0, [NaN, 1, 0, -1]);
  expect(check.current).toMatchObject({ sticks: [null, { phase: 'release' }] });
  check.sample(16, [NaN, 1, Infinity, 0]);
  expect(check.status).toBe('interrupted');
  const empty = new StickChecks('circle');
  empty.sample(0, [1]);
  expect(empty.current).toMatchObject({ status: 'interrupted', sticks: [null, null] });
});

it('requires a separate deflection and uninterrupted settling for each return', () => {
  const check = new StickChecks('return');
  check.sample(0, [0.5, 0, 0, 0]);
  expect(check.current.sticks[0]).toMatchObject({ phase: 'deflect' });
  check.sample(50, [0.5, 0.5, 0, 0]);
  expect(check.current.sticks[0]).toMatchObject({ phase: 'release' });
  check.sample(100, [0.2, 0, 0, 0]);
  check.sample(400, [0.15, 0, 0, 0]);
  check.sample(450, [0.4, 0, 0, 0]);
  expect(check.current.sticks[0]).toMatchObject({ phase: 'release', count: 0 });
  check.sample(500, [0.2, 0, 0, 0]);
  check.sample(750, [0.02, 0, 0, 0]);
  expect(check.current.sticks[0]).toMatchObject({ phase: 'settle', count: 0 });
  check.sample(1000, [0.04, 0, 0, 0]);
  check.sample(1500, [0, 0, 0, 0]);
  check.finish();
  expect(check.current).toMatchObject({
    status: 'partial',
    sticks: [{ phase: 'deflect', count: 1, last: 0.03, spread: null }, { count: 0, last: null, spread: null }],
  });
});

it('measures maximum separation in XY even with equal return offsets and freezes the finished side', () => {
  const check = new StickChecks('return');
  for (let i = 0; i <= RETURN_TRIALS; i++) {
    const t = i * 600;
    check.sample(t, [1, 0, 0, i === 0 ? 0 : -1]);
    for (let step = 50; step <= 550; step += 50) {
      check.sample(t + step, [i % 2 ? -0.1 : 0.1, 0, 0, 0.02]);
    }
    if (i === RETURN_TRIALS - 1) expect(check.status).toBe('running');
  }
  expect(check.current).toMatchObject({
    status: 'complete',
    sticks: [
      { count: 3, phase: 'done', last: expect.closeTo(0.1), spread: expect.closeTo(0.2) },
      { count: 3, phase: 'done', last: expect.closeTo(0.02), spread: 0 },
    ],
  });
});

it('counts each sector once, retains its outer radius and withholds the error for missing sectors', () => {
  const check = new StickChecks('circle');
  check.sample(0, [0.2, 0.2]);
  check.sample(10, [0.6, 0]);
  const previous = check.current;
  check.sample(15, [0.55, 0]);
  expect(check.current.sticks[0]).toBe(previous.sticks[0]);
  check.sample(20, [1, -0.01]);
  check.sample(30, [0.8, 0]);
  check.sample(40, [0, 1]);
  check.finish();
  const result = check.current;
  if (result.mode !== 'circle' || previous.mode !== 'circle') throw new Error('Unexpected mode');
  expect(previous.sticks[0]?.radii[0]).toBe(0.6);
  expect(result.status).toBe('partial');
  expect(result.sticks[0]).toMatchObject({ covered: 2, error: null });
  expect(result.sticks[0]?.radii).toHaveLength(CIRCLE_SECTORS);
  expect(result.sticks[0]?.radii[0]).toBeGreaterThan(1);
  expect(result.sticks[0]?.radii[1]).toBe(0);
  expect(result.sticks[0]?.radii[CIRCLE_SECTORS / 4]).toBe(1);
  expect(result.sticks[1]).toBeNull();
});

it('computes per-stick mean absolute radial error without clamping diagonals', () => {
  const check = new StickChecks('circle');
  for (let i = 0; i < CIRCLE_SECTORS; i++) {
    const angle = 2 * Math.PI * i / CIRCLE_SECTORS;
    const x = Math.cos(angle), y = Math.sin(angle);
    check.sample(i * 50, [x, y, i === 3 ? 1 : 0.8 * x, i === 3 ? 1 : 0.8 * y]);
  }
  const error = (0.2 * (CIRCLE_SECTORS - 1) + Math.SQRT2 - 1) / CIRCLE_SECTORS;
  expect(check.current).toMatchObject({
    status: 'complete',
    sticks: [
      { covered: CIRCLE_SECTORS, error: expect.closeTo(0) },
      { covered: CIRCLE_SECTORS, error: expect.closeTo(error) },
    ],
  });
});

it('completes a two-axis run without waiting for a nonexistent second stick', () => {
  const check = new StickChecks('drift');
  for (let t = 0; t <= 3000; t += 50) check.sample(t, [0.1, 0]);
  expect(check.current).toMatchObject({ status: 'complete', sticks: [{ mean: 0.1 }, null] });
});
