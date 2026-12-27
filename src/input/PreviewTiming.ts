const durationMs = 5000;
const maxPollGapMs = 500;

export type PreviewReading =
  | { phase: 'idle' | 'unsupported' | 'interrupted' }
  | { phase: 'running'; secondsLeft: number }
  | { phase: 'complete'; frames: number; fps: number | null; longestGapMs: number | null };

export function supportsPreviewTiming(video: HTMLVideoElement): boolean {
  return typeof video.requestVideoFrameCallback === 'function' &&
    typeof video.cancelVideoFrameCallback === 'function';
}

interface Run {
  video: HTMLVideoElement;
  pending: number | null;
  end: number;
  lastPoll: number;
  lastFrame: number;
  frames: number;
  longest: number;
}

/** Measure callback delivery, including the waits before and after observed frames. */
export class PreviewTiming {
  private run: Run | null = null;
  private result: PreviewReading = { phase: 'idle' };

  get current(): PreviewReading {
    return this.result;
  }

  start(video: HTMLVideoElement, now: number): void {
    this.reset();
    if (!supportsPreviewTiming(video)) {
      this.result = { phase: 'unsupported' };
      return;
    }

    const run: Run = {
      video, pending: null, end: now + durationMs, lastPoll: now,
      lastFrame: now, frames: 0, longest: 0,
    };
    this.run = run;
    this.result = { phase: 'running', secondsLeft: durationMs / 1000 };
    const observe = (time: number) => {
      if (this.run !== run) return;
      run.pending = null;
      if (time >= run.end) return;
      if (time >= run.lastFrame) {
        run.longest = Math.max(run.longest, time - run.lastFrame);
        run.lastFrame = time;
        run.frames++;
      }
      run.pending = video.requestVideoFrameCallback(observe);
    };
    run.pending = video.requestVideoFrameCallback(observe);
  }

  poll(now: number): void {
    const run = this.run;
    if (!run || this.result.phase !== 'running') return;
    // The first animation timestamp can precede the click that started the check.
    if (now < run.lastPoll) return;
    if (now - run.lastPoll > maxPollGapMs) return this.interrupt();
    run.lastPoll = now;
    if (now < run.end) {
      const secondsLeft = Math.ceil((run.end - now) / 1000);
      if (secondsLeft !== this.result.secondsLeft) this.result = { phase: 'running', secondsLeft };
      return;
    }
    this.release();
    this.result = {
      phase: 'complete',
      frames: run.frames,
      fps: run.frames ? run.frames * 1000 / durationMs : null,
      longestGapMs: run.frames ? Math.max(run.longest, run.end - run.lastFrame) : null,
    };
  }

  interrupt(): void {
    if (!this.run) return;
    this.release();
    this.result = { phase: 'interrupted' };
  }

  reset(): void {
    this.release();
    this.result = { phase: 'idle' };
  }

  private release(): void {
    const run = this.run;
    this.run = null;
    if (run && run.pending !== null) run.video.cancelVideoFrameCallback(run.pending);
  }
}
