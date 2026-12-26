import { DEVICES } from '../app/devices';
import { KEY_LAYOUT } from './keyboardLayout';
import type { DeviceId, SceneState } from '../app/state';
import type { SceneController } from '../scene/SceneController';
import type { OverlayManager } from '../overlay/OverlayManager';
import { KeyboardAdapter } from './KeyboardAdapter';
import { PointerAdapter } from './PointerAdapter';
import { MonitorAdapter } from './MonitorAdapter';
import type { MonitorMode } from './MonitorAdapter';
import { CameraAdapter } from './CameraAdapter';
import { GamepadAdapter } from './GamepadAdapter';
import { AudioAdapter } from './AudioAdapter';
import { SCENES, TONES, type TestSound } from './speakerSounds';
import type { Playback } from './AudioAdapter';
import { MicrophoneAdapter } from './MicrophoneAdapter';
import type { MediaInputs } from './MediaInputs';
import { designChoice, syncChoices } from '../overlay/controls';
import { icon } from '../overlay/icons';
import { LEGEND_STYLES } from '../scene/devices/controllerLegends';
import type { LegendStyle } from '../scene/devices/controllerLegends';
import { ERROR_TEXT } from './MediaCapture';
import type { CaptureState } from './MediaCapture';

function captureText(state: CaptureState, idle: string): string {
  return state === 'idle'
    ? idle
    : state === 'requesting'
      ? 'Waiting for permission…'
      : state === 'live'
        ? ''
        : ERROR_TEXT[state];
}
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
  readonly keyboard: KeyboardAdapter;
  readonly mouse: PointerAdapter;
  readonly monitor = new MonitorAdapter();
  readonly camera = new CameraAdapter();
  readonly controller = new GamepadAdapter();
  readonly audio = new AudioAdapter();
  readonly microphone = new MicrophoneAdapter();
  private mediaSelect: HTMLSelectElement | null = null;
  private active: DeviceId | null = null;
  private monitorEntryMode: MonitorMode = 'white';
  private presented: DeviceId | null = null;
  private lastMetrics = 0;
  private guideKeys = false;
  private sound: TestSound = SCENES[0];
  private audioStop: HTMLButtonElement | null = null;
  playChannel(channel: Playback): void {
    if (this.active === 'audio') void this.audio.play(channel, this.sound);
  }
  private pointerPending = false;
  private lastButtons = 0;
  private lastAnnouncement = 0;
  private state: SceneState | null = null;
  private stopSubscriptions: (() => void)[];
  private legendStyle: LegendStyle = 'Neutral';
  private legendSelect: HTMLSelectElement | null = null;
  private controllerSelect: HTMLSelectElement | null = null;
  private hapticButton: HTMLButtonElement | null = null;
  private cameraStart: HTMLButtonElement | null = null;
  private microphoneStart: HTMLButtonElement | null = null;
  private cameraStop: HTMLButtonElement | null = null;
  private microphoneStop: HTMLButtonElement | null = null;
  private fullscreenError: string | null = null;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: DeviceScene,
    private readonly overlay: OverlayManager,
  ) {
    this.keyboard = new KeyboardAdapter(window, canvas);
    this.mouse = new PointerAdapter(canvas);
    this.stopSubscriptions = [
      this.keyboard.subscribe((value) => scene.keyboard(value, this.guideKeys)),
      this.mouse.subscribe((value) => {
        // Preserve input sampling, but project the entire movement trail at most once per frame.
        this.pointerPending = value.trail.length > 0 && this.lastButtons === value.buttons;
        if (value.buttons !== this.lastButtons) overlay.mouseButtons(value.buttons);
        this.lastButtons = value.buttons;
        if (!this.pointerPending) scene.pointer(value);
      }),
      this.monitor.subscribe((value) => scene.monitor(value.canvas)),
      this.camera.subscribe((value) => {
        scene.camera(value);
        overlay.camera(value);
      }),
      this.controller.subscribe((value) => {
        scene.gamepad(value);
        overlay.gamepad(value);
        const unknownMapping = value?.standard === false;
        if (this.legendSelect && this.legendSelect.hidden !== unknownMapping) {
          this.legendSelect.hidden = unknownMapping;
          syncChoices(overlay.controls);
        }
      }),
      this.audio.subscribe((value) => {
        if (this.audioStop) {
          this.audioStop.disabled = !value.loading && !value.output;
          overlay.controls.querySelectorAll<HTMLButtonElement>('[data-channel]').forEach((button) => {
            button.classList.toggle('playing', value.output && button.dataset.channel === value.channel);
          });
        }
        if (!value.output) scene.audio(value, performance.now());
      }),
      this.microphone.subscribe((value) => scene.microphone(value)),
    ];
    document.addEventListener('visibilitychange', this.visibility);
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
    const next = !document.hidden && state.mode === 'focus' && state.phase === 'active' ? state.device : null;
    const presentation = !document.hidden && state.mode === 'focus' && state.phase !== 'exiting' ? state.device : null;
    if (next !== this.active) {
      if (this.active) this.stopActive();
      this.active = next;
      if (next) {
        this.canvas.tabIndex = -1;
        this.focusSurface();
        if (next === 'monitor') {
          this.monitor.enter(this.canvas);
          this.monitor.setMode(this.monitorEntryMode);
        } else this[next].enter();
      }
    }
    this.overlay.state(state);
    if (presentation !== this.presented) {
      this.presented = presentation;
      if (presentation) this.prepareControls(presentation);
    }
  }
  private prepareControls(next: DeviceId): void {
    this.overlay.metrics.textContent = DEVICES[next].prompt;
    if (next === 'keyboard') {
      const guide = this.overlay.button(
        'Next key',
        () => {
          this.guideKeys = !this.guideKeys;
          guide.setAttribute('aria-pressed', String(this.guideKeys));
          this.scene.keyboard(this.keyboard.snapshot(), this.guideKeys);
          this.focusSurface();
        },
        'Highlight the next untested key',
      );
      guide.setAttribute('aria-pressed', 'false');
      this.overlay.button(
        'Reset',
        () => {
          this.keyboard.reset();
          this.focusSurface();
        },
        'Reset keyboard test',
      );
    } else if (next === 'mouse') {
      this.overlay.mouseButtons(0, true);
      this.overlay.button(
        'Reset',
        () => {
          this.overlay.mouseButtons(0, true);
          this.mouse.reset();
          this.focusSurface();
        },
        'Reset mouse test',
      );
    } else if (next === 'monitor') {
      this.monitor.addControls(this.overlay.controls);
      this.overlay.button('Fullscreen', () => {
        this.fullscreenError = null;
        void this.monitor.fullscreen().then((ok) => {
          if (this.active === 'monitor')
            this.fullscreenError = ok ? null : 'Fullscreen is unavailable in this browser.';
        });
      });
    } else if (next === 'camera') {
      this.mediaSelect = this.mediaInput((id) => {
        void this.camera.select(id);
      });
      const mirror = this.overlay.button('Mirror', () => {
        const enabled = mirror.getAttribute('aria-pressed') !== 'true';
        mirror.setAttribute('aria-pressed', String(enabled));
        this.overlay.setMirror(enabled);
      });
      mirror.setAttribute('aria-pressed', 'false');
      this.overlay.camera(this.camera.snapshot());
      this.cameraStart = this.overlay.button('Start camera', () => {
        void this.camera.start();
      });
      this.cameraStop = this.overlay.button('Stop', () => this.camera.stop(), 'Stop camera');
      this.cameraStop.disabled = true;
    } else if (next === 'controller') {
      const legends = this.select('Controller legend style', LEGEND_STYLES);
      this.legendSelect = legends;
      legends.value = this.legendStyle;
      legends.addEventListener('change', () => {
        this.legendStyle = legends.value as LegendStyle;
        this.scene.controllerStyle(this.legendStyle);
        this.overlay.controllerDiagram.setStyle(this.legendStyle);
      });
      this.controllerSelect = this.select('Connected controller', []);
      this.controllerSelect.hidden = true;
      this.controllerSelect.addEventListener('change', () =>
        this.controller.select(Number(this.controllerSelect!.value)),
      );
      this.hapticButton = this.overlay.button(
        'Haptics',
        () => {
          void this.controller.vibrate().then((ok) => {
            if (this.active === 'controller')
              this.overlay.announce(ok ? 'Haptic pulse sent.' : 'Haptics are unavailable for this controller.');
          });
        },
        'Send a brief haptic pulse',
      );
      this.hapticButton.hidden = true;
    } else if (next === 'audio') {
      const sounds = [...SCENES, ...TONES];
      const sound = this.select('Test sound', [
        { label: 'Headphone scenes', options: SCENES.map(item => item.name) },
        { label: 'Reference tones', options: TONES.map(item => item.name) },
      ]);
      sound.value = this.sound.name;
      const play = this.overlay.button('Play 3D', () => this.playChannel('scene'), 'Play 3D scene with headphones');
      play.dataset.channel = 'scene';
      play.hidden = 'frequency' in this.sound;
      sound.addEventListener('change', () => {
        this.audio.stopOutput();
        this.sound = sounds[sound.selectedIndex]!;
        play.hidden = 'frequency' in this.sound;
      });
      for (const channel of ['left', 'right', 'both', 'pan'] as const) {
        const name = channel === 'pan' ? 'Pan from left to right and back'
          : channel === 'both' ? 'Play both channels' : `Play ${channel} channel`;
        this.overlay.button(channel, () => this.playChannel(channel), name).dataset.channel = channel;
      }
      this.audioStop = this.overlay.button('Stop', () => this.audio.stopOutput(), 'Stop playback');
      this.audioStop.disabled = true;
      const volume = document.createElement('label');
      volume.className = 'speaker-volume';
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.ariaLabel = 'Test volume';
      slider.value = String(this.audio.volume);
      const percent = document.createElement('span');
      const updateVolume = () => {
        this.audio.setVolume(slider.valueAsNumber);
        percent.textContent = this.audio.volume + '%';
        slider.ariaValueText = percent.textContent;
      };
      updateVolume();
      slider.addEventListener('input', updateVolume);
      volume.append(icon('volume-2'), slider, percent);
      this.overlay.controls.append(volume);
      const loop = this.overlay.button('Loop', () => {
        this.audio.looping = !this.audio.looping;
        loop.ariaPressed = String(this.audio.looping);
      }, 'Loop playback');
      loop.classList.add('speaker-loop');
      loop.ariaPressed = String(this.audio.looping);
    } else if (next === 'microphone') {
      this.mediaSelect = this.mediaInput((id) => {
        void this.microphone.select(id);
      });
      this.microphoneStart = this.overlay.button('Start microphone', () => {
        void this.microphone.start();
      });
      this.microphoneStop = this.overlay.button('Stop', () => this.microphone.stop(), 'Stop microphone');
      this.microphoneStop.disabled = true;
    }
    syncChoices(this.overlay.controls);
  }
  private mediaInput(change: (id: string) => void): HTMLSelectElement {
    const select = this.select('Exposed media input', []);
    select.hidden = true;
    select.addEventListener('change', () => change(select.value));
    return select;
  }
  private updateMediaInputs(inputs: MediaInputs): void {
    const select = this.mediaSelect;
    if (!select) return;
    const signature = inputs.inputs.map((d) => `${d.deviceId}:${d.label}`).join('|');
    if (select.dataset.sources !== signature) {
      select.dataset.sources = signature;
      select.replaceChildren();
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'Default input';
      select.append(option);
      inputs.inputs.forEach((device, i) => {
        const o = document.createElement('option');
        o.value = device.deviceId;
        o.textContent = device.label || `Exposed input ${i + 1}`;
        select.append(o);
      });
    }
    select.value = inputs.selected;
    select.hidden = inputs.exposure !== 'exposed' || inputs.inputs.length < 2;
  }
  private select(label: string, values: readonly (string | { label: string; options: string[] })[]): HTMLSelectElement {
    const select = document.createElement('select');
    select.ariaLabel = label;
    values.forEach((value) => {
      if (typeof value === 'string') select.append(new Option(value, value));
      else {
        const group = document.createElement('optgroup');
        group.label = value.label;
        for (const item of value.options) group.append(new Option(item, item));
        select.append(group);
      }
    });
    this.overlay.controls.append(select);
    designChoice(select);
    return select;
  }
  private focusSurface(): void {
    this.canvas.focus({ preventScroll: true });
  }
  private stopActive(): void {
    this.guideKeys = false;
    if (this.active) this[this.active].exit();
    if (this.active === 'monitor') this.scene.resetMonitor();
    // Input-derived graphics are transient and disappear before camera departure.
    this.scene.audio(this.audio.snapshot(), 0);
    this.scene.microphone({ state: 'idle', amplitude: 0, waveform: new Float32Array(), settings: null });
    this.mediaSelect = null;
    this.legendSelect = null;
    this.controllerSelect = null;
    this.hapticButton = null;
    this.cameraStart = null;
    this.microphoneStart = null;
    this.audioStop = null;
    this.fullscreenError = null;
    this.active = null;
  }
  suspend(): void {
    this.stopActive();
    this.presented = null;
    if (this.state) this.overlay.state({ mode: 'overview', revision: this.state.revision });
  }
  resume(): void {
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
    if (document.hidden) this.suspend();
    else this.resume();
  };
  private blur = (): void => {
    this.monitor.timing.reset();
    this.mouse.timing.reset();
    this.audio.stopOutput();
  };
  poll(now: number, deltaSeconds: number): void {
    if (!this.active) return;
    if (this.active === 'mouse') {
      if (this.mouse.prune(now) || this.pointerPending) {
        this.pointerPending = false;
        this.scene.pointer(this.mouse.snapshot());
      }
    } else if (this.active === 'monitor') {
      if (deltaSeconds > 0.05) this.monitor.timing.reset();
      else this.monitor.poll(now);
    } else if (this.active === 'controller') this.controller.poll();
    else if (this.active === 'audio') {
      const value = this.audio.snapshot();
      if (value.output) this.scene.audio(value, now);
    } else if (this.active === 'microphone') this.microphone.poll();
    if (now - this.lastMetrics < 150) return;
    this.lastMetrics = now;
    this.metrics(now);
    if (now - this.lastAnnouncement >= 800) {
      this.lastAnnouncement = now;
      if (this.active === 'keyboard') {
        const value = this.keyboard.snapshot();
        this.overlay.announce(`${value.tested.size} keys detected. ${value.held.size} keys held.`);
      } else if (this.active === 'mouse') this.overlay.announce(mouseButtons(this.mouse.snapshot().buttons));
      else if (this.active === 'controller') {
        const value = this.controller.snapshot();
        this.overlay.announce(
          value
            ? `Browser-exposed controller connected. ${value.pressed.filter(Boolean).length} buttons pressed.`
            : this.controller.connection === 'disconnected'
              ? 'Previously exposed controller disconnected.'
              : 'Not yet detected.',
        );
      } else if (this.active === 'camera') this.overlay.announce(`Camera ${this.camera.snapshot().state}.`);
      else if (this.active === 'audio') {
        const value = this.audio.snapshot();
        this.overlay.announce(value.cue || (value.output
          ? `${this.sound.name}. ${value.channel === 'pan' ? 'Panning left to right and back' : value.channel + ' playback'}.`
          : value.loading ? 'Loading sound.' : 'Output stopped.'));
      } else if (this.active === 'microphone') this.overlay.announce(`Microphone ${this.microphone.snapshot().state}.`);
    }
  }
  private metrics(now: number): void {
    const output = this.overlay.metrics;
    if (this.active === 'keyboard') {
      const value = this.keyboard.snapshot();
      const held = [...value.held.keys()];
      const duration = held.length ? Math.round(now - value.held.get(held.at(-1)!)!) : value.holdMs;
      const count = KEY_LAYOUT.filter((key) => value.tested.has(key.code)).length;
      this.overlay.coverage.value = count;
      output.textContent = `${value.tested.size} detected · ${held.length} held \u00b7 ${count}/${KEY_LAYOUT.length} ANSI\n${held.join(' + ') || value.last || DEVICES.keyboard.prompt}${duration !== null ? ` · ${duration} ms` : ''}${value.repeatMs !== null ? `\n${Math.round(value.repeatMs)} ms repeat` : ''}`;
      if (this.guideKeys) {
        const next = KEY_LAYOUT.find((key) => !value.tested.has(key.code));
        output.textContent += next ? '\nNext   ' + next.code : '\nAll illustrated keys detected';
      }
      this.overlay.setMessage('System shortcuts may be reserved by your browser or operating system.');
    } else if (this.active === 'mouse') {
      const value = this.mouse.snapshot();
      const timing = this.mouse.timing.estimate(now);
      const units = ['px', 'lines', 'pages'][value.wheel.mode] ?? 'units';
      const extras = value.extra?.map((b) => ` B${b.index} ${b.down ? 'down' : 'up'}`).join('') ?? '';
      const clicks = value.clickMs !== null ? `   ${value.clickMs} ms between clicks` : '';
      output.textContent = `Wheel X ${value.wheel.x}  Y ${value.wheel.y} ${units}${extras}${clicks}\n${timing ? 'Browser events  ' + timing.hz + ' Hz' : 'Move to sample browser events'}`;
      output.ariaLabel = `${mouseButtons(value.buttons)}. Wheel horizontal ${value.wheel.x}, vertical ${value.wheel.y} ${units}. ${timing ? `Estimated browser-observed event rate ${timing.hz} hertz.` : 'Move the mouse to estimate browser-observed event rate.'}`;
      this.overlay.setMessage('Event frequency is a browser estimate.');
    } else if (this.active === 'monitor') {
      const timing = this.monitor.timing.estimate(now);
      const pattern = this.monitor.snapshot().mode.replaceAll('-', ' ');
      output.textContent =
        pattern.toUpperCase() +
        '  /  ' +
        (timing ? `≈ ${timing.hz} Hz · ${timing.ms} ms` : 'Sampling repaint cadence…');
      output.ariaLabel = timing
        ? `Estimated browser repaint cadence ${timing.hz} hertz, median frame interval ${timing.ms} milliseconds.`
        : 'Sampling browser repaint cadence.';
      this.overlay.setMessage(
        this.fullscreenError ?? 'Browser repaint estimate. Pixel patterns depend on zoom and display scaling.',
        !!this.fullscreenError,
      );
    } else if (this.active === 'camera') {
      const value = this.camera.snapshot();
      const settings = value.settings;
      output.textContent = settings
        ? [
            settings.width && settings.height ? `${settings.width} × ${settings.height}` : '',
            settings.frameRate ? `${Math.round(settings.frameRate * 10) / 10} fps reported` : '',
            settings.aspectRatio ? `${settings.aspectRatio.toFixed(2)} aspect` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : DEVICES.camera.prompt;
      this.overlay.setMessage(
        captureText(value.state, 'Preview stays on this device. Select Start camera to allow access.'),
        !['idle', 'requesting', 'live'].includes(value.state),
      );
      this.updateMediaInputs(this.camera.inputs);
      if (this.cameraStart) this.cameraStart.disabled = value.state === 'requesting' || value.state === 'live';
      if (this.cameraStop) this.cameraStop.disabled = value.state !== 'requesting' && value.state !== 'live';
    } else if (this.active === 'controller') {
      const value = this.controller.snapshot();
      const pads = this.controller.available();
      if (this.controllerSelect) {
        const signature = pads.map((pad) => `${pad.index}:${pad.id}`).join('|');
        if (this.controllerSelect.dataset.pads !== signature) {
          this.controllerSelect.dataset.pads = signature;
          this.controllerSelect.replaceChildren();
          pads.forEach((pad) => {
            const option = document.createElement('option');
            option.value = String(pad.index);
            option.textContent = pad.id;
            this.controllerSelect!.append(option);
          });
        }
        if (value) this.controllerSelect.value = String(value.index);
        this.controllerSelect.hidden = pads.length < 2;
      }
      if (this.hapticButton) this.hapticButton.hidden = !value?.haptics;
      output.textContent = value
        ? `${value.buttons.length} buttons · ${value.axes.length} axes${
            value.standard
              ? `
${value.axes
  .slice(0, 4)
  .map((axis, i) => `A${i} ${axis.toFixed(3)}`)
  .join('  ')}
${
  value.buttons
    .slice(0, 17)
    .map((button, i) => (button > 0 ? `B${i} ${button.toFixed(2)}` : ''))
    .filter(Boolean)
    .join('  ') || '—'
}${
                  value.axes.length >= 4
                    ? `
stick offset ${Math.hypot(value.axes[0]!, value.axes[1]!).toFixed(3)} / ${Math.hypot(value.axes[2]!, value.axes[3]!).toFixed(3)}`
                    : ''
                }`
              : ''
          }`
        : DEVICES.controller.prompt;
      if (!value && this.controller.connection === 'disconnected')
        output.textContent = 'Previously exposed controller disconnected';
      this.overlay.setMessage(
        this.controller.error
          ? ERROR_TEXT[this.controller.error]
          : !value
            ? 'Connect a controller and press a button to make it visible to the browser.'
            : !value.standard
              ? 'Generic indexed mapping. Physical button locations are unknown.'
              : '',
        !!this.controller.error || (!!value && !value.standard),
      );
    } else if (this.active === 'audio') {
      const value = this.audio.snapshot();
      const label = {
        left: 'Left · Playing', right: 'Right · Playing', both: 'Both · Playing',
        pan: value.returning ? 'Right → Left' : 'Left → Right', scene: value.cue || 'Playing scene',
      };
      output.textContent = value.loading ? 'Loading sound…'
        : value.output ? label[value.channel]
        : 'speakerChannel' in this.scene ? 'Tap a speaker' : DEVICES.audio.prompt;
      const hint = this.audio.volume === 0 ? 'Muted. Raise the test volume to hear playback.'
        : value.output && value.channel === 'pan' && 'speakerChannel' in this.scene ? 'The louder side lights up in blue.'
        : value.output && value.channel !== 'scene' && 'url' in this.sound ? 'Each side plays the same 3-second clip.'
        : 'hint' in this.sound ? this.sound.hint : 'Listen for a steady tone at the same pitch on each side.';
      this.overlay.setMessage(value.error === 'clip' ? 'Sound unavailable. Try again or choose a tone.'
        : value.error ? ERROR_TEXT[value.error] : hint, true);
    } else if (this.active === 'microphone') {
      const value = this.microphone.snapshot();
      this.updateMediaInputs(this.microphone.inputs);
      this.overlay.microphoneLevel(value.state === 'live' ? value.amplitude : 0);
      output.textContent =
        value.state === 'live' ? `${value.amplitude.toFixed(3)} RMS · digital amplitude` : DEVICES.microphone.prompt;
      this.overlay.setMessage(
        captureText(value.state, 'Access not requested. Start to allow local input; no monitoring or recording.'),
        !['idle', 'requesting', 'live'].includes(value.state),
      );
      if (this.microphoneStart) this.microphoneStart.disabled = value.state === 'requesting' || value.state === 'live';
      if (this.microphoneStop) this.microphoneStop.disabled = value.state !== 'requesting' && value.state !== 'live';
    }
    syncChoices(this.overlay.controls);
  }
  dispose(): void {
    this.stopActive();
    this.camera.exit();
    this.audio.exit();
    this.microphone.exit();
    this.stopSubscriptions.forEach((stop) => stop());
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('blur', this.blur);
  }
}

export function mouseButtons(mask: number): string {
  return ['Left', 'Right', 'Middle', 'Back', 'Forward']
    .map((name, i) => `${name} ${mask & (1 << i) ? 'down' : 'up'}`)
    .join(' · ');
}
