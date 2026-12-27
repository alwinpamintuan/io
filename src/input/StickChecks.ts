export const RETURN_TRIALS = 3;
export const CIRCLE_SECTORS = 24;
const REST_MS = 3000;
const MAX_GAP_MS = 500;

export interface DriftReading {
  /** Sampled distance from the origin, in normalized axis units. */
  min: number;
  max: number;
  mean: number;
  /** RMS distance from the measured two-dimensional center. */
  jitter: number;
}

export interface ReturnReading {
  phase: 'deflect' | 'release' | 'settle' | 'done';
  count: number;
  last: number | null;
  /** Greatest distance between settled positions, available after two releases. */
  spread: number | null;
}

export interface CircleReading {
  covered: number;
  /** Mean absolute deviation from radius 1, as a fraction. Requires all sectors. */
  error: number | null;
  /** Farthest sampled radius in each clockwise sector from +X. Zero means unvisited. */
  radii: readonly number[];
}

type Pair<T> = readonly [T | null, T | null];
type Status = 'running' | 'complete' | 'partial' | 'interrupted';
export type StickResult = { status: Status } & (
  | { mode: 'drift'; secondsLeft: number; sticks: Pair<DriftReading> }
  | { mode: 'return'; sticks: Pair<ReturnReading> }
  | { mode: 'circle'; sticks: Pair<CircleReading> }
);
export type StickMode = StickResult['mode'];

function hasPair(axes: readonly number[], offset: number): boolean {
  return Number.isFinite(axes[offset]) && Number.isFinite(axes[offset + 1]);
}

export function hasStickAxes(axes: readonly number[]): boolean {
  return hasPair(axes, 0) || hasPair(axes, 2);
}

class Rest {
  private count = 0;
  private min = Infinity;
  private max = 0;
  private mean = 0;
  private x = 0;
  private y = 0;
  private scatter = 0;

  sample(x: number, y: number, radius: number, elapsed: number): boolean {
    this.min = Math.min(this.min, radius);
    this.max = Math.max(this.max, radius);
    this.mean += (radius - this.mean) / ++this.count;
    // Welford's update on both axes captures movement even at constant radius.
    const dx = x - this.x;
    const dy = y - this.y;
    this.x += dx / this.count;
    this.y += dy / this.count;
    this.scatter += dx * (x - this.x) + dy * (y - this.y);
    return elapsed >= REST_MS;
  }

  read(): DriftReading {
    return { min: this.min, max: this.max, mean: this.mean, jitter: Math.sqrt(this.scatter / this.count) };
  }
}

class Returns {
  private phase: ReturnReading['phase'] = 'deflect';
  private released = 0;
  private x = 0;
  private y = 0;
  private count = 0;
  private readonly centers: { x: number; y: number }[] = [];
  private last: number | null = null;
  private spread: number | null = null;

  sample(x: number, y: number, radius: number, elapsed: number): boolean {
    if (this.phase === 'done') return true;
    // Hysteresis distinguishes deliberate motions from small fluctuations.
    // These thresholds govern the exercise, not the controller's dead zone.
    if (this.phase === 'deflect') {
      if (radius >= 0.7) this.phase = 'release';
      return false;
    }
    if (radius > 0.35) {
      this.phase = 'release';
      return false;
    }
    if (this.phase === 'release') {
      this.phase = 'settle';
      this.released = elapsed;
      this.count = this.x = this.y = 0;
    }
    const sinceRelease = elapsed - this.released;
    if (sinceRelease < 250) return false;
    this.x += x;
    this.y += y;
    this.count++;
    if (sinceRelease < 500 || this.count < 2) return false;

    const center = { x: this.x / this.count, y: this.y / this.count };
    for (const previous of this.centers) {
      this.spread = Math.max(this.spread ?? 0, Math.hypot(center.x - previous.x, center.y - previous.y));
    }
    this.last = Math.hypot(center.x, center.y);
    this.centers.push(center);
    this.phase = this.centers.length === RETURN_TRIALS ? 'done' : 'deflect';
    return this.phase === 'done';
  }

  read(): ReturnReading {
    return { phase: this.phase, count: this.centers.length, last: this.last, spread: this.spread };
  }
}

class Circle {
  private readonly radii = new Float64Array(CIRCLE_SECTORS);
  private covered = 0;
  private reading: CircleReading | null = null;

  sample(x: number, y: number, radius: number): boolean {
    if (this.covered === CIRCLE_SECTORS) return true;
    if (radius < 0.5) return false;
    const direction = Math.round(Math.atan2(y, x) * CIRCLE_SECTORS / (2 * Math.PI));
    const sector = (direction + CIRCLE_SECTORS) % CIRCLE_SECTORS;
    const previous = this.radii[sector]!;
    if (radius <= previous) return false;
    if (!previous) this.covered++;
    this.radii[sector] = radius;
    this.reading = null;
    return this.covered === CIRCLE_SECTORS;
  }

  read(): CircleReading {
    if (this.reading) return this.reading;
    const error = this.covered === CIRCLE_SECTORS
      ? this.radii.reduce((sum, radius) => sum + Math.abs(1 - radius), 0) / CIRCLE_SECTORS
      : null;
    this.reading = { covered: this.covered, error, radii: Array.from(this.radii) };
    return this.reading;
  }
}

type Exercise =
  | { mode: 'drift'; sides: [Rest, Rest] }
  | { mode: 'return'; sides: [Returns, Returns] }
  | { mode: 'circle'; sides: [Circle, Circle] };

/** One explicitly started exercise. Feed the selected standard pad on every shared clock tick. */
export class StickChecks {
  private readonly exercise: Exercise;
  private state: Status = 'running';
  private start: number | null = null;
  private elapsed = 0;
  private readonly available = [false, false];

  constructor(mode: StickMode) {
    switch (mode) {
      case 'drift': this.exercise = { mode, sides: [new Rest(), new Rest()] }; break;
      case 'return': this.exercise = { mode, sides: [new Returns(), new Returns()] }; break;
      case 'circle': this.exercise = { mode, sides: [new Circle(), new Circle()] }; break;
    }
  }

  get status(): Status { return this.state; }

  sample(now: number, axes: readonly number[]): void {
    if (this.status !== 'running') return;
    const elapsed = now - (this.start ?? now);
    const gap = elapsed - this.elapsed;
    if (!Number.isFinite(now) || gap < 0 || gap > MAX_GAP_MS) return this.interrupt();
    if (this.start !== null && gap === 0) return;

    // Lock the available pairs on the first sample. A partial pair is never padded with zeros.
    for (let side = 0; side < 2; side++) {
      const present = hasPair(axes, 2 * side);
      if (this.start !== null && present !== this.available[side]) return this.interrupt();
      this.available[side] = present;
    }
    if (!this.available[0] && !this.available[1]) return this.interrupt();
    this.start ??= now;
    this.elapsed = elapsed;
    let complete = true;
    for (let side = 0; side < 2; side++) {
      if (!this.available[side]) continue;
      const x = axes[2 * side]!;
      const y = axes[2 * side + 1]!;
      if (!this.exercise.sides[side]!.sample(x, y, Math.hypot(x, y), elapsed)) complete = false;
    }
    if (complete) this.state = 'complete';
  }

  finish(): void {
    if (this.status === 'running') this.state = 'partial';
  }

  interrupt(): void {
    if (this.status === 'running') this.state = 'interrupted';
  }

  private readings<T>(sides: [{ read(): T }, { read(): T }]): Pair<T> {
    return [this.available[0] ? sides[0].read() : null, this.available[1] ? sides[1].read() : null];
  }

  get current(): StickResult {
    const { mode, sides } = this.exercise;
    const status = this.status;
    switch (mode) {
      case 'drift': {
        const secondsLeft = Math.max(0, Math.ceil((REST_MS - this.elapsed) / 1000));
        return { mode, status, sticks: this.readings(sides), secondsLeft };
      }
      case 'return': return { mode, status, sticks: this.readings(sides) };
      case 'circle': return { mode, status, sticks: this.readings(sides) };
    }
  }
}
