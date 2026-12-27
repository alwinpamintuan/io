import { installMonitorTest } from '../overlay/monitorTest';
import { installCameraTest } from '../overlay/cameraTest';
import { installMouseTest } from '../overlay/mouseTest';
import { installMicrophoneTest } from '../overlay/microphoneTest';
import { DEVICES } from '../app/devices';
import { installKeyboardTest } from '../overlay/keyboardTest';
import type { DeviceId, SceneState } from '../app/state';
import type { SceneController } from '../scene/SceneController';
import type { OverlayManager } from '../overlay/OverlayManager';
import { KeyboardAdapter } from './KeyboardAdapter';
import { PointerAdapter } from './PointerAdapter';
import { MonitorAdapter } from './MonitorAdapter';
import type { MonitorMode } from './MonitorAdapter';
import { CameraAdapter, type CameraSnapshot } from './CameraAdapter';
import { GamepadAdapter } from './GamepadAdapter';
import { AudioAdapter } from './AudioAdapter';
import { installSpeakerTest } from '../overlay/speakerTest';
import type { Playback } from './AudioAdapter';
import { MicrophoneAdapter } from './MicrophoneAdapter';
import type { MediaInputs } from './MediaInputs';
import { syncChoices } from '../overlay/controls';
import { installControllerTest } from '../overlay/controllerTest';
import { mediaLimitation } from '../overlay/deviceReport';

export type DeviceScene = Pick<
  SceneController,
  | 'keyboard'
  | 'pointer'
  | 'monitor'
  | 'camera'
  | 'gamepad'
  | 'audio'
  | 'microphone'
  | 'controllerStyle'
  | 'invalidate'
  | 'resetMonitor'
>;

/** All testers share the application's frame clock and one focus-scoped lifecycle. */
export class DeviceInputManager {
  private readonly overviewLabel: string | null;
  readonly keyboard: KeyboardAdapter;
  readonly mouse: PointerAdapter;
  readonly monitor = new MonitorAdapter();
  readonly camera = new CameraAdapter();
  readonly controller = new GamepadAdapter();
  readonly audio = new AudioAdapter();
  readonly microphone = new MicrophoneAdapter();
  private mediaSelect: HTMLSelectElement | null = null;
  private mediaSources: MediaInputs['inputs'] | null = null;
  private metricsPending = false;
  private audioPlaying = false;
  private active: DeviceId | null = null;
  private monitorEntryMode: MonitorMode = 'white';
  private presented: DeviceId | null = null;
  private lastMetrics = 0;
  private keyboardTest: ReturnType<typeof installKeyboardTest> | null = null;
  private mouseTest: ReturnType<typeof installMouseTest> | null = null;
  private speakerTest: ReturnType<typeof installSpeakerTest> | null = null;
  onActivity?: () => void;

  // Both renderers can sleep between input events. Keep the clock alive for
  // continuous measurements, transient feedback and the next throttled reading.
  get needsFrame(): boolean {
    switch (this.active) {
      case 'keyboard': return !!this.keyboardTest?.timingHold;
      case 'mouse': return this.metricsPending || this.mouse.hasTrail || !!this.mouseTest?.sampling;
      case 'controller': return !this.controller.error || this.metricsPending;
      case 'monitor': return this.monitor.needsFrame;
      case 'microphone': return this.metricsPending || this.microphone.sampling;
      case 'camera': return this.metricsPending || this.camera.comparison.phase === 'running';
      case 'audio': return this.audioPlaying && this.audio.check.current.phase === 'idle';
      default: return false;
    }
  }
  private requestMetrics(): void {
    this.metricsPending = true;
    this.onActivity?.();
  }
  private readonly keyboardFocus = () => this.keyboardTest?.tick(performance.now());
  private readonly keyboardNavigation = (event: KeyboardEvent) => {
    if (this.active === 'keyboard') this.keyboardTest?.handleNavigation(event);
  };
  get canPlaySpeaker(): boolean {
    return this.active === 'audio' && !!this.speakerTest?.interactive;
  }
  playChannel(channel: Playback): void {
    if (this.canPlaySpeaker) this.speakerTest?.playChannel(channel);
  }
  private pointerPending = false;
  private lastButtons = 0;
  private state: SceneState | null = null;
  private suspended = false;
  private stopSubscriptions: (() => void)[];
  private updateTest: ((now: number, changed: boolean) => void) | null = null;
  private updateMonitor: ReturnType<typeof installMonitorTest> | null = null;
  private updateCamera: ((value: CameraSnapshot) => void) | null = null;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: DeviceScene,
    private readonly overlay: OverlayManager,
  ) {
    this.overviewLabel = canvas.ariaLabel;
    this.keyboard = new KeyboardAdapter(window, canvas);
    this.mouse = new PointerAdapter(canvas);
    this.stopSubscriptions = [
      this.keyboard.subscribe((value) => {
        if (this.keyboardTest) this.keyboardTest.update(value);
        else scene.keyboard(value);
        if (this.keyboardTest?.timingHold) this.onActivity?.();
      }),
      this.mouse.subscribe((value) => {
        this.requestMetrics();
        // Preserve input sampling, but project the entire movement trail at most once per frame.
        this.pointerPending = value.trail.length > 0 && this.lastButtons === value.buttons;
        if (value.buttons !== this.lastButtons) overlay.mouseButtons(value.buttons, this.mouse.diagnostics().counts);
        this.lastButtons = value.buttons;
        if (!this.pointerPending) scene.pointer(value);
      }),
      this.monitor.subscribe((value) => {
        if (!this.monitor.expanded) scene.monitor(value.canvas);
        if (this.active === 'monitor') this.updateMonitor?.(value);
        if (this.monitor.needsFrame) this.onActivity?.();
      }),
      this.camera.subscribe((value) => {
        this.requestMetrics();
        scene.camera(value);
        overlay.camera(value);
        if (this.active === 'camera') this.updateCamera?.(value);
      }),
      this.controller.subscribe((value) => {
        this.requestMetrics();
        scene.gamepad(value);
        overlay.gamepad(value);
      }),
      this.audio.subscribe((value) => {
        this.audioPlaying = value.output;
        if (value.output) this.onActivity?.();
        if (this.active === 'audio') this.speakerTest?.update(value);
        if (!value.output) scene.audio(value, performance.now());
      }),
      this.microphone.subscribe((value) => {
        this.requestMetrics();
        scene.microphone(value);
      }),
    ];
    document.addEventListener('visibilitychange', this.visibility);
    canvas.addEventListener('focus', this.keyboardFocus);
    canvas.addEventListener('blur', this.keyboardFocus);
    canvas.addEventListener('keydown', this.keyboardNavigation);
    window.addEventListener('blur', this.blur);
  }
  get activeDevice(): DeviceId | null {
    return this.active;
  }
  setMonitorEntryMode(mode: MonitorMode): void {
    if (this.monitorEntryMode === mode) return;
    this.monitorEntryMode = mode;
    if (this.active === 'monitor') this.monitor.setMode(mode);
  }
  setState(state: SceneState): void {
    this.state = state;
    if (this.suspended || document.hidden) return;
    const next = state.mode === 'focus' && state.phase === 'active' ? state.device : null;
    const presentation = state.mode === 'focus' && state.phase !== 'exiting' ? state.device : null;
    if (next !== this.active) {
      if (this.active) this.stopActive();
      this.active = next;
      this.canvas.ariaLabel = next ? DEVICES[next].name + ' test surface' : this.overviewLabel;
      this.canvas.ariaDescription = next === 'keyboard'
        ? 'Press keys to test them. Tab moves to controls unless captured. Escape releases Tab.'
        : next ? DEVICES[next].prompt + '. Press Tab to reach the controls.' : null;
      if (next) {
        this.canvas.tabIndex = -1;
        // Opening Info during a transition takes precedence over automatic focus.
        if (!document.querySelector('.site-info[open]')) this.focusSurface();
        if (next === 'monitor') {
          this.monitor.enter(this.canvas, this.monitorEntryMode, this.overlay.root);
        } else this[next].enter();
      }
    }
    this.overlay.state(state);
    this.metricsPending = true;
    if (presentation !== this.presented) {
      this.presented = presentation;
      if (presentation) this.prepareControls(presentation);
    }
  }
  private prepareControls(next: DeviceId): void {
    const limitation = mediaLimitation(next, this);
    if (limitation) {
      this.overlay.metrics.textContent = limitation.observation;
      this.overlay.setMessage(limitation.advice, true);
      return;
    }
    this.overlay.metrics.textContent = DEVICES[next].prompt;
    if (next === 'keyboard') {
      this.keyboardTest = installKeyboardTest(this.overlay, this.keyboard, this.scene, this.canvas);
    } else if (next === 'mouse') {
      this.overlay.mouseButtons(0, this.mouse.diagnostics().counts);
      this.mouseTest = installMouseTest(this.overlay, this.mouse, () => this.focusSurface());
    } else if (next === 'monitor') {
      this.updateMonitor = installMonitorTest(this.overlay, this.monitor);
    } else if (next === 'camera') {
      this.mediaSelect = this.mediaInput('Camera input', this.camera);
      this.updateCamera = installCameraTest(this.overlay, this.camera);
    } else if (next === 'controller') {
      this.updateTest = installControllerTest(
        this.overlay, this.controller, style => this.scene.controllerStyle(style),
      );
    } else if (next === 'audio') {
      this.speakerTest = installSpeakerTest(this.overlay, this.audio, 'speakerChannel' in this.scene);
    } else if (next === 'microphone') {
      this.mediaSelect = this.mediaInput('Microphone input', this.microphone);
      this.updateTest = installMicrophoneTest(this.overlay, this.microphone);
    }
    syncChoices(this.overlay.controls);
  }
  private mediaInput(label: string, adapter: CameraAdapter | MicrophoneAdapter): HTMLSelectElement {
    this.mediaSources = null;
    const select = this.overlay.select(label, []);
    select.hidden = true;
    select.addEventListener('change', () => {
      this.requestMetrics();
      void adapter.select(select.value);
      syncChoices(this.overlay.controls);
    });
    return select;
  }
  private updateMediaInputs(inputs: MediaInputs): void {
    const select = this.mediaSelect;
    if (!select) return;
    const hidden = inputs.exposure !== 'exposed' || inputs.inputs.length < 2;
    if (this.mediaSources !== inputs.inputs) {
      this.mediaSources = inputs.inputs;
      select.replaceChildren(new Option('System default', ''), ...inputs.inputs.map((device, i) =>
        new Option(device.label || `Input ${i + 1}`, device.deviceId)));
    } else if (select.value === inputs.selected && select.hidden === hidden) return;
    select.value = inputs.selected;
    select.hidden = hidden;
    syncChoices(this.overlay.controls);
  }
  private focusSurface(): void {
    this.canvas.focus({ preventScroll: true });
  }
  private stopActive(): void {
    this.keyboardTest = null;
    this.mouseTest = null;
    // Detach the active tester before its cleanup publishes a reset snapshot.
    const previous = this.active;
    this.active = null;
    this.updateTest = null;
    this.updateMonitor = null;
    this.updateCamera = null;
    if (previous) this[previous].exit();
    if (previous === 'monitor') this.scene.resetMonitor();
    // Input-derived graphics are transient and disappear before camera departure.
    this.scene.audio(this.audio.snapshot(), 0);
    this.scene.microphone({ state: 'idle', amplitude: 0, waveform: new Float32Array(), settings: null });
    this.mediaSelect = null;
    this.mediaSources = null;
    this.speakerTest = null;
  }
  suspend(): void {
    this.suspended = true;
    this.pauseActive();
  }
  private pauseActive(): void {
    this.stopActive();
    this.presented = null;
    if (this.state) this.overlay.state({ mode: 'overview', revision: this.state.revision });
  }
  resume(): void {
    this.suspended = false;
    if (this.state) this.setState(this.state);
  }
  preview(id: DeviceId): void {
    this.overlay.state({ mode: 'focus', device: id, phase: 'entering', revision: this.state?.revision ?? 0 });
    if (this.presented !== id) {
      this.presented = id;
      this.prepareControls(id);
    }
  }
  private visibility = (): void => {
    if (this.suspended) return;
    if (document.hidden) this.pauseActive();
    else if (this.state) this.setState(this.state);
  };
  private blur = (): void => {
    this.keyboardTest?.releaseTab();
    this.camera.interruptCheck();
    this.controller.run.interrupt();
    this.monitor.resetTiming();
    this.mouse.timing.reset();
    this.audio.stopOutput();
  };
  poll(now: number): void {
    if (!this.active) return;
    if (this.active === 'mouse') {
      if (this.mouse.prune(now) || this.pointerPending) {
        this.pointerPending = false;
        this.scene.pointer(this.mouse.snapshot());
      }
    } else if (this.active === 'monitor') {
      this.monitor.poll(now);
    } else if (this.active === 'controller') {
      const before = this.controller.run;
      this.controller.poll(now);
      if (before !== this.controller.run) this.lastMetrics = -Infinity;
    } else if (this.active === 'audio') {
      if (!this.audioPlaying || this.audio.check.current.phase !== 'idle') return;
      const value = this.audio.snapshot();
      if (value.output) {
        this.scene.audio(value, now);
        if ((value.channel === 'pan' || value.channel === 'scene') && now - this.lastMetrics >= 150) {
          this.lastMetrics = now;
          this.speakerTest?.updateCue(value);
        }
      }
      return;
    } else if (this.active === 'microphone' || this.active === 'camera') this[this.active].poll(now);
    if (now - this.lastMetrics < 150) return;
    this.lastMetrics = now;
    const changed = this.metricsPending;
    this.metricsPending = false;
    if (this.active === 'keyboard') {
      this.keyboardTest?.tick(now);
    } else if (this.active === 'mouse') {
      this.mouseTest?.update(now, changed);
    } else if (this.active === 'monitor') {
      // Timing aggregates can change even when the pattern needs no repaint.
      this.updateMonitor?.();
    } else if (this.active === 'camera' || this.active === 'microphone') {
      if (!changed) return;
      this.updateMediaInputs(this[this.active].inputs);
      if (this.active === 'microphone') this.updateTest?.(now, changed);
    } else {
      this.updateTest?.(now, changed);
    }
  }
  dispose(): void {
    this.stopActive();
    this.camera.exit();
    this.audio.exit();
    this.microphone.exit();
    this.stopSubscriptions.forEach((stop) => stop());
    document.removeEventListener('visibilitychange', this.visibility);
    this.canvas.removeEventListener('focus', this.keyboardFocus);
    this.canvas.removeEventListener('blur', this.keyboardFocus);
    this.canvas.removeEventListener('keydown', this.keyboardNavigation);
    window.removeEventListener('blur', this.blur);
  }
}
