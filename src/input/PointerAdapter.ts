import { TimingWindow } from '../utils/statistics';
import { ObservableAdapter } from './adapter';

// The order follows the bits of PointerEvent.buttons, not the values of PointerEvent.button.
export const MOUSE_BUTTONS = ['Left', 'Right', 'Middle', 'Back', 'Forward'] as const;
export const CLICK_TARGET = 20;
export const DRAG_DISTANCE = 300;
const RECENT_INTERVALS = 5;

export interface MouseDiagnostics {
  readonly lastButton: number | null;
  readonly counts: readonly number[];
  readonly intervals: readonly (readonly number[])[];
  readonly clicks: {
    readonly state: 'idle' | 'running' | 'finished' | 'cancelled';
    readonly count: number;
    readonly intervals: readonly number[];
    readonly shortestMs: number | null;
  };
  readonly drag: {
    readonly state: 'idle' | 'ready' | 'dragging' | 'finished' | 'interrupted' | 'cancelled';
    readonly distance: number;
  };
}

const idleClicks: MouseDiagnostics['clicks'] = { state: 'idle', count: 0, intervals: [], shortestMs: null };
const initialDiagnostics: MouseDiagnostics = {
  lastButton: null,
  counts: MOUSE_BUTTONS.map(() => 0),
  intervals: MOUSE_BUTTONS.map(() => []),
  clicks: idleClicks,
  drag: { state: 'idle', distance: 0 },
};

function appendInterval(recent: readonly number[], interval: number): number[] {
  return [...recent, interval].slice(-RECENT_INTERVALS);
}

function recordPress(observed: MouseDiagnostics, index: number, interval: number | null): MouseDiagnostics {
  const counts = [...observed.counts];
  counts[index] = counts[index]! + 1;
  const intervals = [...observed.intervals];
  if (interval !== null) intervals[index] = appendInterval(intervals[index]!, interval);

  let { clicks } = observed;
  if (index === 0 && clicks.state === 'running') {
    // The first press in a trial has no interval, even if the user clicked before starting.
    const withinTrial = clicks.count > 0 && interval !== null;
    clicks = {
      state: 'running',
      count: clicks.count + 1,
      intervals: withinTrial ? appendInterval(clicks.intervals, interval) : clicks.intervals,
      shortestMs: withinTrial ? Math.min(clicks.shortestMs ?? Infinity, interval) : clicks.shortestMs,
    };
  }
  return { ...observed, lastButton: index, counts, intervals, clicks };
}

export interface PointerSnapshot {
  buttons: number;
  wheel: { x: number; y: number; mode: number; angle: number };
  trail: readonly { x: number; y: number; time: number }[];
  extra?: readonly { index: number; down: boolean }[];
}

export class PointerAdapter extends ObservableAdapter<PointerSnapshot> {
  readonly timing = new TimingWindow();
  private active = false;
  private buttons = 0;
  private navigationButtons = 0;
  private extra = new Map<number, boolean>();
  private presses: number[] = [];
  private observed = initialDiagnostics;
  private dragPointer: { id: number; x: number; y: number } | null = null;
  private wheel = { x: 0, y: 0, mode: 0, angle: 0 };
  private trail: { x: number; y: number; time: number }[] = [];

  constructor(private readonly surface: HTMLElement, private readonly browser: Window = window) { super(); }
  supported(): boolean { return 'PointerEvent' in this.browser; }

  enter(): void {
    if (this.active) return;
    this.active = true;
    this.reset();
    this.surface.addEventListener('pointermove', this.move);
    this.surface.addEventListener('pointerdown', this.down);
    this.browser.addEventListener('pointerup', this.up);
    this.browser.addEventListener('pointermove', this.releaseOutside);
    this.surface.addEventListener('wheel', this.scroll, { passive: false });
    this.surface.addEventListener('contextmenu', this.context);
    this.surface.addEventListener('auxclick', this.auxiliary);
    this.surface.addEventListener('pointercancel', this.clear);
    this.browser.addEventListener('pointercancel', this.cancelOutside);
    this.surface.addEventListener('pointerenter', this.enterSurface);
    this.surface.addEventListener('pointerleave', this.leave);
    this.surface.addEventListener('lostpointercapture', this.lostCapture);
    this.browser.addEventListener('blur', this.clear);
  }

  exit(): void {
    this.active = false;
    this.surface.removeEventListener('pointermove', this.move);
    this.surface.removeEventListener('pointerdown', this.down);
    this.browser.removeEventListener('pointerup', this.up);
    this.browser.removeEventListener('pointermove', this.releaseOutside);
    this.surface.removeEventListener('wheel', this.scroll);
    this.surface.removeEventListener('contextmenu', this.context);
    this.surface.removeEventListener('pointercancel', this.clear);
    this.browser.removeEventListener('pointercancel', this.cancelOutside);
    this.surface.removeEventListener('pointerenter', this.enterSurface);
    this.surface.removeEventListener('pointerleave', this.leave);
    this.surface.removeEventListener('lostpointercapture', this.lostCapture);
    this.surface.removeEventListener('auxclick', this.auxiliary);
    this.browser.removeEventListener('blur', this.clear);
    this.reset();
  }

  reset(): void {
    this.extra.clear();
    this.observed = initialDiagnostics;
    this.wheel = { x: 0, y: 0, mode: 0, angle: 0 };
    this.clear();
  }

  snapshot(): PointerSnapshot {
    return {
      buttons: this.buttons,
      extra: [...this.extra].map(([index, down]) => ({ index, down })),
      wheel: { ...this.wheel },
      trail: [...this.trail],
    };
  }

  // Kept separate from the high-frequency scene snapshot. Reads never copy the histories.
  diagnostics(): MouseDiagnostics { return this.observed; }
  get hasTrail(): boolean { return this.trail.length > 0; }

  startClicks(): void {
    if (!this.active) return;
    this.cancelActive();
    this.observed = { ...this.observed, clicks: { ...idleClicks, state: 'running' } };
    this.publish();
  }

  finishClicks(): void {
    const { clicks } = this.observed;
    if (clicks.state !== 'running') return;
    this.observed = { ...this.observed, clicks: { ...clicks, state: 'finished' } };
    this.publish();
  }

  startDrag(): void {
    if (!this.active) return;
    this.cancelActive();
    this.observed = { ...this.observed, drag: { state: 'ready', distance: 0 } };
    this.publish();
  }

  cancelCheck(): void {
    const previous = this.observed;
    this.cancelActive();
    if (this.observed !== previous) this.publish();
  }

  private cancelActive(): void {
    const { clicks, drag } = this.observed;
    if (clicks.state === 'running') this.observed = { ...this.observed, clicks: { ...clicks, state: 'cancelled' } };
    if (drag.state === 'ready' || drag.state === 'dragging') this.endDrag('cancelled');
  }

  prune(now: number): boolean {
    if (!this.trail.length || now - this.trail[0]!.time < 650) return false;
    this.trail = this.trail.filter(sample => now - sample.time < 650);
    return true;
  }

  private clear = (event?: Event): void => {
    if (event && 'pointerId' in event && this.dragPointer && event.pointerId !== this.dragPointer.id) return;
    if (event && 'pointerType' in event && event.pointerType !== 'mouse'
      && (event.pointerType || !this.dragPointer)) return;
    this.cancelActive();
    this.releaseCapture();
    this.buttons = 0;
    this.navigationButtons = 0;
    this.extra.forEach((_, i) => this.extra.set(i, false));
    this.presses = [];
    this.trail = [];
    this.timing.reset();
    this.publish();
  };

  private cancelOutside = (event: PointerEvent): void => {
    if (event.target !== this.surface && (this.buttons || this.dragPointer)) this.clear(event);
  };

  private releaseOutside = (event: PointerEvent): void => {
    // Releasing a side button while another is held emits pointermove, even over controls.
    if (this.navigationButtons && event.target !== this.surface && (this.navigationButtons & ~event.buttons)) {
      this.up(event);
    }
  };

  private enterSurface = (event: PointerEvent): void => {
    // Buttons can change outside the surface. Show the current chord without counting it.
    if (event.pointerType !== 'mouse' || this.buttons === event.buttons) return;
    this.buttons = event.buttons;
    this.navigationButtons &= event.buttons;
    this.publish();
  };

  private leave = (event: PointerEvent): void => {
    // Without capture we cannot verify the held path across a gap in movement.
    if (this.dragPointer?.id === event.pointerId && !this.surface.hasPointerCapture?.(event.pointerId)) {
      this.clear(event);
    }
  };

  private lostCapture = (event: PointerEvent): void => {
    if (this.dragPointer && event.pointerId === this.dragPointer.id) this.clear(event);
  };

  private releaseCapture(): void {
    const pointer = this.dragPointer;
    this.dragPointer = null;
    if (pointer && this.surface.hasPointerCapture?.(pointer.id)) this.surface.releasePointerCapture(pointer.id);
  }

  private endDrag(state: 'cancelled' | 'interrupted' | 'finished'): void {
    this.observed = { ...this.observed, drag: { ...this.observed.drag, state } };
    this.releaseCapture();
  }

  private move = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    let samples: PointerEvent[] = [];
    try { samples = event.getCoalescedEvents?.() ?? []; } catch { /* Event remains usable. */ }
    if (!samples.length) samples = [event];
    this.transitions(event);
    const pointer = this.dragPointer;
    let distance = this.observed.drag.distance;
    for (const sample of samples) {
      this.timing.add(sample.timeStamp);
      this.trail.push({ x: sample.clientX, y: sample.clientY, time: sample.timeStamp });
      if (pointer && pointer.id === event.pointerId) {
        distance += Math.hypot(sample.clientX - pointer.x, sample.clientY - pointer.y);
        pointer.x = sample.clientX;
        pointer.y = sample.clientY;
      }
    }
    if (distance !== this.observed.drag.distance) {
      this.observed = { ...this.observed, drag: { state: 'dragging', distance: Math.min(distance, DRAG_DISTANCE) } };
      if (distance >= DRAG_DISTANCE) this.endDrag('finished');
    }
    if (this.trail.length > 128) this.trail.splice(0, this.trail.length - 128);
    this.prune(event.timeStamp);
    this.publish();
  };

  private down = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.transitions(event);
    if (event.button >= 5) this.extra.set(event.button, true);
    this.auxiliary(event);
    this.publish();
  };

  private transitions(event: PointerEvent): void {
    // Moving onto the surface with a button already held is not a press here.
    // A second button pressed during a chord is delivered via pointermove.
    const enteringHeld = event.type === 'pointermove' && !this.buttons && event.button === -1;
    const newlyPressed = enteringHeld || event.target !== this.surface ? 0 : event.buttons & ~this.buttons;
    // Browsers can navigate on release. Only claim Back/Forward presses made here.
    if (event.button === 3 || event.button === 4) {
      const bit = 1 << event.button;
      if (this.navigationButtons & bit & ~event.buttons) event.preventDefault();
      if (newlyPressed & bit) this.navigationButtons |= bit;
    }
    this.navigationButtons &= event.buttons;
    this.buttons = event.buttons;
    if (this.dragPointer && !(this.buttons & 1)) this.endDrag('interrupted');
    if (!newlyPressed) return;
    if (event.button === 0 && (newlyPressed & 1) && this.observed.drag.state === 'ready') {
      this.observed = { ...this.observed, drag: { state: 'dragging', distance: 0 } };
      this.dragPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      // Track a held button even when movement crosses the dock or other controls.
      try { this.surface.setPointerCapture?.(event.pointerId); } catch { /* Capture requires an active pointer. */ }
    }
    for (let index = 0; index < MOUSE_BUTTONS.length; index++) {
      if (!(newlyPressed & (1 << index))) continue;
      const previous = this.presses[index];
      const interval = previous === undefined ? null : Math.round(event.timeStamp - previous);
      this.presses[index] = event.timeStamp;
      this.observed = recordPress(this.observed, index, interval);
    }
  }

  private up = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.transitions(event);
    if (event.button >= 5) this.extra.set(event.button, false);
    this.publish();
  };

  private scroll = (event: WheelEvent): void => {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.surface.clientHeight : 1);
    this.wheel = { x: event.deltaX, y: event.deltaY, mode: event.deltaMode, angle: this.wheel.angle + pixels * 0.015 };
    this.publish();
  };
  private context = (event: MouseEvent): void => { event.preventDefault(); };
  private auxiliary = (event: MouseEvent): void => { if (event.button === 1 || event.button >= 3) event.preventDefault(); };
}
