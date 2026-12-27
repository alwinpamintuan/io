import { ObservableAdapter } from './adapter';
import { normalizeCapabilityError, type CapabilityError } from '../app/capabilities';
import { ControllerRun } from './ControllerRun';

export interface GamepadSnapshot {
  id: string;
  index: number;
  standard: boolean;
  buttons: readonly number[];
  pressed: readonly boolean[];
  axes: readonly number[];
  timestamp: number;
  haptics: boolean;
}

// Compare against the last plain snapshot, never the browser's live Gamepad object.
// Leave missing channels unpopulated so index positions stay intact without faking zeroes.
function channels<T, V>(
  source: readonly T[],
  previous: readonly V[] | undefined,
  read: (entry: T) => V | undefined,
): readonly V[] {
  let next = previous?.length === source.length ? undefined : new Array<V>(source.length);
  for (let i = 0; i < source.length; i++) {
    const item = source[i];
    const value = item === undefined ? undefined : read(item);
    if (!next && value !== previous![i]) {
      next = previous!.slice(0, i);
      next.length = source.length;
    }
    if (next && value !== undefined) next[i] = value;
  }
  return next ?? previous!;
}

function buttonValue(button: GamepadButton) {
  return Number.isFinite(button?.value) ? Math.max(0, Math.min(1, button.value)) : undefined;
}
function buttonDown(button: GamepadButton) {
  return typeof button?.pressed === 'boolean' ? button.pressed : undefined;
}
function axisValue(axis: number) {
  return Number.isFinite(axis) ? Math.max(-1, Math.min(1, axis)) : undefined;
}

export function normalizeGamepad(pad: Gamepad, previous?: GamepadSnapshot | null): GamepadSnapshot {
  const buttons = channels(pad.buttons, previous?.buttons, buttonValue);
  const pressed = channels(pad.buttons, previous?.pressed, buttonDown);
  const axes = channels(pad.axes, previous?.axes, axisValue);
  const haptics = typeof pad.vibrationActuator?.playEffect === 'function';
  const standard = pad.mapping === 'standard';
  const timestamp = Number.isFinite(pad.timestamp) ? pad.timestamp : 0;
  if (previous && previous.buttons === buttons && previous.pressed === pressed && previous.axes === axes &&
      previous.id === pad.id && previous.index === pad.index && previous.standard === standard &&
      previous.timestamp === timestamp && previous.haptics === haptics) return previous;
  return { id: pad.id, index: pad.index, standard, buttons, pressed, axes, timestamp, haptics };
}

export class GamepadAdapter extends ObservableAdapter<GamepadSnapshot | null> {
  error: CapabilityError | null = null;
  connection: 'unobserved' | 'exposed' | 'disconnected' = 'unobserved';
  private active = false;
  private value: GamepadSnapshot | null = null;
  private selected: number | null = null;
  private pad: Gamepad | null = null;
  private readonly pads: Gamepad[] = [];
  private mapping: GamepadMappingType | undefined;
  private disconnected = false;
  private current = new ControllerRun(0);

  get run(): ControllerRun { return this.current; }
  snapshot(): GamepadSnapshot | null { return this.value; }
  available(): readonly Gamepad[] { return this.pads; }
  select(index: number): void { this.selected = index; }
  supported(): boolean { return typeof navigator.getGamepads === 'function'; }

  resetButtons(): void {
    this.current.resetButtons();
    this.publish();
  }

  resetTriggers(): void {
    this.current.resetTriggers();
    this.publish();
  }

  enter(): void {
    this.active = true;
    this.error = null;
    window.addEventListener('gamepadconnected', this.retry);
    window.addEventListener('focus', this.retry);
    window.addEventListener('gamepaddisconnected', this.onDisconnect);
  }

  exit(): void {
    this.active = false;
    window.removeEventListener('gamepadconnected', this.retry);
    window.removeEventListener('focus', this.retry);
    window.removeEventListener('gamepaddisconnected', this.onDisconnect);
    this.pads.length = 0;
    this.selected = null;
    this.changeSession(null);
    this.publish();
  }

  // Blocked discovery sleeps until a connection or window focus change.
  private retry = (): void => { if (this.error) this.poll(); };

  // A replacement with the same ID and slot can arrive between frame samples.
  private onDisconnect = (event: GamepadEvent): void => {
    if (this.value?.index === event.gamepad.index) this.disconnected = true;
  };

  private changeSession(pad: Gamepad | null): void {
    void this.pad?.vibrationActuator?.reset?.().catch(() => {});
    this.current.interrupt();
    this.disconnected = false;
    this.pad = pad;
    this.mapping = pad?.mapping;
    this.value = null;
    this.current = new ControllerRun(pad?.buttons.length ?? 0);
  }

  private readPads(): Gamepad | null {
    this.pads.length = 0;
    if (!this.supported()) {
      this.error = 'unsupported';
      return null;
    }
    let selected: Gamepad | null = null;
    try {
      for (const pad of navigator.getGamepads()) {
        if (!pad?.connected) continue;
        this.pads.push(pad);
        if (pad.index === this.selected) selected = pad;
      }
      this.error = null;
      return selected ?? this.pads[0] ?? null;
    } catch (error) {
      this.pads.length = 0;
      this.error = normalizeCapabilityError(error);
      return null;
    }
  }

  poll(now = performance.now()): void {
    if (!this.active) return;
    const oldError = this.error;
    const pad = this.readPads();
    const before = this.value;
    const changed = this.disconnected || pad?.index !== before?.index || pad?.id !== before?.id ||
      pad?.mapping !== this.mapping || pad?.axes.length !== before?.axes.length ||
      pad?.buttons.length !== before?.buttons.length;
    if (changed) this.changeSession(pad);
    if (!pad) {
      if (!this.error && this.connection !== 'unobserved') this.connection = 'disconnected';
      if (changed || oldError !== this.error) this.publish();
      return;
    }

    this.connection = 'exposed';
    this.pad = pad;
    const previous = this.value;
    const next = normalizeGamepad(pad, previous);
    this.value = next;
    const inputs = this.current.inputs;
    this.current.sample(now, next, previous);
    if (inputs !== this.current.inputs || previous?.buttons !== next.buttons || previous.pressed !== next.pressed ||
        previous.axes !== next.axes || previous.haptics !== next.haptics) this.publish();
  }

  async vibrate(): Promise<boolean> {
    if (!this.active || !this.pad?.vibrationActuator?.playEffect) return false;
    try {
      return await this.pad.vibrationActuator.playEffect('dual-rumble', {
        duration: 200, startDelay: 0, weakMagnitude: 0.2, strongMagnitude: 0.2,
      }) === 'complete';
    } catch { return false; }
  }
}
