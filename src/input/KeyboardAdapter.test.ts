import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeyboardAdapter, PRESS_TARGET } from './KeyboardAdapter';

function setup() {
  class Surface extends EventTarget {
    closest() { return null; }
  }
  vi.stubGlobal('Element', Surface);
  const surface = new Surface();
  const keyboard = new KeyboardAdapter(surface as unknown as Window, surface as unknown as HTMLElement);
  keyboard.enter();
  let time = 0;
  function send(type: string, code: string, repeat = false, target: EventTarget = surface) {
    const event = Object.assign(new Event(type), { code, key: code, location: 0, repeat });
    Object.defineProperties(event, { timeStamp: { value: time }, target: { value: target } });
    time += 10;
    surface.dispatchEvent(event);
  }
  const down = (code: string, repeat = false) => send('keydown', code, repeat);
  const up = (code: string) => send('keyup', code);
  const tap = (code: string) => { down(code); up(code); };
  const blur = () => surface.dispatchEvent(new Event('blur'));
  return { keyboard, down, up, tap, blur, send, surface };
}

afterEach(() => { vi.unstubAllGlobals(); });

it('uses known key fallbacks without storing composition text or blocking IME controls', () => {
  const { keyboard, surface } = setup();
  const press = (code: string, key: string, isComposing = false) => {
    const down = Object.assign(new Event('keydown', { cancelable: true }), { code, key, isComposing });
    surface.dispatchEvent(down);
    surface.dispatchEvent(Object.assign(new Event('keyup'), { code, key, isComposing }));
    return down;
  };
  keyboard.startPressCheck();
  press('', 'Process');
  press('Unidentified', '文');
  press('', 'a', true);
  expect(keyboard.pressCheck.code).toBeNull();
  expect(keyboard.snapshot().tested.size).toBe(0);
  press('', 'a');
  press('Unidentified', 'A');
  expect(keyboard.pressCheck).toEqual({ phase: 'counting', code: 'KeyA', count: 1 });
  expect(press('ArrowDown', 'ArrowDown', true).defaultPrevented).toBe(false);
  press('IntlRo', 'ろ');
  expect(keyboard.snapshot().tested).toEqual(new Set(['KeyA', 'ArrowDown', 'IntlRo']));
  expect(keyboard.snapshot().held.size).toBe(0);
});

describe('simultaneous keys', () => {
  it('measures distinct held keys, preserving timing across duplicate downs', () => {
    const { keyboard, down, up } = setup();
    down('KeyA');
    down('KeyA');
    down('KeyA', true);
    expect(keyboard.snapshot().repeatMs).toBe(20);
    expect(keyboard.peak).toBe(1);
    down('ShiftLeft');
    down('ShiftRight');
    expect(keyboard.snapshot().held.size).toBe(3);
    up('KeyA');
    expect(keyboard.snapshot().holdMs).toBe(50);
    up('ShiftLeft');
    up('ShiftRight');
    expect(keyboard.peak).toBe(3);
  });

  it('restarts without counting pre-held keys until pressed again', () => {
    const { keyboard, down, up } = setup();
    down('KeyA');
    down('KeyB');
    keyboard.restartPeak();
    expect(keyboard.peak).toBe(0);
    down('KeyA', true);
    down('KeyB');
    down('KeyC');
    expect(keyboard.snapshot().held.size).toBe(3);
    expect(keyboard.peak).toBe(1);
    up('KeyA');
    down('KeyA');
    expect(keyboard.peak).toBe(2);
    keyboard.restartPeak();
    keyboard.exit();
    keyboard.enter();
    down('KeyB');
    expect(keyboard.peak).toBe(1);
    expect(keyboard.snapshot().tested.size).toBe(3);
  });

  it('clears transient state on blur and all progress on reset, ignoring orphan repeats', () => {
    const { keyboard, down, up, blur } = setup();
    down('KeyA');
    down('KeyB');
    blur();
    down('KeyA', true);
    up('KeyA');
    expect(keyboard.peak).toBe(2);
    expect(keyboard.snapshot().held.size).toBe(0);
    keyboard.startPressCheck();
    down('KeyC');
    keyboard.reset();
    down('KeyC', true);
    up('KeyC');
    expect(keyboard.snapshot()).toEqual({
      tested: new Set(), held: new Map(), last: null, holdMs: null, repeatMs: null,
    });
    expect(keyboard.peak).toBe(0);
    expect(keyboard.pressCheck).toEqual({ phase: 'idle', code: null, count: 0 });
  });
});

describe('counted key presses', () => {
  it('can test a named missing key and excludes a named key already down at start', () => {
    const { keyboard, down, tap, up } = setup();
    keyboard.startPressCheck('KeyZ');
    keyboard.finishPressCheck();
    expect(keyboard.pressCheck).toEqual({ phase: 'complete', code: 'KeyZ', count: 0 });
    expect(keyboard.snapshot().tested.size).toBe(0);
    down('KeyA');
    keyboard.startPressCheck('KeyA');
    up('KeyA');
    tap('KeyA');
    expect(keyboard.pressCheck).toEqual({ phase: 'counting', code: 'KeyA', count: 1 });
  });

  it('uses a fresh selection, waits for release and counts only complete target cycles', () => {
    const { keyboard, down, up, tap, send } = setup();
    down('KeyA');
    keyboard.startPressCheck();
    down('KeyA', true);
    down('KeyA');
    up('KeyA');
    send('keydown', 'Enter', false, new EventTarget());
    down('Unidentified');
    expect(keyboard.pressCheck.code).toBeNull();
    down('KeyB');
    tap('KeyC');
    down('KeyB', true);
    keyboard.finishPressCheck();
    expect(keyboard.pressCheck).toEqual({ phase: 'selecting', code: 'KeyB', count: 0 });
    up('KeyB');
    up('KeyB');
    tap('KeyC');
    down('KeyB');
    down('KeyB');
    down('KeyB', true);
    expect(keyboard.pressCheck).toEqual({ phase: 'counting', code: 'KeyB', count: 0 });
    up('KeyB');
    up('KeyB');
    expect(keyboard.pressCheck.count).toBe(1);
  });

  it.each([0, 8, PRESS_TARGET, 12])('finishes explicitly at %i cycles and freezes the result', count => {
    const { keyboard, tap, down, up } = setup();
    keyboard.startPressCheck();
    tap('KeyX');
    for (let i = 0; i < count; i++) tap('KeyX');
    down('KeyX');
    expect(keyboard.pressCheck.phase).toBe('counting');
    keyboard.finishPressCheck();
    up('KeyX');
    tap('KeyX');
    expect(keyboard.pressCheck).toEqual({ phase: 'complete', code: 'KeyX', count });
  });

  it('interrupts on blur or navigation and rejects stale releases and inactive starts', () => {
    const { keyboard, down, tap, up, blur } = setup();
    keyboard.startPressCheck();
    tap('KeyA');
    tap('KeyA');
    down('KeyA');
    blur();
    up('KeyA');
    keyboard.finishPressCheck();
    expect(keyboard.pressCheck).toEqual({ phase: 'interrupted', code: 'KeyA', count: 1 });
    keyboard.startPressCheck();
    down('KeyB');
    keyboard.exit();
    keyboard.startPressCheck();
    tap('KeyC');
    keyboard.enter();
    up('KeyB');
    expect(keyboard.pressCheck).toEqual({ phase: 'interrupted', code: 'KeyB', count: 0 });
    expect(keyboard.snapshot().tested.has('KeyC')).toBe(false);
  });

  it('publishes actions and isolates returned readings', () => {
    const { keyboard, tap } = setup();
    const listener = vi.fn();
    keyboard.subscribe(listener);
    keyboard.startPressCheck();
    tap('Space');
    keyboard.pressCheck.count = 15;
    (keyboard.snapshot().tested as Set<string>).clear();
    expect(keyboard.pressCheck.count).toBe(0);
    expect(keyboard.snapshot().tested.has('Space')).toBe(true);
    keyboard.finishPressCheck();
    keyboard.cancelPressCheck();
    expect(keyboard.pressCheck.phase).toBe('idle');
    keyboard.restartPeak();
    keyboard.reset();
    expect(listener).toHaveBeenCalledTimes(7);
  });
});
