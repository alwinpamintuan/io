export function median(values: readonly number[]): number | null {
  return values.length ? sortedMedian([...values].sort((a, b) => a - b)) : null;
}

function sortedMedian(sorted: ArrayLike<number>): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function estimateRate(ms: number, samples: number) {
  return { hz: Math.round(1000 / ms), ms: Math.round(ms * 10) / 10, samples };
}

/** Bounded, monotonic observation window. Never implies hardware configuration. */
export class TimingWindow {
  private readonly times: Float64Array;
  private first = 0;
  private count = 0;

  constructor(private readonly windowMs = 1000, maximum = 2048) {
    this.times = new Float64Array(maximum);
  }

  add(now: number): void {
    if (!Number.isFinite(now) || !this.times.length || (this.count && now <= this.at(this.count - 1))) return;
    this.prune(now);
    if (this.count === this.times.length) this.dropFirst();
    this.times[(this.first + this.count) % this.times.length] = now;
    this.count++;
  }

  estimate(now: number): { hz: number; ms: number; samples: number } | null {
    const sample = this.measure(now, 7, 100);
    return sample && estimateRate(sample.ms, sample.intervals.length);
  }

  repaint(now: number) {
    const sample = this.measure(now, 10, 1000);
    if (!sample) return null;
    const { intervals, ms, spanMs } = sample;
    let slowFrames = 0;
    const threshold = ms * 1.5;
    for (let i = intervals.length - 1; i >= 0 && intervals[i]! >= threshold; i--) slowFrames++;
    return { ...estimateRate(ms, intervals.length), spanMs, longestMs: intervals.at(-1)!, slowFrames };
  }

  private measure(now: number, minimumIntervals: number, minimumSpan: number) {
    if (!Number.isFinite(now)) return null;
    this.prune(now);
    if (this.count <= minimumIntervals) return null;
    let previous = this.at(0);
    const spanMs = this.at(this.count - 1) - previous;
    if (spanMs < minimumSpan) return null;
    const intervals = new Float64Array(this.count - 1);
    for (let i = 0; i < intervals.length; i++) {
      const current = this.at(i + 1);
      intervals[i] = current - previous;
      previous = current;
    }
    intervals.sort();
    return { intervals, spanMs, ms: sortedMedian(intervals) };
  }

  private at(index: number): number {
    return this.times[(this.first + index) % this.times.length]!;
  }

  private dropFirst(): void {
    this.first = (this.first + 1) % this.times.length;
    this.count--;
  }

  private prune(now: number): void {
    while (this.count && this.at(0) < now - this.windowMs) this.dropFirst();
  }

  reset(): void { this.first = this.count = 0; }
}
