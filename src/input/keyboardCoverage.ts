import { KEY_LAYOUT } from './keyboardLayout';

export const KEY_PROFILES = ['Full size', 'Tenkeyless', 'Compact', 'Numpad'] as const;
export type KeyProfile = typeof KEY_PROFILES[number];

const codes = KEY_LAYOUT.map(key => key.code);
const numpad = new Set(codes.filter(code => code === 'NumLock' || code.startsWith('Numpad')));

// Sets retain the layout's guide order and allow constant-time membership checks per keycap.
export const KEY_PROFILE_CODES: Readonly<Record<KeyProfile, ReadonlySet<string>>> = {
  'Full size': new Set(codes),
  Tenkeyless: new Set(codes.filter(code => !numpad.has(code))),
  Compact: new Set(codes.slice(codes.indexOf('Backquote'), codes.indexOf('ControlRight') + 1)),
  Numpad: numpad,
};

export function keyboardCoverage(profile: KeyProfile, tested: ReadonlySet<string>): {
  count: number; total: number; remaining: readonly string[];
} {
  const target = KEY_PROFILE_CODES[profile];
  const remaining: string[] = [];
  for (const code of target) if (!tested.has(code)) remaining.push(code);
  return { count: target.size - remaining.length, total: target.size, remaining };
}
