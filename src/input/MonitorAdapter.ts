import { ObservableAdapter, isControl } from './adapter';
import { TimingWindow } from '../utils/statistics';
import { PIXEL_STEPS, PixelInspection, type PixelReading } from './PixelInspection';
import { drawPattern } from './monitorPatterns';

export const MONITOR_MODES = [
  'white', 'black', 'gray', 'red', 'green', 'blue', 'gradient', 'near-black', 'near-white', 'color-ramps',
  'grid', 'checkerboard', 'horizontal-lines', 'vertical-lines', 'motion', 'timing',
] as const;
export type MonitorMode = typeof MONITOR_MODES[number];
export interface MonitorSnapshot {
  mode: MonitorMode;
  canvas: HTMLCanvasElement;
  speed: number;
  direction: 'right' | 'left' | 'down' | 'up';
  paused: boolean;
  pixels: PixelReading;
  repaint: ReturnType<TimingWindow['repaint']>;
}

export class MonitorAdapter extends ObservableAdapter<MonitorSnapshot> {
  readonly canvas = document.createElement('canvas');
  readonly wrapper = document.createElement('section');
  private readonly inspection = new PixelInspection();
  private readonly timing = new TimingWindow(3000, 2048);
  private repaint: MonitorSnapshot['repaint'] = null;
  private lastReading = 0;
  private active = false;
  private generation = 0;
  private mode: MonitorMode = 'white';
  private speed = 180;
  private direction: MonitorSnapshot['direction'] = 'right';
  private paused = false;
  private previous = 0;
  private distance = 0;
  private activity = 0;
  private surface: HTMLElement | null = null;
  private panel: HTMLElement | null = null;
  private autoFullscreen = false;

  constructor() {
    super();
    this.wrapper.className = 'monitor-fullscreen';
    this.wrapper.ariaLabel = 'Monitor inspection';
    this.canvas.tabIndex = 0;
    this.wrapper.append(this.canvas);
    this.wrapper.addEventListener('pointermove', this.reveal);
    this.wrapper.addEventListener('pointerdown', this.reveal);
    this.wrapper.addEventListener('focusin', this.reveal);
    this.wrapper.addEventListener('keydown', this.key);
  }

  supported(): boolean { return true; }
  get canFullscreen(): boolean {
    return document.fullscreenEnabled !== false && typeof this.wrapper.requestFullscreen === 'function' &&
      typeof document.exitFullscreen === 'function';
  }
  get expanded(): boolean { return document.fullscreenElement === this.wrapper; }
  get needsFrame(): boolean {
    // Fullscreen also uses the clock to hide inactive controls.
    return this.expanded || this.mode === 'timing' || (this.mode === 'motion' && !this.paused);
  }

  enter(surface?: HTMLElement, mode: MonitorMode = 'white', panel?: HTMLElement): void {
    this.active = true;
    this.generation++;
    this.surface = surface ?? null;
    this.panel = panel ?? null;
    this.resetDimensions();
    this.setMode(mode);
    document.addEventListener('fullscreenchange', this.onFullscreen);
    window.addEventListener('resize', this.resize);
    this.surface?.addEventListener('keydown', this.key);
  }

  exit(): void {
    this.active = false;
    this.generation++;
    document.removeEventListener('fullscreenchange', this.onFullscreen);
    window.removeEventListener('resize', this.resize);
    this.surface?.removeEventListener('keydown', this.key);
    this.surface = null;
    this.leaveFullscreen();
    this.restorePanel();
    this.panel = null;
    this.resetDimensions();
    this.setMode('white');
  }

  snapshot(): MonitorSnapshot {
    return {
      mode: this.mode, canvas: this.canvas, speed: this.speed, direction: this.direction,
      paused: this.paused, pixels: this.inspection.current, repaint: this.repaint,
    };
  }

  setMode(mode: MonitorMode): void {
    this.inspection.reset();
    this.autoFullscreen = false;
    this.show(mode);
  }

  step(delta: number): void {
    if (this.inspection.current.phase === 'running') return;
    const index = (MONITOR_MODES.indexOf(this.mode) + delta + MONITOR_MODES.length) % MONITOR_MODES.length;
    this.setMode(MONITOR_MODES[index]!);
  }

  setMotion(speed: number, direction: MonitorSnapshot['direction'], paused: boolean): void {
    this.speed = Math.max(0, Math.min(720, speed));
    this.direction = direction;
    this.paused = paused;
    this.previous = 0;
    this.draw();
    this.reveal();
  }

  async startInspection(): Promise<boolean> {
    if (!this.active) return false;
    this.inspection.start();
    this.show(PIXEL_STEPS[0].mode);
    this.autoFullscreen = !this.expanded;
    return this.expanded || this.fullscreen();
  }

  record(choice: NonNullable<PixelReading['answer']>): void {
    if (this.inspection.current.phase !== 'running') return;
    this.inspection.record(choice);
    this.updateInspection();
  }

  back(): void {
    if (this.inspection.current.phase !== 'running') return;
    this.inspection.back();
    this.updateInspection();
  }

  endInspection(): void {
    if (this.inspection.current.phase !== 'running') return;
    this.inspection.cancel();
    this.updateInspection();
  }

  private updateInspection(): void {
    const { phase, index } = this.inspection.current;
    if (phase === 'running') this.show(PIXEL_STEPS[index]!.mode);
    else {
      this.publish();
      if (this.autoFullscreen) this.leaveFullscreen();
    }
  }

  private show(mode: MonitorMode): void {
    this.mode = mode;
    this.canvas.ariaLabel = `${mode} monitor inspection pattern`;
    this.distance = 0;
    this.clearTiming();
    this.draw();
    this.reveal();
  }

  private draw(): void {
    drawPattern(this.snapshot(), this.distance);
    this.publish();
  }

  resetTiming(): void {
    const stale = this.repaint !== null;
    this.clearTiming();
    if (stale) this.draw();
  }

  private clearTiming(): void {
    this.timing.reset();
    this.repaint = null;
    this.lastReading = this.previous = 0;
  }

  poll(now: number): void {
    if (!this.active) return;
    const delta = this.previous ? Math.max(0, now - this.previous) : 0;
    if (delta > 500) this.resetTiming();
    this.previous = now;
    if (this.mode === 'motion' && !this.paused) {
      this.distance += Math.min(50, delta) / 1000 * this.speed * this.dpr;
      this.draw();
    } else if (this.mode === 'timing') {
      this.timing.add(now);
      if (now - this.lastReading >= 300) {
        this.lastReading = now;
        const before = this.repaint;
        this.repaint = this.timing.repaint(now);
        if (before?.hz !== this.repaint?.hz || before?.ms !== this.repaint?.ms) this.draw();
      }
    }

    if (this.expanded && this.panel && now - this.activity > 3000 &&
        !this.panel.contains(document.activeElement) && this.mode !== 'timing') this.hideControls();
  }

  private get dpr() { return Math.min(2, window.devicePixelRatio || 1); }

  private resetDimensions(): void {
    this.canvas.width = Math.max(1, Math.round(Math.min(window.innerWidth || 1440, 1920) * 0.9 * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.canvas.width * 31.2 / 57.2));
  }

  private resize = (): void => {
    if (this.expanded) {
      this.canvas.width = Math.max(1, Math.round(window.innerWidth * this.dpr));
      this.canvas.height = Math.max(1, Math.round(window.innerHeight * this.dpr));
    } else this.resetDimensions();
    this.clearTiming();
    this.draw();
    this.reveal();
  };

  private reveal = (): void => {
    this.activity = performance.now();
    this.wrapper.classList.remove('controls-hidden');
  };

  hideControls(): void {
    this.canvas.focus({ preventScroll: true });
    this.activity = Infinity;
    this.wrapper.classList.add('controls-hidden');
  }

  private key = (event: KeyboardEvent): void => {
    this.reveal();
    if (isControl(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'ArrowRight' || event.code === 'ArrowLeft') {
      event.preventDefault();
      this.step(event.code === 'ArrowRight' ? 1 : -1);
    }
    if (event.code === 'Space' && this.mode === 'motion') {
      event.preventDefault();
      this.setMotion(this.speed, this.direction, !this.paused);
    }
  };

  // Move the existing controls with the canvas. The picker and answers survive native Escape.
  private onFullscreen = (): void => {
    if (this.expanded) {
      if (this.panel && this.panel.parentElement !== this.wrapper) this.wrapper.append(this.panel);
      this.canvas.focus({ preventScroll: true });
    } else {
      this.restorePanel();
      this.surface?.focus({ preventScroll: true });
    }
    this.resize();
  };

  private restorePanel(): void {
    if (this.panel?.parentElement === this.wrapper) this.wrapper.before(this.panel);
    this.wrapper.remove();
    this.autoFullscreen = false;
  }

  leaveFullscreen(): void {
    if (this.expanded) void document.exitFullscreen().catch(() => {});
  }

  async fullscreen(): Promise<boolean> {
    if (!this.active || !this.canFullscreen) return false;
    const generation = this.generation;
    document.querySelector('#app')!.append(this.wrapper);
    try {
      await this.wrapper.requestFullscreen();
      if (!this.active || generation !== this.generation) {
        this.leaveFullscreen();
        return false;
      }
      return true;
    } catch {
      if (generation === this.generation) this.restorePanel();
      return false;
    }
  }
}
