import { PRESS_TARGET, type KeyboardSnapshot, type PressReading } from '../input/KeyboardAdapter';

export function pressSummary({ phase, count }: PressReading): string {
  const delta = count - PRESS_TARGET;
  const comparison = delta === 0 ? 'Count matched' : delta > 0 ? delta + ' extra' : -delta + ' fewer';
  const status = phase === 'complete' ? comparison : phase === 'interrupted' ? 'Interrupted' : 'Unfinished';
  return `${count} of ${PRESS_TARGET} planned presses. ${status}`;
}

export function pressReadout(check: PressReading, value: KeyboardSnapshot): [string, string] {
  const { phase, code, count } = check;
  if (phase === 'selecting') return [
    code ? `Release ${code} to begin` : 'Choose a key to test',
    'Choose a key from the menu or press it on your keyboard. The selection press won’t count.',
  ];
  if (phase === 'counting') {
    const state = value.held.has(code!) ? 'Key held' : count >= PRESS_TARGET ? 'Ready to finish' : 'Key released';
    return [`${code}  ${count} of ${PRESS_TARGET} presses\n${state}`,
      code === 'Tab'
        ? `Press and release Tab ${PRESS_TARGET} times. Press Esc to reach Finish.`
        : `Press and release the same key ${PRESS_TARGET} times, then choose Finish. Auto-repeat is ignored.`];
  }
  const label = code ? code + '\n' : '';
  return [label + pressSummary(check), phase === 'interrupted'
    ? 'The test lost focus. Start a fresh count when ready.'
    : count === PRESS_TARGET ? 'The browser received the planned number of presses.'
    : 'Repeat the check to see if the difference persists. Browser shortcuts can affect the count.'];
}

export function liveKeys(value: KeyboardSnapshot, now: number): string {
  const { held, last, holdMs, repeatMs } = value;
  if (!held.size && !last) return 'Press a key';
  if (held.size > 1) {
    const codes = [...held.keys()];
    const shown = codes.slice(0, 6).join(' + ');
    return codes.length > 6 ? shown + ' + ' + (codes.length - 6) + ' more' : shown;
  }
  const first = held.entries().next().value;
  const duration = first ? Math.max(0, Math.round(now - first[1])) : holdMs;
  const timing = duration === null ? '' : `  Held ${duration} ms`;
  const repeat = repeatMs === null || (first && first[0] !== last) ? '' : `  Repeat ${Math.round(repeatMs)} ms`;
  return (first?.[0] ?? last) + timing + repeat;
}
