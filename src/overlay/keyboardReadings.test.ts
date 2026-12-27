import { describe, expect, it } from 'vitest';
import type { KeyboardSnapshot } from '../input/KeyboardAdapter';
import { liveKeys, pressSummary } from './keyboardReadings';

describe('keyboard observations', () => {
  it.each([
    ['counting', 10, 'Unfinished'],
    ['interrupted', 10, 'Interrupted'],
    ['complete', 10, 'Count matched'],
    ['complete', 0, '10 fewer'],
    ['complete', 12, '2 extra'],
  ] as const)('reports %s at %i without recording key names', (phase, count, status) => {
    const result = pressSummary({ phase, count, code: 'KeyQ' });
    expect(result).toContain(status);
    expect(result).not.toContain('KeyQ');
  });

  it('uses the key that remains down for live timing after a combination', () => {
    const snapshot: KeyboardSnapshot = {
      held: new Map([['KeyA', 13]]), tested: new Set(['KeyA', 'KeyB']),
      last: 'KeyB', holdMs: 40, repeatMs: 20,
    };
    expect(liveKeys(snapshot, 250)).toBe('KeyA  Held 237 ms');
    expect(liveKeys({ ...snapshot, held: new Map() }, 250)).toBe('KeyB  Held 40 ms  Repeat 20 ms');
  });
});
