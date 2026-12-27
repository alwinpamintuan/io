import { normalizeCapabilityError } from '../app/capabilities';
import type { CapabilityError } from '../app/capabilities';
import { ObservableAdapter } from './adapter';
import { ChannelCheck } from './ChannelCheck';
import { sceneBalance, REFERENCE_TONE, type HeadphoneScene, type TestSound } from './speakerSounds';

export type Playback = 'left' | 'right' | 'both' | 'pan' | 'scene';
export type ReferenceResult = 'finished' | 'stopped' | 'muted' | 'error';
type Clip = { sound: HeadphoneScene; buffer: AudioBuffer };
export interface AudioSnapshot {
  output: boolean;
  channel: Playback;
  pan: number;
  returning?: boolean;
  cue?: string;
  outputLevel: number;
  loading: boolean;
  error: CapabilityError | 'clip' | null;
}

export class AudioAdapter extends ObservableAdapter<AudioSnapshot> {
  readonly check = new ChannelCheck(
    side => this.playReference(side),
    () => this.stopOutput(),
    () => this.publish(),
  );
  private active = false;
  private pending: AbortController | null = null;
  private resolveReference: ((result: ReferenceResult) => void) | null = null;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private volumePercent = 50;
  looping = false;
  private buffers = new Map<string, AudioBuffer>();
  private playing: {
    source: AudioBufferSourceNode | OscillatorNode;
    gain: GainNode;
    panner: StereoPannerNode;
    scene: Clip | null;
    channel: Playback;
    start: number;
    duration: number;
    peak: number;
  } | null = null;
  private error: AudioSnapshot['error'] = null;

  supported(): boolean { return typeof window.AudioContext === 'function'; }
  get volume(): number { return this.volumePercent; }
  setVolume(percent: number): void {
    this.volumePercent = Math.max(0, Math.min(100, percent));
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.volumePercent / 50, this.context.currentTime, 0.01);
    }
    if (!this.volumePercent && this.resolveReference) this.cancelPlayback('muted');
  }
  enter(): void { this.active = true; this.error = null; }
  exit(): void {
    this.active = false;
    this.check.cancel();
    this.stopOutput();
    this.buffers.clear();
    this.master?.disconnect();
    this.master = null;
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  private async clip(context: AudioContext, url: string, signal: AbortSignal): Promise<AudioBuffer> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Sound unavailable');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    signal.throwIfAborted();
    this.buffers.set(url, buffer);
    return buffer;
  }

  play(channel: Playback, sound: TestSound): Promise<void> {
    return this.startPlayback(channel, sound);
  }

  playReference(side: 'left' | 'right'): Promise<ReferenceResult> {
    return new Promise(resolve => {
      void this.startPlayback(side, REFERENCE_TONE, resolve);
    });
  }

  private endReference(result: ReferenceResult): void {
    this.resolveReference?.(result);
    this.resolveReference = null;
  }

  private async startPlayback(channel: Playback, sound: TestSound, reference?: (result: ReferenceResult) => void): Promise<void> {
    if (!this.active) { reference?.('stopped'); return; }
    this.stopOutput();
    if (reference && !this.volumePercent) { reference('muted'); return; }
    if (!this.supported()) {
      this.error = 'unsupported';
      reference?.('error');
      this.publish();
      return;
    }
    this.resolveReference = reference ?? null;
    this.pending = new AbortController();
    const { signal } = this.pending;
    this.publish();
    let loadingClip = false;
    try {
      if (signal.aborted) return;
      const context = this.context ??= new AudioContext();
      await context.resume();
      if (signal.aborted) return;
      loadingClip = 'url' in sound;
      const ready = 'url' in sound
        ? { sound, buffer: await this.clip(context, sound.url, signal) }
        : sound;
      if (signal.aborted) return;
      this.pending = null;
      this.startCycle(context, channel, ready);
    } catch (error) {
      if (signal.aborted) return;
      this.pending = null;
      this.error = loadingClip ? 'clip' : normalizeCapabilityError(error);
      this.endReference('error');
      this.publish();
    }
  }

  private startCycle(context: AudioContext, channel: Playback, ready: Clip | { frequency: number }): void {
    try {
      let source: AudioBufferSourceNode | OscillatorNode;
      let scene = null;
      let offset = 0;
      let duration = 1;
      let peak = 0.04;
      if ('buffer' in ready) {
        const { sound, buffer } = ready;
        const sample = context.createBufferSource();
        sample.buffer = buffer;
        if (channel === 'scene') {
          scene = ready;
          duration = buffer.duration;
        } else {
          offset = sound.excerpt;
          duration = 3;
          sample.loop = channel === 'pan';
          sample.loopStart = offset;
          sample.loopEnd = offset + duration;
        }
        peak = 0.16;
        source = sample;
      } else {
        const tone = context.createOscillator();
        tone.frequency.value = ready.frequency;
        source = tone;
      }

      if (!this.master) {
        this.master = context.createGain();
        this.master.gain.value = this.volumePercent / 50;
        this.master.connect(context.destination);
      }
      const gain = context.createGain();
      if (!scene) {
        // Downmix before routing so each channel gets an identical reference.
        gain.channelCount = 1;
        gain.channelCountMode = 'explicit';
      }
      const start = context.currentTime;
      const panner = context.createStereoPanner();
      const passes = channel === 'pan' ? 2 : 1;
      // Replay the same attack and decay on the return trip, with a quiet seam.
      gain.gain.setValueAtTime(0, start);
      for (let pass = 0; pass < passes; pass++) {
        const at = start + pass * duration;
        gain.gain.linearRampToValueAtTime(peak, at + 0.03);
        gain.gain.setValueAtTime(peak, at + duration - 0.15);
        gain.gain.linearRampToValueAtTime(0, at + duration);
        if (!scene) {
          const from = channel === 'pan' ? (pass === 0 ? -1 : 1)
            : channel === 'left' ? -1 : channel === 'right' ? 1 : 0;
          panner.pan.setValueAtTime(from, at);
          if (channel === 'pan') {
            panner.pan.setValueAtTime(from, at + duration * 0.06);
            panner.pan.linearRampToValueAtTime(-from, at + duration * 0.84);
          }
        }
      }
      source.connect(gain).connect(panner).connect(this.master);
      this.playing = { source, gain, panner, channel, peak, start, duration, scene };
      // One source covers the entire test, including both legs of Pan.
      // Read the toggle at the boundary so changing it never interrupts a pass.
      source.onended = () => {
        if (this.playing?.source !== source) return;
        this.releaseSource();
        if (this.resolveReference) this.endReference('finished');
        else if (this.looping) return this.startCycle(context, channel, ready);
        this.publish();
      };
      if ('buffer' in source) source.start(start, offset);
      else source.start(start);
      source.stop(start + passes * duration);
      this.publish();
    } catch (error) {
      this.releaseSource();
      this.error = normalizeCapabilityError(error);
      this.endReference('error');
      this.publish();
    }
  }

  private releaseSource(): void {
    if (this.playing) {
      const { source, gain, panner } = this.playing;
      source.onended = null;
      try { source.stop(); } catch { /* Source did not start. */ }
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
      this.playing = null;
    }
  }

  stopOutput(): void { this.cancelPlayback('stopped'); }

  private cancelPlayback(reason: 'stopped' | 'muted'): void {
    this.endReference(reason);
    this.pending?.abort();
    this.pending = null;
    this.error = null;
    this.releaseSource();
    this.publish();
  }

  snapshot(): AudioSnapshot {
    const playing = this.playing;
    const elapsed = playing ? playing.source.context.currentTime - playing.start : 0;
    const scene = playing?.scene;
    const pan = scene ? sceneBalance(scene.buffer, elapsed) : playing?.panner.pan.value ?? 0;
    let cue = '';
    if (scene) for (const [time, label] of scene.sound.cues) {
      if (time > elapsed) break;
      cue = label;
    }
    return {
      output: !!playing,
      channel: playing?.channel ?? 'both',
      pan,
      returning: playing?.channel === 'pan' && elapsed >= playing.duration,
      cue,
      outputLevel: playing && this.volumePercent > 0 ? playing.gain.gain.value / playing.peak : 0,
      loading: !!this.pending,
      error: this.error,
    };
  }
}
