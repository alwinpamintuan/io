import { afterEach, expect, it, vi } from 'vitest';
import { GamepadAdapter, normalizeGamepad } from './GamepadAdapter';

afterEach(() => vi.unstubAllGlobals());

function controller(index = 0, buttonCount = 17) {
  return {
    id: 'Fixture ' + index, index, connected: true, mapping: 'standard', timestamp: 1,
    axes: [0.001, -0.003, 0, 0],
    buttons: Array.from({ length: buttonCount }, () => ({ value: 0, pressed: false })),
  };
}

function setup(...pads: ReturnType<typeof controller>[]) {
  const browser = new EventTarget();
  const getGamepads = vi.fn(() => pads);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('navigator', { getGamepads });
  const adapter = new GamepadAdapter();
  const changed = vi.fn();
  adapter.subscribe(changed);
  adapter.enter();
  adapter.poll();
  return { adapter, pads, getGamepads, changed, browser };
}

it('distinguishes absent exposure from a previously exposed disconnect and preserves raw indexed controls', () => {
  const { adapter, pads } = setup();
  expect(adapter.connection).toBe('unobserved');
  const pad = controller();
  pad.mapping = '';
  pad.buttons[0]!.value = 0.42;
  pads.push(pad);
  adapter.poll();
  expect(adapter.connection).toBe('exposed');
  expect(adapter.snapshot()?.axes).toEqual([0.001, -0.003, 0, 0]);
  pads.pop();
  adapter.poll();
  expect(adapter.connection).toBe('disconnected');
  expect(adapter.snapshot()).toBeNull();
  adapter.exit();
});

it('reads the browser once per poll, shares unchanged inputs and never mutates a previous snapshot', () => {
  const pad = controller();
  const { adapter, changed, getGamepads } = setup(pad);
  const before = adapter.snapshot()!;
  const diagnostic = adapter.run.inputs;
  expect(adapter.available()).toEqual([pad]);
  expect(getGamepads).toHaveBeenCalledTimes(1);
  adapter.poll();
  expect(adapter.snapshot()).toBe(before);
  pad.timestamp++;
  adapter.poll();
  expect(adapter.snapshot()?.timestamp).toBe(2);
  expect(changed).toHaveBeenCalledTimes(1);
  pad.axes[0] = 0.7;
  adapter.poll();
  expect(changed).toHaveBeenCalledTimes(2);
  expect(before.axes[0]).toBe(0.001);
  expect(adapter.snapshot()?.buttons).toBe(before.buttons);
  expect(adapter.run.inputs).toBe(diagnostic);
  expect(getGamepads).toHaveBeenCalledTimes(4);
});

it.each(['standard', ''])('counts distinct digital presses independently of travel for "%s" mapping', mapping => {
  const pad = controller(0, 25);
  pad.mapping = mapping;
  pad.buttons[6]!.value = 1;
  pad.buttons[0]!.pressed = true;
  const { adapter, changed } = setup(pad);
  const initial = adapter.run.inputs;
  expect(initial.count).toBe(1);
  expect(initial.observed[6]).toBe(false);
  pad.buttons[24]!.pressed = true;
  adapter.poll();
  expect(initial.observed[24]).toBe(false);
  expect(adapter.run.inputs.observed[24]).toBe(true);
  expect(adapter.run.inputs.count).toBe(2);
  pad.buttons[0]!.pressed = false;
  adapter.poll();
  pad.buttons[0]!.pressed = true;
  adapter.poll();
  expect(adapter.run.inputs.count).toBe(2);
  const triggers = adapter.run.inputs.triggers;
  changed.mockClear();
  adapter.resetButtons();
  expect(changed).toHaveBeenCalledOnce();
  expect(adapter.run.inputs.count).toBe(0);
  expect(adapter.run.inputs.triggers).toBe(triggers);
  pad.buttons[0]!.pressed = false;
  adapter.poll();
  expect(adapter.run.inputs.count).toBe(0);
  pad.buttons[0]!.pressed = true;
  adapter.poll();
  expect(adapter.run.inputs.count).toBe(1);
  expect(adapter.run.inputs.observed[24]).toBe(false);
  if (!mapping) expect(triggers).toEqual([null, null]);
});

it('requires released, full pull, then released and tracks both trigger ranges independently', () => {
  const pad = controller();
  pad.buttons[6]!.value = 1;
  pad.buttons[7]!.value = 0.04;
  pad.buttons[4]!.pressed = true;
  const { adapter, changed } = setup(pad);
  const move = (left: number, right: number) => {
    pad.buttons[6]!.value = left;
    pad.buttons[7]!.value = right;
    adapter.poll();
  };
  expect(adapter.run.inputs.triggers[0]?.phase).toBe('release');
  move(0.05, 0.949);
  move(0.95, 0.02);
  move(0.051, 0.951);
  expect(adapter.run.inputs.triggers).toEqual([
    { min: 0.05, max: 1, cycles: 0, phase: 'return' },
    { min: 0.02, max: 0.951, cycles: 0, phase: 'return' },
  ]);
  move(0.05, 0.4);
  move(0.01, 0);
  move(1, 0);
  move(0, 0);
  expect(adapter.run.inputs.triggers).toEqual([
    { min: 0, max: 1, cycles: 2, phase: 'pull' },
    { min: 0, max: 0.951, cycles: 1, phase: 'pull' },
  ]);
  changed.mockClear();
  adapter.resetTriggers();
  expect(changed).toHaveBeenCalledOnce();
  expect(adapter.run.inputs.triggers).toEqual([null, null]);
  expect(adapter.run.inputs.count).toBe(1);
  adapter.poll();
  expect(adapter.run.inputs.triggers[0]).toEqual({ min: 0, max: 0, cycles: 0, phase: 'pull' });
});

it('keeps absent or invalid channels unavailable without substituting zero or shifting indexes', () => {
  const pad = controller(0, 7);
  pad.axes[0] = Number.NaN;
  pad.buttons[6]!.value = Infinity;
  const { adapter } = setup(pad);
  expect(adapter.snapshot()?.axes[0]).toBeUndefined();
  expect(adapter.snapshot()?.axes[1]).toBe(-0.003);
  expect(adapter.snapshot()?.buttons[6]).toBeUndefined();
  expect(adapter.run.inputs.triggers).toEqual([null, null]);
  pad.buttons[6]!.value = 0;
  adapter.poll();
  pad.buttons[6]!.value = 1;
  adapter.poll();
  pad.buttons[6]!.value = NaN;
  adapter.poll();
  expect(adapter.run.inputs.triggers[0]).toBeNull();
  pad.buttons[6]!.value = 0;
  adapter.poll();
  expect(adapter.run.inputs.triggers[0]?.cycles).toBe(0);
  expect(normalizeGamepad({ ...pad, buttons: [] } as unknown as Gamepad).buttons).toEqual([]);
});

it('resets measurements on selection, replacement, remapping, shape change, disconnect and exit', () => {
  const first = controller(), second = controller(1);
  const { adapter, pads, browser } = setup(first, second);
  function verifyFresh(change: () => void) {
    const current = pads.find(pad => pad.index === adapter.snapshot()!.index)!;
    current.buttons[0]!.pressed = true;
    adapter.poll();
    current.buttons[0]!.pressed = false;
    adapter.poll();
    expect(adapter.run.inputs.count).toBe(1);
    const before = adapter.run;
    change();
    adapter.poll();
    expect(adapter.run).not.toBe(before);
    expect(adapter.run.inputs.count).toBe(0);
  }
  verifyFresh(() => adapter.select(1));
  expect(adapter.snapshot()?.index).toBe(1);
  verifyFresh(() => second.id = 'Replacement');
  verifyFresh(() => second.mapping = '');
  expect(adapter.run.inputs.triggers).toEqual([null, null]);
  verifyFresh(() => second.axes.pop());
  verifyFresh(() => second.buttons.pop());
  verifyFresh(() => browser.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: second })));
  verifyFresh(() => second.connected = false);
  expect(adapter.snapshot()?.index).toBe(0);
  verifyFresh(() => pads.length = 0);
  expect(adapter.available()).toEqual([]);
  const beforeExit = adapter.run;
  adapter.exit();
  expect(adapter.run).not.toBe(beforeExit);
  expect(adapter.run.inputs.observed).toEqual([]);
});

it('samples a steady stick independently of publications and keeps each latest attempt until a switch', () => {
  const { adapter, changed } = setup(controller(), controller(1));
  const run = adapter.run;
  run.start('drift');
  for (let now = 0; now <= 3000; now += 100) adapter.poll(now);
  expect(changed).toHaveBeenCalledOnce();
  expect(run.result('drift')?.status).toBe('complete');
  run.start('circle');
  adapter.poll(3100);
  run.start('return');
  expect(run.result('circle')?.status).toBe('partial');
  run.interrupt();
  expect(run.result('return')?.status).toBe('interrupted');
  run.start('circle');
  expect(run.result('circle')?.status).toBe('running');
  expect(run.result('drift')?.status).toBe('complete');
  adapter.select(1);
  adapter.poll(3200);
  expect(run.result('circle')?.status).toBe('interrupted');
  expect(adapter.run.result('drift')).toBeUndefined();
  expect(adapter.run.result('circle')).toBeUndefined();
});

it.each(['focus', 'gamepadconnected'])('retries blocked discovery on %s and starts a fresh session', (event) => {
  const pad = controller();
  const { adapter, getGamepads, browser } = setup(pad);
  getGamepads.mockImplementationOnce(() => { throw new DOMException('Blocked', 'SecurityError'); });
  adapter.poll();
  expect(adapter.available()).toEqual([]);
  expect(adapter.snapshot()).toBeNull();
  expect(adapter.error).toBe('permission-denied');
  browser.dispatchEvent(new Event(event));
  expect(adapter.error).toBeNull();
  expect(adapter.snapshot()?.id).toBe(pad.id);
  adapter.exit();
});

it('uses the selected actuator and releases haptics on switch and exit', async () => {
  const vibrationActuator = { playEffect: vi.fn().mockResolvedValue('complete'), reset: vi.fn().mockResolvedValue(undefined) };
  const first = Object.assign(controller(), { vibrationActuator });
  const { adapter } = setup(first, controller(1));
  await expect(adapter.vibrate()).resolves.toBe(true);
  expect(vibrationActuator.playEffect).toHaveBeenCalledOnce();
  adapter.select(1);
  adapter.poll();
  expect(vibrationActuator.reset).toHaveBeenCalledOnce();
  await expect(adapter.vibrate()).resolves.toBe(false);
  adapter.select(0);
  adapter.poll();
  adapter.exit();
  expect(vibrationActuator.reset).toHaveBeenCalledTimes(2);
  await expect(adapter.vibrate()).resolves.toBe(false);
});
