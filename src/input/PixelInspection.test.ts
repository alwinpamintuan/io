import { describe, expect, it } from 'vitest';
import { PIXEL_STEPS, PixelInspection } from './PixelInspection';

describe('guided pixel inspection', () => {
  it('requires a choice for every field and keeps the final answer on completion', () => {
    const session = new PixelInspection();
    session.start();
    for (const [index, mode] of ['white', 'black', 'red', 'green', 'blue'].entries()) {
      expect(session.current).toMatchObject({ phase: 'running', index, reviewed: index, answer: null });
      expect(PIXEL_STEPS[session.current.index]?.mode).toBe(mode);
      session.record(mode === 'black' || mode === 'blue' ? 'spot' : 'clear');
    }
    const result = session.current;
    expect(result).toEqual({ phase: 'complete', index: 4, reviewed: 5, flagged: ['black', 'blue'], answer: 'spot' });
    session.cancel();
    session.back();
    session.record('clear');
    expect(session.current).toBe(result);
  });

  it('replaces earlier choices without double counting or changing previous readings', () => {
    const session = new PixelInspection();
    session.start();
    const first = session.current;
    session.back();
    expect(session.current).toBe(first);
    session.record('spot');
    session.record('clear');
    session.back();
    session.back();
    const previous = session.current;
    expect(previous).toMatchObject({ index: 0, reviewed: 2, answer: 'spot' });
    session.record('clear');
    expect(session.current).toMatchObject({ index: 1, reviewed: 2, flagged: [], answer: 'clear' });
    session.record('spot');
    expect(session.current).toMatchObject({ index: 2, reviewed: 2, flagged: ['black'], answer: null });
    expect(previous.flagged).toEqual(['white']);
  });

  it('keeps partial observations until restart and clears all state on reset', () => {
    const session = new PixelInspection();
    const idle = session.current;
    expect(idle).toEqual({ phase: 'idle', index: 0, reviewed: 0, flagged: [], answer: null });
    session.record('spot');
    session.cancel();
    expect(session.current).toBe(idle);
    session.start();
    session.record('spot');
    session.cancel();
    const partial = session.current;
    expect(partial).toEqual({ phase: 'partial', index: 1, reviewed: 1, flagged: ['white'], answer: null });
    session.record('clear');
    session.back();
    expect(session.current).toBe(partial);
    session.start();
    expect(session.current).toEqual({ ...idle, phase: 'running' });
    session.record('spot');
    session.reset();
    expect(session.current).toEqual(idle);
  });
});
