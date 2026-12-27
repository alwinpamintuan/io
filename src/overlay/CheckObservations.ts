import type { PressReading } from '../input/KeyboardAdapter';
import type { ChannelReading } from '../input/ChannelCheck';
import { repaintLabel } from './monitorReadings';
import type { ControllerRun } from '../input/ControllerRun';
import { DEVICE_IDS, type DeviceId } from '../app/devices';
import type { GuidedEvidence } from './guidedSession';
import type { DeviceInputManager } from '../input/DeviceInputManager';
import type { Playback } from '../input/AudioAdapter';
import { ERROR_TEXT } from '../input/MediaCapture';
import type { MonitorMode } from '../input/MonitorAdapter';
import type { PixelReading } from '../input/PixelInspection';
import type { MouseDiagnostics } from '../input/PointerAdapter';
import {
  cameraReport, controllerReport, initialReport, keyboardReport, mediaLimitation, microphoneReport, monitorReport, mouseReport,
  speakerReport, type DeviceReport,
} from './deviceReport';

/** One subscription to the active device. Only a guided run keeps observations across visits. */
export class CheckObservations implements GuidedEvidence {
  private readonly keys = new Set<string>();
  private peak = 0;
  private presses: PressReading | null = null;
  private readonly patterns = new Set<MonitorMode>();
  private pixels: PixelReading | null = null;
  private timing: string | null = null;
  private controller: ControllerRun | null = null;
  private standard = false;
  private channels: ChannelReading | null = null;
  private readonly playback = new Set<Playback>();
  private mouse: MouseDiagnostics | null = null;
  private scrolled = false;
  private readonly reports = new Map<DeviceId, DeviceReport>();
  private readonly visited = new Set<DeviceId>();
  private unsubscribe: (() => void) | undefined;
  private active: DeviceId | null = null;
  private guided = false;

  constructor(private readonly inputs: DeviceInputManager) {}

  begin(): void {
    this.end();
    this.guided = true;
  }

  watch(id: DeviceId | null): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (!this.guided && this.active) this.retest(this.active);
    this.active = id;
    if (!id) return;
    if (this.guided) this.visited.add(id);
    const limitation = mediaLimitation(id, this.inputs);
    if (limitation) this.reports.set(id, limitation);
    else this.unsubscribe = this.observe(id);
  }

  private observe(id: DeviceId): () => void {
    const inputs = this.inputs;
    switch (id) {
      case 'keyboard': return inputs.keyboard.subscribe(({ held, tested }) => {
        const { peak, pressCheck } = inputs.keyboard;
        if (!tested.size) this.keys.clear();
        for (const code of held.keys()) this.keys.add(code);
        this.peak = peak ? Math.max(this.peak, Math.min(held.size, peak)) : 0;
        if (pressCheck.phase === 'idle') this.presses = null;
        else if (!this.guided || this.presses || pressCheck.phase === 'selecting' || pressCheck.phase === 'counting') {
          this.presses = pressCheck;
        }
      });
      case 'mouse': {
        let used = false;
        return inputs.mouse.subscribe(({ wheel }) => {
          if (inputs.activeDevice !== id) {
            used = false;
            return;
          }
          const current = inputs.mouse.diagnostics();
          const scrolling = wheel.x !== 0 || wheel.y !== 0;
          // An empty display on return must not replace a prior guided observation.
          if (!used && !scrolling && current.lastButton === null &&
            current.clicks.state === 'idle' && current.drag.state === 'idle') return;
          used = true;
          this.mouse = current;
          this.scrolled = scrolling;
        });
      }
      case 'monitor': return inputs.monitor.subscribe(({ mode, pixels, repaint }) => {
        if (inputs.activeDevice !== id) return; // Cleanup restores white offscreen.
        this.patterns.add(mode);
        if (pixels.phase !== 'idle') this.pixels = pixels;
        if (repaint) this.timing = repaintLabel(repaint);
      });
      case 'controller': return inputs.controller.subscribe(pad => {
        this.controller = pad ? inputs.controller.run : null;
        this.standard = !!pad?.standard;
        if (inputs.controller.error) {
          this.reports.set(id, { observation: 'Controller input unavailable.', advice: ERROR_TEXT[inputs.controller.error] });
        } else if (inputs.controller.connection === 'disconnected') {
          this.reports.set(id, { observation: 'Controller disconnected.', advice: initialReport.controller.advice });
        } else this.reports.delete(id);
      });
      case 'audio': return inputs.audio.subscribe(({ channel, output, error }) => {
        const check = inputs.audio.check.current;
        if (check.phase !== 'idle') {
          this.channels = check;
          this.reports.delete(id);
        } else if (error) {
          this.reports.set(id, {
            observation: 'Playback unavailable.',
            advice: 'Check that the tab can play audio and select the intended system output. Retry with a reference tone.',
          });
        } else if (output) {
          this.reports.delete(id);
          this.playback.add(channel);
        }
      });
      case 'camera': return inputs.camera.subscribe(snapshot => {
        const { comparison, timingSupported } = inputs.camera;
        if (snapshot.state === 'requesting') this.reports.delete(id);
        const report = cameraReport(snapshot, comparison, timingSupported);
        if (report) this.reports.set(id, report);
      });
      case 'microphone': {
        let signalDetected = false;
        let previous: string | undefined;
        return inputs.microphone.subscribe(({ state, amplitude }) => {
          const result = inputs.microphone.comparison;
          if (state === 'live') signalDetected ||= amplitude > 0;
          // The level meter updates every frame. Retain only changes in the finding.
          const status = state === 'live' && result.phase === 'idle' ? (signalDetected ? 'signal' : 'silent')
            : state === 'live' ? result.phase : state;
          if (status === previous) return;
          previous = status;
          if (state === 'requesting') {
            signalDetected = false;
            this.reports.delete(id);
            return;
          }
          const report = microphoneReport(state, result, signalDetected);
          if (report) this.reports.set(id, report);
        });
      }
    }
  }

  read(id: DeviceId): DeviceReport {
    if (this.guided && !this.visited.has(id)) {
      return { observation: 'Test not opened.', advice: initialReport[id].advice };
    }
    const saved = this.reports.get(id);
    if (saved) return saved;
    switch (id) {
      case 'keyboard': {
        const keyboard = this.inputs.keyboard;
        return this.guided ? keyboardReport(keyboard.profile, this.keys, this.peak, this.presses)
          : keyboardReport(keyboard.profile, keyboard.snapshot().tested, keyboard.peak, this.presses);
      }
      case 'mouse': return mouseReport(this.mouse, this.scrolled);
      case 'monitor': return monitorReport(this.patterns.size, this.pixels, this.timing);
      case 'controller': return this.controller ? controllerReport(this.controller, this.standard) : initialReport.controller;
      case 'audio': return speakerReport(this.channels, this.playback);
      default: return initialReport[id];
    }
  }

  retest(id: DeviceId): void {
    this.visited.delete(id);
    this.reports.delete(id);
    if (id === 'mouse') { this.mouse = null; this.scrolled = false; }
    if (id === 'keyboard') {
      this.keys.clear();
      this.peak = 0;
      this.presses = null;
    }
    if (id === 'monitor') {
      this.patterns.clear();
      this.pixels = null;
      this.timing = null;
    }
    if (id === 'controller') this.controller = null;
    if (id === 'audio') { this.playback.clear(); this.channels = null; }
  }

  end(): void {
    this.watch(null);
    this.guided = false;
    for (const id of DEVICE_IDS) this.retest(id);
  }
}
