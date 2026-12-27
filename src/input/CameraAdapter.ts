import { ObservableAdapter } from './adapter';
import { MediaCapture, type CaptureState } from './MediaCapture';
import { MediaInputs } from './MediaInputs';
import { PreviewTiming, type PreviewReading, supportsPreviewTiming } from './PreviewTiming';

export interface CameraSnapshot {
  state: CaptureState;
  settings: MediaTrackSettings | null;
  video: HTMLVideoElement | null;
}

export class CameraAdapter extends ObservableAdapter<CameraSnapshot> {
  private active = false;
  private playing = false;
  private readonly video = document.createElement('video');
  private readonly timing = new PreviewTiming();
  private readonly capture = new MediaCapture(() => {
    if (this.capture.state === 'live') {
      if (this.capture.muted) this.timing.interrupt();
      if (this.playing) this.publish();
      return;
    }
    this.timing.interrupt();
    this.playing = false;
    if (this.video.srcObject) {
      this.video.pause();
      this.video.srcObject = null;
    }
    this.publish();
  });
  readonly inputs = new MediaInputs('videoinput', () => this.publish());

  constructor() {
    super();
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    // Playback can pause independently of track mute while the frame clock sleeps.
    this.video.onpause = this.video.onplaying = () => {
      if (!this.playing) return;
      if (!this.ready) this.timing.interrupt();
      this.publish();
    };
    // Mobile cameras can switch aspect ratio without replacing the live track.
    this.video.onresize = () => { if (this.playing) this.publish(); };
  }

  get ready(): boolean {
    return this.playing && !this.capture.muted && !this.video.paused && !this.video.ended;
  }

  get timingSupported(): boolean {
    return supportsPreviewTiming(this.video);
  }

  get comparison(): PreviewReading {
    return this.timing.current;
  }

  startCheck(now: number): void {
    if (!this.ready || this.comparison.phase === 'running') return;
    this.timing.start(this.video, now);
    this.publish();
  }

  cancelCheck(): void {
    if (this.comparison.phase === 'idle') return;
    this.timing.reset();
    this.publish();
  }

  interruptCheck(): void {
    if (this.comparison.phase !== 'running') return;
    this.timing.interrupt();
    this.publish();
  }

  poll(now: number): void {
    const before = this.comparison;
    if (before.phase !== 'running') return;
    if (this.ready) this.timing.poll(now);
    else this.timing.interrupt();
    if (this.comparison !== before) this.publish();
  }

  supported(): boolean {
    return !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;
  }

  enter(): void {
    this.active = true;
    this.inputs.enter();
  }

  exit(): void {
    this.active = false;
    this.inputs.exit();
    this.timing.reset();
    this.stop();
  }

  async select(id: string): Promise<void> {
    this.inputs.selected = id;
    if (this.capture.state === 'live' || this.capture.state === 'requesting') await this.start();
    else this.cancelCheck();
  }

  stop(): void {
    this.capture.stop();
  }

  async start(): Promise<void> {
    if (!this.active) return;
    this.timing.reset();
    const stream = await this.capture.request({ video: this.inputs.constraint(), audio: false });
    if (!stream || stream !== this.capture.stream) return;
    try {
      this.video.srcObject = stream;
      await this.video.play();
    } catch {
      if (stream !== this.capture.stream) return;
      this.stop();
      this.capture.state = 'unknown';
      this.publish();
      return;
    }
    if (stream !== this.capture.stream) return;
    this.playing = true;
    this.publish();
    await this.inputs.refresh();
  }

  snapshot(): CameraSnapshot {
    const state = this.capture.state === 'live' && !this.playing ? 'requesting' : this.capture.state;
    return {
      state,
      settings: this.playing ? this.capture.settings : null,
      video: this.playing ? this.video : null,
    };
  }
}
