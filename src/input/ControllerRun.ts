import { emptyDiagnostics, measureGamepad, type GamepadDiagnostics } from './gamepadDiagnostics';
import type { GamepadSnapshot } from './GamepadAdapter';
import { StickChecks, type StickMode, type StickResult } from './StickChecks';

/** The most recent attempt of each kind, scoped to one connected controller. */
export class ControllerRun {
  private readonly checks = new Map<StickMode, StickChecks>();
  private active: StickChecks | null = null;

  private readings: GamepadDiagnostics;

  constructor(buttons: number) {
    this.readings = emptyDiagnostics(buttons);
  }

  get inputs(): GamepadDiagnostics { return this.readings; }

  resetButtons(): void {
    this.readings = { ...emptyDiagnostics(this.readings.observed.length), triggers: this.readings.triggers };
  }

  resetTriggers(): void {
    this.readings = { ...this.readings, triggers: [null, null] };
  }

  start(mode: StickMode): void {
    this.finish();
    this.active = new StickChecks(mode);
    this.checks.set(mode, this.active);
  }

  sample(now: number, pad: GamepadSnapshot, previous: GamepadSnapshot | null): void {
    this.readings = measureGamepad(this.readings, pad.pressed, previous?.pressed, pad.buttons, pad.standard);
    if (!this.active || !pad.standard) return;
    this.active.sample(now, pad.axes);
    if (this.active.status !== 'running') this.active = null;
  }

  finish(): void {
    this.active?.finish();
    this.active = null;
  }

  interrupt(): void {
    this.active?.interrupt();
    this.active = null;
  }

  result(mode: StickMode): StickResult | undefined {
    return this.checks.get(mode)?.current;
  }
}
