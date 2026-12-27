import { normalizeCapabilityError } from '../app/capabilities';
import { ObservableAdapter } from './adapter';
import { MediaCapture, type CaptureState } from './MediaCapture';
import { MediaInputs } from './MediaInputs';
import { LevelComparison, type MicrophoneComparison } from './MicrophoneComparison';

export interface MicrophoneSnapshot {
  state: CaptureState;
  amplitude: number;
  waveform: Float32Array;
  settings: MediaTrackSettings | null;
}

const idle: MicrophoneComparison = { phase: 'idle' };

export class MicrophoneAdapter extends ObservableAdapter<MicrophoneSnapshot> {
  private active = false;
  private generation = 0;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly waveform = new Float32Array(512);
  private amplitude = 0;
  private settings: MediaTrackSettings | null = null;
  private check: LevelComparison | null = null;
  readonly inputs = new MediaInputs('audioinput', () => this.publish());
  private readonly capture = new MediaCapture(() => {
    // Read settings when the capture changes, outside the waveform sampling loop.
    this.settings = this.capture.settings;
    if (this.capture.muted) this.interruptSignal();
    if (this.capture.state !== 'live') this.clearSignal();
    if (this.capture.state === 'device-disconnected') {
      this.cancelComparison();
      this.closeContext();
    }
    this.publish();
  });

  get comparison(): MicrophoneComparison {
    return this.check?.current ?? idle;
  }

  get sampling(): boolean {
    return this.analyser !== null && !this.capture.muted && this.context?.state === 'running';
  }

  startComparison(): void {
    if (this.active && this.sampling) this.check = new LevelComparison();
  }

  cancelComparison(): void {
    this.check = null;
  }

  supported(): boolean {
    return typeof window.AudioContext === 'function' && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;
  }

  enter(): void {
    this.active = true;
    this.inputs.enter();
  }

  exit(): void {
    this.active = false;
    this.inputs.exit();
    this.cancelComparison();
    this.stop();
  }

  private clearSignal(): void {
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.source = null;
    this.analyser = null;
    this.interruptSignal();
  }

  private interruptSignal(): void {
    this.check?.interrupt();
    this.waveform.fill(0);
    this.amplitude = 0;
  }

  private closeContext(): void {
    if (!this.context) return;
    this.context.onstatechange = null;
    void this.context.close().catch(() => {});
    this.context = null;
  }

  stop(): void {
    this.generation++;
    this.capture.stop();
    this.closeContext();
  }

  async select(id: string): Promise<void> {
    this.cancelComparison();
    this.inputs.selected = id;
    if (this.capture.state === 'live' || this.capture.state === 'requesting') await this.start();
  }

  async start(): Promise<void> {
    if (!this.active) return;
    this.cancelComparison();
    this.stop();
    const generation = this.generation;
    if (!window.isSecureContext) {
      this.capture.state = 'secure-context-required';
      this.publish();
      return;
    }
    if (typeof window.AudioContext !== 'function') {
      this.capture.state = 'unsupported';
      this.publish();
      return;
    }
    this.capture.state = 'requesting';
    this.publish();
    try {
      const context = new AudioContext();
      this.context = context;
      await context.resume();
      if (!this.active || generation !== this.generation) return;
      const constraint = this.inputs.constraint();
      const stream = await this.capture.request({
        audio: {
          ...(constraint === true ? {} : constraint),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      if (!this.active || generation !== this.generation) return;
      if (!stream || stream !== this.capture.stream) return this.closeContext();

      this.source = context.createMediaStreamSource(stream);
      this.analyser = context.createAnalyser();
      this.analyser.fftSize = this.waveform.length;
      this.source.connect(this.analyser); // Intentionally has no connection to destination.
      // Wake a sleeping meter when the OS returns the audio session to this tab.
      context.onstatechange = () => {
        if (context !== this.context) return;
        if (!this.sampling) this.interruptSignal();
        this.publish();
      };
      this.publish();
      await this.inputs.refresh();
    } catch (error) {
      if (generation === this.generation) {
        this.stop();
        this.capture.state = normalizeCapabilityError(error);
        this.publish();
      }
    }
  }

  poll(now: number): void {
    if (!this.active || !this.analyser) return;
    // An interrupted audio context can keep returning the last analyser frame.
    if (!this.sampling) {
      this.interruptSignal();
      this.publish();
      return;
    }
    this.analyser.getFloatTimeDomainData(this.waveform);
    let energy = 0;
    let peak = 0;
    for (let i = 0; i < this.waveform.length; i++) {
      const sample = this.waveform[i]!;
      energy += sample * sample;
      peak = Math.max(peak, Math.abs(sample));
    }
    this.amplitude = Math.sqrt(energy / this.waveform.length);
    this.check?.sample(now, this.amplitude, peak);
    this.publish();
  }

  snapshot(): MicrophoneSnapshot {
    return {
      state: this.capture.state,
      amplitude: this.amplitude,
      waveform: this.waveform,
      settings: this.settings,
    };
  }
}
