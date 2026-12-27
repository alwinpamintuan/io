import { describe, expect, it } from 'vitest';
import { keyboardCoverage, type KeyProfile } from './keyboardCoverage';
import { KEY_LAYOUT } from './keyboardLayout';

describe('keyboard coverage', () => {
  const codes = KEY_LAYOUT.map(key => key.code);
  const totals: Record<KeyProfile, number> = { 'Full size': 104, Tenkeyless: 87, Compact: 61, Numpad: 17 };

  it.each(Object.entries(totals) as [KeyProfile, number][])('keeps %s in physical layout order', (profile, total) => {
    const { remaining } = keyboardCoverage(profile, new Set());
    expect(remaining).toHaveLength(total);
    expect(remaining).toEqual(codes.filter(code => remaining.includes(code)));
    expect(keyboardCoverage(profile, new Set(codes))).toEqual({ count: total, total, remaining: [] });
  });

  it('keeps the typing block separate from function, navigation and numeric keys', () => {
    const compact = keyboardCoverage('Compact', new Set()).remaining;
    expect(compact[0]).toBe('Backquote');
    expect(compact.at(-1)).toBe('ControlRight');
    expect(compact).toContain('Enter');
    expect(compact).toContain('Digit1');
    for (const code of ['Escape', 'F1', 'ArrowLeft', 'Insert', 'NumLock', 'NumpadEnter']) {
      expect(compact).not.toContain(code);
    }
  });

  it('filters observations without losing progress across profile changes', () => {
    const tested = new Set(['NumLock', 'NumpadEnter', 'Enter', 'ArrowUp', 'F1', 'Unknown']);
    const full = keyboardCoverage('Full size', tested);
    expect(full.count).toBe(5);
    expect(keyboardCoverage('Tenkeyless', tested).count).toBe(3);
    expect(keyboardCoverage('Compact', tested).count).toBe(1);
    const pad = keyboardCoverage('Numpad', tested);
    expect(pad.count).toBe(2);
    expect(pad.remaining[0]).toBe('NumpadDivide');
    expect(keyboardCoverage('Full size', tested)).toEqual(full);
    expect(tested.size).toBe(6);
  });
});
