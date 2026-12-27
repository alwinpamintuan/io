import { normalizeCapabilityError } from '../app/capabilities';
import type { CapabilityError } from '../app/capabilities';

export type CaptureState = 'idle' | 'requesting' | 'live' | CapabilityError;
export const PAUSED_INPUT_HINT = 'Check device access. If the input stays paused, select Stop, then Start.';
export const ERROR_TEXT: Record<CapabilityError, string> = {
  unsupported: 'This browser does not support this test.',
  'permission-denied': 'Access was denied. Allow access in your browser settings, then retry.',
  'device-unavailable': 'The source is unavailable, missing, or busy. Check it and retry.',
  'device-disconnected': 'Capture ended or the source disconnected. Check the connection and try again.',
  'secure-context-required': 'Camera and microphone tests require HTTPS or localhost.',
  unknown: 'The test could not start. Please retry.',
};

/** Generation guard stops streams that resolve after exit, hide, cancel, or another request. */
export class MediaCapture {
  state: CaptureState = 'idle';
  stream: MediaStream | null = null;
  private generation = 0;
  private track: MediaStreamTrack | null = null;
  get muted(): boolean { return this.track?.muted === true; }
  get settings(): MediaTrackSettings | null { return this.track?.getSettings?.() ?? null; }
  private readonly onMuteChange = (): void => this.changed();
  private readonly onEnded = (): void => {
    this.stop();
    this.state = 'device-disconnected';
    this.changed();
  };
  constructor(private readonly changed: () => void, private readonly browser: Window & typeof globalThis = window) {}
  async request(constraints: MediaStreamConstraints): Promise<MediaStream | null> {
    this.stop(); const generation = this.generation;
    if (!this.browser.isSecureContext) { this.state = 'secure-context-required'; this.changed(); return null; }
    if (!this.browser.navigator.mediaDevices?.getUserMedia) { this.state = 'unsupported'; this.changed(); return null; }
    this.state = 'requesting'; this.changed();
    try {
      const stream = await this.browser.navigator.mediaDevices.getUserMedia(constraints);
      if (generation !== this.generation) { stream.getTracks().forEach((track) => track.stop()); return null; }
      // Each tester requests one source. Temporary loss of data need not end its stream.
      this.stream = stream;
      this.track = stream.getTracks()[0] ?? null;
      if (!this.track || this.track.readyState === 'ended') {
        this.onEnded();
        return null;
      }
      this.track.addEventListener('mute', this.onMuteChange);
      this.track.addEventListener('unmute', this.onMuteChange);
      this.track.addEventListener('ended', this.onEnded);
      this.state = 'live';
      this.changed(); return stream;
    } catch (error) {
      if (generation === this.generation) { this.state = normalizeCapabilityError(error); this.changed(); }
      return null;
    }
  }
  stop(): void {
    this.track?.removeEventListener('mute', this.onMuteChange);
    this.track?.removeEventListener('unmute', this.onMuteChange);
    this.track?.removeEventListener('ended', this.onEnded);
    this.track = null;
    this.generation++; this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null; this.state = 'idle'; this.changed();
  }
}
