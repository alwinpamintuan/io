import { expect, it } from 'vitest';
import { CLICK_TARGET, DRAG_DISTANCE, MOUSE_BUTTONS, PointerAdapter } from './PointerAdapter';

function setup() {
  const captures = new Set<number>();
  const surface = Object.assign(new EventTarget(), {
    clientHeight: 720,
    setPointerCapture: (id: number) => captures.add(id),
    hasPointerCapture: (id: number) => captures.has(id),
    releasePointerCapture: (id: number) => captures.delete(id),
  });
  const browser = new EventTarget();
  const adapter = new PointerAdapter(surface as unknown as HTMLElement, browser as unknown as Window);
  adapter.enter();

  function pointer(type: string, buttons: number, overrides: Partial<PointerEvent> = {},
    target: EventTarget = type === 'pointerup' ? browser : surface) {
    const { timeStamp, ...properties } = overrides;
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerType: 'mouse',
      pointerId: 1,
      button: type === 'pointermove' ? -1 : 0,
      buttons,
      clientX: 0,
      clientY: 0,
      ...properties,
    });
    if (timeStamp !== undefined) Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    target.dispatchEvent(event);
    return event;
  }

  function click(timeStamp: number) {
    pointer('pointerdown', 1, { timeStamp });
    pointer('pointerup', 0, { timeStamp: timeStamp + 1 });
  }
  return { adapter, browser, surface, captures, pointer, click };
}

it('observes extra indexes and wheel units, bounds trails and clears cancellation', () => {
  const { adapter, surface, pointer } = setup();
  pointer('pointerdown', 1);
  const chord = pointer('pointerdown', 31, { button: 4 });
  expect(adapter.snapshot().buttons).toBe(31);
  expect(chord.defaultPrevented).toBe(true);
  pointer('pointerdown', 31, { button: 6 });
  expect(adapter.snapshot().extra).toEqual([{ index: 6, down: true }]);
  for (const mode of [0, 1, 2]) {
    const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaX: -3, deltaY: 4, deltaMode: mode });
    surface.dispatchEvent(wheel);
    expect(adapter.snapshot().wheel).toMatchObject({ x: -3, y: 4, mode });
    expect(wheel.defaultPrevented).toBe(true);
  }
  for (let i = 0; i < 200; i++) pointer('pointermove', 31);
  expect(adapter.snapshot().trail.length).toBeLessThanOrEqual(128);
  surface.dispatchEvent(new Event('pointercancel'));
  expect(adapter.snapshot()).toMatchObject({ buttons: 0, extra: [{ index: 6, down: false }], trail: [] });
  adapter.exit();
  pointer('pointerdown', 1);
  expect(adapter.snapshot().buttons).toBe(0);
});

it.each([3, 4])('blocks history on release only for mouse button %i pressed on the surface', button => {
  const { adapter, pointer } = setup();
  const mask = 1 << button;
  pointer('pointerenter', mask, { button: -1 });
  expect(pointer('pointerup', 0, { button }).defaultPrevented).toBe(false);

  expect(pointer('pointerdown', mask, { button }).defaultPrevented).toBe(true);
  pointer('pointerleave', mask, { button: -1 });
  expect(pointer('pointerup', 0, { button }).defaultPrevented).toBe(true);
  expect(adapter.diagnostics().counts[button]).toBe(1);
  expect(adapter.snapshot().buttons).toBe(0);
  expect(pointer('pointerup', 0, { button }).defaultPrevented).toBe(false);

  pointer('pointerdown', mask, { button });
  pointer('pointercancel', 0);
  expect(pointer('pointerup', 0, { button }).defaultPrevented).toBe(false);
});

it('protects chorded side button releases without swallowing the left release', () => {
  const { adapter, browser, pointer } = setup();
  pointer('pointerdown', 1);
  pointer('pointermove', 9, { button: 3 });
  pointer('pointermove', 25, { button: 4 });
  expect(pointer('pointermove', 17, { button: 3 }).defaultPrevented).toBe(true);
  pointer('pointerleave', 17, { button: -1 });
  expect(pointer('pointermove', 1, { button: 4 }, browser).defaultPrevented).toBe(true);
  expect(pointer('pointerup', 0).defaultPrevented).toBe(false);
  expect(adapter.diagnostics().counts).toEqual([1, 0, 0, 1, 1]);
});

it('counts only new presses in a chord, in buttons bit order, with independent intervals', () => {
  const { adapter, pointer } = setup();
  expect(MOUSE_BUTTONS).toEqual(['Left', 'Right', 'Middle', 'Back', 'Forward']);
  pointer('pointerdown', 1, { timeStamp: 10 });
  pointer('pointermove', 3, { button: 2, timeStamp: 25 });
  pointer('pointermove', 31, { timeStamp: 30 });
  const first = adapter.diagnostics();
  pointer('pointermove', 31, { timeStamp: 35 });
  expect(adapter.diagnostics()).toBe(first);
  pointer('pointermove', 29, { button: 2, timeStamp: 50 });
  pointer('pointermove', 31, { button: 2, timeStamp: 67 });
  expect(adapter.diagnostics().lastButton).toBe(1);
  pointer('pointerup', 0, { timeStamp: 75 });
  pointer('pointerdown', 1, { timeStamp: 120 });
  expect(first.counts).toEqual([1, 1, 1, 1, 1]);
  expect(adapter.diagnostics().counts).toEqual([2, 2, 1, 1, 1]);
  expect(adapter.diagnostics().intervals).toEqual([[110], [42], [], [], []]);
  expect(adapter.diagnostics().lastButton).toBe(0);
});

it('does not count a button added to a chord outside the test surface', () => {
  const { adapter, pointer } = setup();
  adapter.startClicks();
  pointer('pointerdown', 2, { button: 2 });
  pointer('pointerleave', 2, { button: -1 });
  pointer('pointerenter', 3, { button: -1 });
  pointer('pointermove', 3);
  expect(adapter.snapshot().buttons).toBe(3);
  expect(adapter.diagnostics().clicks.count).toBe(0);
  pointer('pointermove', 2, { button: 0 });
  pointer('pointermove', 3, { button: 0 });
  expect(adapter.diagnostics().counts).toEqual([1, 1, 0, 0, 0]);
  expect(adapter.diagnostics().clicks.count).toBe(1);
});

it('publishes the new diagnostics once per control change, including Finish before leaving', () => {
  const { adapter, browser } = setup();
  const results: string[] = [];
  adapter.subscribe(() => {
    const { clicks, drag } = adapter.diagnostics();
    results.push(`${clicks.state}/${drag.state}`);
  });
  adapter.startClicks();
  adapter.finishClicks();
  adapter.finishClicks();
  expect(results).toEqual(['running/idle', 'finished/idle']);
  adapter.startDrag();
  adapter.cancelCheck();
  adapter.cancelCheck();
  adapter.startClicks();
  adapter.startDrag();
  browser.dispatchEvent(new Event('blur'));
  adapter.reset();
  expect(results.slice(2)).toEqual([
    'finished/ready', 'finished/cancelled', 'running/cancelled',
    'cancelled/ready', 'cancelled/cancelled', 'idle/idle',
  ]);
});

it('isolates the deliberate left-click trial and keeps counting past the target until Finish', () => {
  const { adapter, pointer, click } = setup();
  click(99);
  adapter.startClicks();
  pointer('pointerdown', 1, { pointerType: 'touch' });
  pointer('pointermove', 1);
  pointer('pointerup', 0);
  pointer('pointerdown', 2, { button: 2 });
  pointer('pointerup', 0, { button: 2 });
  click(100);
  expect(adapter.diagnostics().clicks).toEqual({ state: 'running', count: 1, intervals: [], shortestMs: null });
  click(113);
  let time = 113;
  for (let i = 2; i <= CLICK_TARGET; i++) click(time += 100 + i);
  expect(adapter.diagnostics().clicks).toEqual({
    state: 'running', count: 21, intervals: [116, 117, 118, 119, 120], shortestMs: 13,
  });
  adapter.finishClicks();
  click(time + 200);
  expect(adapter.diagnostics().clicks).toMatchObject({ state: 'finished', count: 21, shortestMs: 13 });
  expect(adapter.diagnostics().intervals[0]).toEqual([117, 118, 119, 120, 200]);
  adapter.startClicks();
  expect(adapter.diagnostics().clicks).toMatchObject({ count: 0, intervals: [], shortestMs: null });
  adapter.finishClicks();
  expect(adapter.diagnostics().clicks).toMatchObject({ state: 'finished', count: 0 });
});

it('accumulates coalesced movement while continuously held and keeps completed results', () => {
  const { adapter, pointer, captures, click } = setup();
  adapter.startClicks();
  click(10);
  adapter.finishClicks();
  adapter.startDrag();
  pointer('pointermove', 0, { clientX: 500 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'ready', distance: 0 });
  pointer('pointerdown', 1);
  expect(captures.has(1)).toBe(true);
  pointer('pointermove', 1, { clientX: 30, clientY: 40 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'dragging', distance: 50 });
  pointer('pointermove', 1, {
    getCoalescedEvents: () => [
      { clientX: 30, clientY: 200, timeStamp: 20 },
      { clientX: 30, clientY: 40, timeStamp: 25 },
    ] as PointerEvent[],
  });
  pointer('pointerup', 0);
  expect(adapter.diagnostics().drag).toEqual({ state: 'finished', distance: DRAG_DISTANCE });
  expect(adapter.diagnostics().clicks).toMatchObject({ state: 'finished', count: 1 });
  expect(captures.size).toBe(0);
});

it('starts a drag when left is pressed second and ends it when left alone is released', () => {
  const { adapter, pointer, captures } = setup();
  adapter.startDrag();
  pointer('pointerdown', 2, { button: 2 });
  pointer('pointermove', 3, { button: 0, clientX: 400 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'dragging', distance: 0 });
  expect(captures.has(1)).toBe(true);
  pointer('pointermove', 3, { clientX: 450 });
  pointer('pointermove', 2, { button: 0, clientX: 450 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'interrupted', distance: 50 });
  expect(adapter.diagnostics().counts).toEqual([1, 1, 0, 0, 0]);
  expect(captures.size).toBe(0);
});

it.each(['pointerup', 'pointermove'])('treats an early %s release as interrupted', (release) => {
  const { adapter, pointer, captures } = setup();
  adapter.startDrag();
  pointer('pointerdown', 1);
  pointer('pointermove', 1, { clientX: 100 });
  pointer(release, release === 'pointerup' ? 0 : 2, { clientX: 400 });
  pointer('pointermove', 1, { clientX: 500 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'interrupted', distance: 100 });
  expect(captures.size).toBe(0);
});

it.each(['pointercancel', 'lostpointercapture', 'blur', 'cancel'])('cancels a drag on %s without reporting a release', (cause) => {
  const { adapter, browser, pointer, captures } = setup();
  adapter.startDrag();
  pointer('pointerdown', 1);
  pointer('pointercancel', 0, { pointerType: 'touch' });
  expect(adapter.diagnostics().drag.state).toBe('dragging');
  if (cause === 'blur') browser.dispatchEvent(new Event('blur'));
  else if (cause === 'cancel') adapter.cancelCheck();
  else pointer(cause, 0);
  expect(adapter.diagnostics().drag.state).toBe('cancelled');
  expect(captures.size).toBe(0);
});

it('cancels on leaving without capture and never credits the gap on re-entry', () => {
  const { adapter, surface, pointer } = setup();
  surface.setPointerCapture = () => { throw new Error('Capture unavailable'); };
  adapter.startDrag();
  pointer('pointerdown', 1);
  pointer('pointermove', 1, { clientX: 10 });
  pointer('pointerleave', 1);
  pointer('pointermove', 1, { clientX: 500 });
  expect(adapter.diagnostics().drag).toEqual({ state: 'cancelled', distance: 10 });
  expect(adapter.diagnostics().counts[0]).toBe(1);
});

it('keeps captured drags across boundaries and ignores unrelated input until cancellation', () => {
  const { adapter, browser, pointer, captures } = setup();
  adapter.startDrag();
  pointer('pointerdown', 1);
  pointer('pointerleave', 1);
  pointer('pointercancel', 0, { pointerId: 2 });
  pointer('pointermove', 0, { pointerType: 'pen', clientX: 500 });
  pointer('pointerup', 0, { pointerType: 'touch' });
  expect(adapter.diagnostics().drag).toEqual({ state: 'dragging', distance: 0 });
  browser.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerType: '', pointerId: 1 }));
  expect(adapter.diagnostics().drag.state).toBe('cancelled');
  expect(captures.size).toBe(0);
  expect(adapter.snapshot().buttons).toBe(0);
});

it('cancels competing checks, never spans blur with intervals, and clears results on reset and navigation', () => {
  const { adapter, browser, captures, click, pointer } = setup();
  const empty = adapter.diagnostics();
  adapter.startClicks();
  click(10);
  browser.dispatchEvent(new Event('blur'));
  adapter.finishClicks();
  click(20);
  expect(adapter.diagnostics().clicks).toMatchObject({ state: 'cancelled', count: 1 });
  expect(adapter.diagnostics().intervals[0]).toEqual([]);
  adapter.startDrag();
  adapter.startClicks();
  expect(adapter.diagnostics().drag.state).toBe('cancelled');
  adapter.startDrag();
  expect(adapter.diagnostics().clicks.state).toBe('cancelled');
  pointer('pointerdown', 1);
  adapter.reset();
  expect(captures.size).toBe(0);
  expect(adapter.diagnostics()).toEqual(empty);
  adapter.startClicks();
  click(30);
  adapter.exit();
  adapter.startDrag();
  expect(adapter.diagnostics()).toEqual(empty);
  adapter.enter();
  expect(adapter.diagnostics()).toEqual(empty);
});
