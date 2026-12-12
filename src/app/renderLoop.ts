export interface FrameTime {
  readonly nowMs: number;
  readonly deltaSeconds: number;
}

// The application's sole RAF owner. Adapters and controllers receive this clock.
export class RenderLoop {
  private requestId: number | null = null;
  private previousMs: number | null = null;
  private running = false;

  constructor(private readonly update: (time: FrameTime) => boolean | void) {}

  // Idle views return false. Events can restart the clock without a stale delta.
  readonly wake = (): void => {
    if (this.running && !document.hidden && this.requestId === null) {
      this.requestId = requestAnimationFrame(this.frame);
    }
  };

  start(): void {
    if (this.running) return;
    this.running = true;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.onVisibilityChange();
  }

  stop(): void {
    this.running = false;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.cancelFrame();
  }

  private cancelFrame(): void {
    if (this.requestId !== null) cancelAnimationFrame(this.requestId);
    this.requestId = null;
    this.previousMs = null;
  }

  private readonly onVisibilityChange = (): void => {
    this.cancelFrame();
    this.wake();
  };

  private readonly frame = (nowMs: number): void => {
    this.requestId = null;
    const deltaSeconds = this.previousMs === null ? 0 : Math.max(0, (nowMs - this.previousMs) / 1000);
    this.previousMs = nowMs;
    const keepRunning = this.update({ nowMs, deltaSeconds });
    if (keepRunning !== false) this.wake();
    else if (this.requestId === null) this.previousMs = null;
  };
}
