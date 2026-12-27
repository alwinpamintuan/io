import { ObservableAdapter, isControl } from './adapter';
import { KEY_PROFILE_CODES, type KeyProfile } from './keyboardCoverage';
import { keyboardCode } from './keyboardLayout';

function observedCode(event: KeyboardEvent): string | null {
  if (event.code && event.code !== 'Unidentified') return event.code;
  // Without a physical code, key can contain arbitrary text from an input method.
  if (event.isComposing && event.type === 'keydown') return null;
  const code = keyboardCode(event);
  return KEY_PROFILE_CODES['Full size'].has(code) ? code : null;
}

export const PRESS_TARGET = 10;
export interface PressReading {
  phase: 'idle' | 'selecting' | 'counting' | 'complete' | 'interrupted';
  code: string | null;
  count: number;
}

export interface KeyboardSnapshot {
  held: ReadonlyMap<string, number>; tested: ReadonlySet<string>; last: string | null;
  holdMs: number | null; repeatMs: number | null;
}
export class KeyboardAdapter extends ObservableAdapter<KeyboardSnapshot> {
  private active = false;
  private layout: KeyProfile = 'Full size';
  private held = new Map<string, number>();
  private tested = new Set<string>();
  private repeats = new Map<string, number>();
  private preHeld = new Set<string>();
  private highest = 0;
  private check: PressReading = { phase: 'idle', code: null, count: 0 };
  private standalone: { tested: Set<string>; highest: number; check: PressReading } | null = null;
  private targetWasHeld = false;
  private last: string | null = null;
  private holdMs: number | null = null;
  private repeatMs: number | null = null;
  constructor(private readonly browser: Window = window, private readonly surface: HTMLElement | null = null) { super(); }
  supported(): boolean { return true; }
  enter(): void {
    if (this.active) return;
    this.active = true; this.clearHeld();
    this.browser.addEventListener('keydown', this.down); this.browser.addEventListener('keyup', this.up);
    this.browser.addEventListener('blur', this.clearHeld);
  }
  exit(): void {
    this.active = false;
    this.browser.removeEventListener('keydown', this.down); this.browser.removeEventListener('keyup', this.up);
    this.browser.removeEventListener('blur', this.clearHeld); this.clearHeld();
  }
  get profile(): KeyProfile { return this.layout; }
  setProfile(profile: KeyProfile): void {
    if (this.layout === profile) return;
    this.layout = profile;
    this.publish();
  }
  get peak(): number { return this.highest; }
  get pressCheck(): PressReading { return { ...this.check }; }

  beginGuided(): void {
    this.standalone = { tested: this.tested, highest: this.highest, check: this.check };
    this.tested = new Set();
    this.reset();
  }
  endGuided(): void {
    if (!this.standalone) return;
    this.tested = this.standalone.tested;
    this.highest = this.standalone.highest;
    this.check = this.standalone.check;
    this.standalone = null;
    this.clearHeld();
  }

  restartPeak(): void {
    // Keep the live display accurate while excluding keys held before this trial.
    this.preHeld = new Set(this.held.keys());
    this.highest = 0;
    this.publish();
  }
  startPressCheck(code?: string): void {
    if (!this.active) return;
    this.targetWasHeld = !!code && this.held.has(code);
    this.check = code
      ? { phase: 'counting', code, count: 0 }
      : { phase: 'selecting', code: null, count: 0 };
    this.publish();
  }
  finishPressCheck(): void {
    if (this.check.phase !== 'counting') return;
    this.check.phase = 'complete';
    this.publish();
  }
  cancelPressCheck(): void {
    this.check = { phase: 'idle', code: null, count: 0 };
    this.publish();
  }
  reset(): void {
    this.tested.clear();
    this.highest = 0;
    this.check = { phase: 'idle', code: null, count: 0 };
    this.clearHeld();
  }
  snapshot(): KeyboardSnapshot { return { held: new Map(this.held), tested: new Set(this.tested), last: this.last, holdMs: this.holdMs, repeatMs: this.repeatMs }; }
  private clearHeld = (): void => {
    this.held.clear();
    this.preHeld.clear();
    this.targetWasHeld = false;
    this.repeats.clear();
    this.last = null;
    this.holdMs = null;
    this.repeatMs = null;
    if (this.check.phase === 'selecting' || this.check.phase === 'counting') this.check.phase = 'interrupted';
    this.publish();
  };
  private down = (event: KeyboardEvent): void => {
    if (isControl(event.target) || this.surface && event.target !== this.surface) return;
    const code = observedCode(event); if (!code) return;
    if (!event.isComposing && (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace'].includes(code) || /^F(?:[1-9]|1[0-2])$/.test(code)) && event.cancelable && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) event.preventDefault();
    const previous = this.repeats.get(code);
    if (event.repeat) {
      if (previous === undefined || event.timeStamp < previous) return;
      this.repeatMs = event.timeStamp - previous;
    } else {
      if (this.held.has(code)) return;
      this.held.set(code, event.timeStamp);
      this.tested.add(code);
      this.repeatMs = null;
      this.highest = Math.max(this.highest, this.held.size - this.preHeld.size);
      if (this.check.phase === 'selecting' && !this.check.code) this.check.code = code;
    }
    this.repeats.set(code, event.timeStamp); this.last = code; this.publish();
  };
  private up = (event: KeyboardEvent): void => {
    const code = observedCode(event); if (!code) return;
    const start = this.held.get(code);
    if (start === undefined || event.timeStamp < start) return;
    this.holdMs = Math.round(event.timeStamp - start);
    if (this.last !== code) this.repeatMs = null;
    this.held.delete(code);
    this.preHeld.delete(code);
    this.repeats.delete(code);
    this.last = code;
    if (this.check.code === code) {
      if (this.check.phase === 'selecting') this.check.phase = 'counting';
      else if (this.check.phase === 'counting' && !this.targetWasHeld) this.check.count++;
      this.targetWasHeld = false;
    }
    this.publish();
  };
}
