import { Box3, CanvasTexture, Group, MathUtils, Mesh, NearestFilter, NoToneMapping, Plane, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import type { DeviceId } from '../app/state';
import type { SceneAction, SceneState } from '../app/state';
import { DEVICE_IDS } from '../app/state';
import { CameraRig, createOverviewPose } from './CameraRig';
import { DeviceFade } from './DeviceFade';
import { MeasurementField } from './MeasurementField';
import { createMaterials, PALETTE } from './materials';
import { EASING, MotionController, MOTION_DURATION } from './MotionController';
import { createSpeakerFeedback } from './devices/speakerFeedback';
import { createWorkstation } from './devices/workstation';
import { CONTROLLER_WIDE_ASPECT, FOCUS, focusPose } from './focus';
import { createWorkbench } from './workbench';
import { createKeyboardKeys } from './devices/keyboard';
import type { KeyboardSnapshot } from '../input/KeyboardAdapter';
import type { KeyProfile } from '../input/keyboardCoverage';
import type { PointerSnapshot } from '../input/PointerAdapter';
import { GraphicLines } from './lines';
import type { CameraSnapshot } from '../input/CameraAdapter';
import type { GamepadSnapshot } from '../input/GamepadAdapter';
import type { AudioSnapshot } from '../input/AudioAdapter';
import type { MicrophoneSnapshot } from '../input/MicrophoneAdapter';
import { createControllerLegends } from './devices/controllerLegends';
import type { LegendStyle } from '../app/controllerLegends';
import { createSceneDebug, NO_DEBUG, readDebugOptions } from './debug';

export class SceneController {
  readonly scene = new Scene();
  readonly worldRoot = new Group();
  readonly cameraRig = new CameraRig();
  readonly motion = new MotionController();
  readonly materials: ReturnType<typeof createMaterials>;
  readonly deviceRoots = new Map(DEVICE_IDS.map((id) => [id, new Group()]));
  private readonly renderer: WebGLRenderer;
  readonly workstation: ReturnType<typeof createWorkstation>;
  readonly workbench: ReturnType<typeof createWorkbench>;
  private readonly debug: ReturnType<typeof createSceneDebug> | null;
  private readonly debugOptions = import.meta.env.DEV ? readDebugOptions(window.location.search) : NO_DEBUG;
  private reducedMotion: boolean;
  private state: SceneState | null = null;
  private dirty = true;
  private width = 1440;
  private height = 900;
  private readonly raycaster = new Raycaster();
  private readonly keys: ReturnType<typeof createKeyboardKeys>;
  private readonly trail = new GraphicLines('detail');
  private readonly direction = new GraphicLines('detail');
  private readonly measurementField: MeasurementField;
  private readonly hiddenDevices = new Set<DeviceId>();
  private readonly trailPoints: Vector3[] = [];
  private readonly trailPlane = new Plane(new Vector3(0, 0, 1), -0.035);
  private readonly pointerNdc = new Vector2();
  private lastTrail: PointerSnapshot['trail'] = [];
  private pointerAge = .65;
  private wheelObservedAngle = 0;
  private wheelTargetAngle = 0;
  private dispatch: ((action: SceneAction) => void) | null = null;
  private screenTexture: CanvasTexture | null = null;
  private readonly screenSize = new Vector2();
  private readonly legends: ReturnType<typeof createControllerLegends>;
  private readonly detailBounds = new Map<DeviceId, Box3>();
  private readonly detailStrength = new Map<DeviceId, number>();
  private readonly waveform = new GraphicLines('detail');
  private readonly wavePoints = Array.from({ length: 64 }, () => new Vector3());
  private readonly speakers: ReturnType<typeof createSpeakerFeedback>[];
  private readonly fades = new Map<DeviceId, DeviceFade>();
  private hovered: DeviceId | null = null;
  private frameMs = 0;

  constructor(canvas: HTMLCanvasElement, reducedMotion: boolean, context: WebGL2RenderingContext) {
    this.reducedMotion = reducedMotion;
    this.renderer = new WebGLRenderer({
      canvas, context,
    });
    const inspection = this.debugOptions.flat || this.debugOptions.silhouette;
    this.materials = createMaterials(inspection);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.setClearColor(this.debugOptions.flat ? 0xe8e8e8 : PALETTE.background, 1);
    this.worldRoot.name = 'WorldRoot';
    this.scene.add(this.worldRoot);
    this.workbench = createWorkbench(this.renderer, inspection, this.debugOptions.noShadow);
    // Only the housings cast shadows. Camera and diagnostic changes reuse the map.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.worldRoot.add(this.workbench.root);
    for (const [device, root] of this.deviceRoots) {
      root.name = `${device}:DeviceRoot`;
      root.userData.device = device;
      this.worldRoot.add(root);
    }
    this.workstation = createWorkstation(this.deviceRoots, this.materials, this.debugOptions);
    if (this.debugOptions.hitTargets) this.workstation.hitTargets.forEach((mesh) => {
      const material = mesh.material as import('three').MeshBasicMaterial;
      material.visible = true; material.transparent = true; material.opacity = 0.15; material.depthWrite = false;
    });
    this.keys = createKeyboardKeys(this.workstation.visuals.get('keyboard')!, inspection);
    this.keys.group.visible = !this.debugOptions.flat; this.keys.detail(false);
    if (this.debugOptions.silhouette) {
      this.workstation.solids.forEach(solid => { solid.mesh.material = this.materials.ink; });
      this.keys.group.visible = false;
      this.workstation.screen.material.color.set(PALETTE.ink);
    }
    this.legends = createControllerLegends(this.workstation.buttons); this.legends.detail(0);
    this.worldRoot.updateMatrixWorld(true);
    const shared = new Set(Object.values(this.materials));
    this.workstation.visuals.forEach((visual, id) => {
      this.detailBounds.set(id, new Box3().setFromObject(visual));
      this.detailStrength.set(id, 0);
      this.fades.set(id, new DeviceFade(visual, shared));
    });
    this.speakers = this.workstation.drivers.map((driver, index) =>
      createSpeakerFeedback(driver, index === 0 ? 'left' : 'right'));
    this.measurementField = new MeasurementField(this.workstation.visuals, this.workstation.micEffect);
    this.worldRoot.add(this.measurementField.root);
    this.trail.object.name = 'PointerTrail'; this.worldRoot.add(this.trail.object);
    this.direction.object.name = 'PointerDirection'; this.worldRoot.add(this.direction.object);
    this.worldRoot.add(this.waveform.object);
    for (const line of [this.waveform, this.direction]) {
      line.object.material.color.set(PALETTE.accent);
      line.object.material.linewidth = 1.8;
    }
    this.waveform.object.visible = false;
    this.worldRoot.updateMatrixWorld(true);
    this.debug = import.meta.env.DEV
      ? createSceneDebug(this.debugOptions, this.workstation.solids, this.workstation.anchors, this.cameraRig) : null;
    if (this.debug) this.scene.add(this.debug.root);
    if (import.meta.env.DEV) this.setDeviceVisibility(new URLSearchParams(window.location.search).get('debugHide')?.split(',') ?? []);
  }

  setDeviceVisibility(hidden: readonly string[]): void {
    this.renderer.shadowMap.needsUpdate = true;
    this.hiddenDevices.clear();
    for (const id of DEVICE_IDS) if (hidden.includes(id) && !['monitor', 'keyboard', 'mouse'].includes(id)) this.hiddenDevices.add(id);
    const pose = createOverviewPose();
    const scale = 1 - this.hiddenDevices.size * .018;
    pose.position.sub(pose.target).multiplyScalar(scale).add(pose.target);
    this.cameraRig.setOverviewPose(pose);
    if (this.state && this.motion.active && this.dispatch) this.applyState(this.state, this.dispatch);
    else if (this.state) this.restore(this.state);
    this.invalidate();
  }

  private presentFields(): void {
    const selected = this.state?.mode === 'focus' ? this.state.device : null;
    for (const [id, root] of this.deviceRoots) root.visible = id === selected || !this.hiddenDevices.has(id);
    const stable = this.state?.mode === 'focus' && this.state.phase !== 'exiting' && (!this.motion.active || this.motion.progress >= .7);
    this.measurementField.state(selected, stable && !this.debugOptions.flat && !this.debugOptions.silhouette);
    if (this.debugOptions.flat || this.debugOptions.silhouette) this.measurementField.root.visible = false;
  }

  applyState(state: SceneState, dispatch: (action: SceneAction) => void): void {
    this.dispatch = dispatch;
    const previous = this.state;
    this.state = state;
    if (state.mode !== 'overview') this.setOverviewHover(null, true);
    if (this.hiddenDevices.size) this.renderer.shadowMap.needsUpdate = true;
    this.presentFields();
    if (state.mode === 'overview' || state.device !== 'monitor' || state.phase !== 'active') {
      this.workstation.screenIdentity.visible = !this.debugOptions.flat && !this.debugOptions.silhouette &&
        !(state.mode === 'focus' && state.device === 'camera' && state.phase !== 'exiting');
    }
    this.invalidate();
    if (state.mode === 'overview') {
      this.motion.cancel(); this.cameraRig.applyPose(this.cameraRig.poseFor(null));
      this.setDetail(null); return;
    }
    if (state.phase === 'active') return;

    const route = state.phase === 'exiting' ? null : state.device;
    this.registerPoses();
    const from = this.cameraRig.snapshot();
    const to = this.cameraRig.poseFor(route);
    const departure = this.reducedMotion ? { ...to, position: to.position.clone().sub(to.target).multiplyScalar(1.025).add(to.target) } : from;
    const switching = !this.reducedMotion && route !== null && previous?.mode === 'focus' && previous.device !== route;
    const keyboardMove = !this.reducedMotion && !switching && state.device === 'keyboard';
    const startDetail = new Map(DEVICE_IDS.map(id => [id, {
      detail: this.detailStrength.get(id)!, fade: this.fades.get(id)!.amount,
    }]));
    const sample = (t: number): void => {
      this.cameraRig.interpolate(departure, to, t, keyboardMove ? EASING.OBJECT_OUT(t) : t);
      this.setDetail(route, startDetail, t);
      this.invalidate();
    };
    this.motion.play({
      name: route === null ? 'overview' : `focus:${route}`,
      durationSeconds: this.reducedMotion ? MOTION_DURATION.reduced
        : switching ? .52 : route === null ? MOTION_DURATION.exit : FOCUS[route].duration,
      sample,
      ease: keyboardMove || switching ? EASING.CAMERA_IN_OUT : this.reducedMotion ? EASING.FADE_OUT : route === null ? EASING.CAMERA_IN_OUT : EASING.CAMERA_OUT,
      complete: () => {
        this.cameraRig.applyPose(to); // Exact endpoint, including overview restoration.
        sample(1);
        dispatch({ type: 'transition-completed', revision: state.revision });
      },
    });
  }

  setReducedMotion(reduced: boolean, dispatch: (action: SceneAction) => void): void {
    if (reduced === this.reducedMotion) return;
    this.reducedMotion = reduced;
    if (reduced) {
      this.lastTrail = [];
      this.pointerAge = .65;
      this.trail.setPath([]);
      this.direction.setPoints([]);
    }
    if (this.state) this.applyState(this.state, dispatch);
  }

  resize(width: number, height: number, pixelRatio: number, bottomInset = 0): void {
    this.renderer.shadowMap.needsUpdate = true;
    this.width = Math.max(1, width); this.height = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(Math.max(1, pixelRatio), 1.75, Math.sqrt(2_500_000 / (this.width * this.height))));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.cameraRig.resize(width, height, bottomInset);
    this.workstation.resize(width, height);
    this.workbench.resize(width, height);
    this.trail.resize(width, height);
    this.direction.resize(width, height); this.measurementField.resize(width, height);
    this.waveform.resize(width, height);
    this.registerPoses();
    if (this.motion.active && this.state && this.dispatch) this.applyState(this.state, this.dispatch);
    else this.cameraRig.applyPose(this.cameraRig.poseFor(this.state?.mode === 'focus' ? this.state.device : null));
    this.invalidate();
  }

  onInvalidate?: () => void;
  invalidate(): void {
    if (!this.dirty) this.onInvalidate?.();
    this.dirty = true;
  }
  focusProgress(): number { return this.motion.active ? this.motion.progress : 1; }

  setOverviewHover(id: DeviceId | null, immediate = false): void {
    const target = this.state?.mode === 'overview' && id && !this.hiddenDevices.has(id) ? id : null;
    if (this.hovered !== target) {
      this.hovered = target;
      this.invalidate();
    }
    if (immediate || this.reducedMotion) this.updateHover(Infinity);
  }

  private updateHover(seconds: number): void {
    for (const [id, fade] of this.fades) {
      if (fade.updateHover(id === this.hovered, seconds)) this.invalidate();
    }
  }

  update(deltaSeconds: number): void {
    this.frameMs = deltaSeconds * 1000;
    this.motion.update(deltaSeconds);
    if (this.state?.mode === 'overview') this.updateHover(this.reducedMotion ? Infinity : deltaSeconds);
    if (this.pointerAge < .65) {
      this.pointerAge = Math.min(.65, this.pointerAge + deltaSeconds);
      for (const line of [this.trail, this.direction]) {
        line.object.material.transparent = true; line.object.material.opacity = .65 * (1 - this.pointerAge / .65);
      }
      this.invalidate();
    }
    const wheel=this.workstation.mouseWheel;
    if(Math.abs(wheel.rotation.x-this.wheelTargetAngle)>.001) {
      wheel.rotation.x=this.reducedMotion?this.wheelTargetAngle:MathUtils.lerp(wheel.rotation.x,this.wheelTargetAngle,1-Math.exp(-deltaSeconds/0.025));
      if(Math.abs(wheel.rotation.x-this.wheelTargetAngle)<.001)wheel.rotation.x=this.wheelTargetAngle;
      this.invalidate();
    }
  }

  telemetry(activeAdapter: DeviceId | null): string {
    const pose = this.cameraRig.snapshot();
    const visual = this.state?.mode === 'focus' ? this.workstation.visuals.get(this.state.device) : null;
    return `${this.state?.mode === 'focus' ? `${this.state.device} ${this.state.phase}` : 'overview'}   ${this.motion.name ?? 'idle'} ${this.motion.progress.toFixed(2)}\n${this.frameMs.toFixed(1)} ms   ${this.frameMs > 0 ? Math.round(1000 / this.frameMs) : 0} observed fps   ${this.renderer.info.render.calls} draws   ${this.renderer.info.render.triangles} triangles\nadapter ${activeAdapter ?? 'none'}   local ${visual ? `${visual.position.z.toFixed(2)} Z   ${MathUtils.radToDeg(visual.rotation.z).toFixed(2)}° yaw` : 'rest'}\ncamera ${pose.position.toArray().map((n) => n.toFixed(1)).join(',')} → ${pose.target.toArray().map((n) => n.toFixed(1)).join(',')}   FOV ${pose.fov.toFixed(1)}°`;
  }

  preview(id: DeviceId, progress: number): void {
    if (!import.meta.env.DEV) return;
    this.applyState({ mode: 'overview', revision: this.state?.revision ?? 0 }, () => {});
    this.applyState({ mode: 'focus', device: id, phase: 'entering', revision: this.state?.revision ?? 0 }, () => {});
    this.motion.preview(`focus:${id}`, progress); this.render();
  }

  restore(state: SceneState): void {
    this.motion.cancel(); this.state = state;
    const id = state.mode === 'focus' ? state.device : null;
    this.registerPoses(); this.cameraRig.applyPose(this.cameraRig.poseFor(id));
    this.setDetail(id); this.invalidate();
    this.presentFields();
  }

  private registerPoses(): void {
    this.worldRoot.updateMatrixWorld(true);
    const { aspect, view } = this.cameraRig.camera;
    const frameHeight = view?.enabled ? view.fullHeight : this.height;
    for (const [id, root] of this.deviceRoots) {
      const target = root.getObjectByName('cameraFocus')!.getWorldPosition(new Vector3());
      this.cameraRig.registerFocusPose(id, focusPose(id, target, aspect, frameHeight));
    }
  }

  speakerChannel(x: number, y: number): 'left' | 'right' | null {
    if (this.state?.mode !== 'focus' || this.state.device !== 'audio' || this.state.phase !== 'active') return null;
    const { speakerTargets } = this.workstation;
    this.raycaster.setFromCamera(new Vector2(x / this.width * 2 - 1, 1 - y / this.height * 2), this.cameraRig.camera);
    const hit = this.raycaster.intersectObjects(speakerTargets, false)[0];
    if (!hit) return null;
    return hit.object === speakerTargets[0] ? 'left' : 'right';
  }

  pick(x: number, y: number): DeviceId | null {
    if (this.state?.mode !== 'overview') return null;
    this.worldRoot.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new Vector2(x / this.width * 2 - 1, 1 - y / this.height * 2), this.cameraRig.camera);
    return this.raycaster.intersectObjects(this.workstation.hitTargets.filter(mesh => !this.hiddenDevices.has(mesh.userData.device)), false)[0]?.object.userData.device ?? null;
  }

  keyboard(snapshot: KeyboardSnapshot, nextCode: string | null = null, profile: KeyProfile = 'Full size'): void {
    if (this.keys.update(snapshot, nextCode, profile)) this.invalidate();
  }

  pointer(snapshot: PointerSnapshot): void {
    const mouse = this.fades.get('mouse')!;
    this.workstation.mouseButtons.forEach((button, index) => {
      const down = (snapshot.buttons & [1, 2, 8, 16][index]!) !== 0;
      button.object.position.copy(this.workstation.mouseRest[index]!);
      if (index < 2) button.object.position.z -= down ? 0.08 : 0; else button.object.position.x += down ? 0.035 : 0;
      button.mesh.material = mouse.finish(down ? this.materials.ink : index < 2 ? this.materials.paper : this.materials.sideDeep);
    });
    const wheelDelta=snapshot.wheel.angle-this.wheelObservedAngle;
    this.wheelObservedAngle=snapshot.wheel.angle;
    this.wheelTargetAngle=snapshot.wheel.angle===0?0:this.wheelTargetAngle+MathUtils.clamp(wheelDelta,-Math.PI/3,Math.PI/3);
    this.workstation.mouseWheel.position.z=3.45-(snapshot.buttons&4?.08:0);
    const wheelMesh = this.workstation.mouseWheel.children.find((child) => child instanceof Mesh) as Mesh | undefined;
    if (wheelMesh) wheelMesh.material = mouse.finish(snapshot.buttons & 4 ? this.materials.accent : this.materials.secondary);
    // The adapter appends and prunes immutable samples. Buttons can change independently.
    const { trail } = snapshot;
    const latest = trail.at(-1);
    if (!this.reducedMotion && (latest !== this.lastTrail.at(-1) || trail[0] !== this.lastTrail[0])) {
      if (latest && latest !== this.lastTrail.at(-1)) this.pointerAge = 0;
      this.lastTrail = trail;
      const points = this.trailPoints;
      let count = 0;
      for (const sample of trail) {
        this.pointerNdc.set(sample.x / this.width * 2 - 1, 1 - sample.y / this.height * 2);
        this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
        const target = points[count] ??= new Vector3();
        if (this.raycaster.ray.intersectPlane(this.trailPlane, target)) count++;
      }
      points.length = count;
      this.trail.setPath(points);
      const last = points.at(-1), previous = points.at(-2);
      const arrow: Vector3[] = [];
      if (last && previous && last.distanceTo(previous) > .01) {
        const vector = last.clone().sub(previous).normalize();
        const end = last.clone().addScaledVector(vector, 1.6);
        const normal = new Vector3(-vector.y, vector.x, 0);
        arrow.push(last, end, end, end.clone().addScaledVector(vector, -.6).addScaledVector(normal, .3), end, end.clone().addScaledVector(vector, -.6).addScaledVector(normal, -.3));
      }
      this.direction.setPoints(arrow);
    }
    this.invalidate();
  }

  monitor(canvas: HTMLCanvasElement): void {
    if (this.debugOptions.flat || this.debugOptions.silhouette) return;
    this.workstation.screenIdentity.visible = false;
    // Canvas identity survives rotation and fullscreen, but GPU storage has a fixed size.
    if (this.screenTexture?.image !== canvas || this.screenSize.x !== canvas.width || this.screenSize.y !== canvas.height) {
      this.screenTexture?.dispose();
      this.screenSize.set(canvas.width, canvas.height);
      this.screenTexture = new CanvasTexture(canvas);
      this.screenTexture.colorSpace = SRGBColorSpace;
      this.screenTexture.minFilter = this.screenTexture.magFilter = NearestFilter;
      this.screenTexture.generateMipmaps = false;
    }
    if (this.workstation.screen.material.map !== this.screenTexture) { this.workstation.screen.material.map = this.screenTexture; this.workstation.screen.material.needsUpdate = true; }
    this.workstation.screen.material.color.set(0xffffff);
    this.screenTexture.needsUpdate = true;
    this.invalidate();
  }

  resetMonitor(): void {
    this.workstation.screenIdentity.visible = !this.debugOptions.flat && !this.debugOptions.silhouette;
    this.workstation.screen.material.map = null; this.workstation.screen.material.color.set(PALETTE.screen);
    this.workstation.screen.material.needsUpdate = true; this.invalidate();
  }

  camera(snapshot: CameraSnapshot): void {
    this.workstation.cameraLight.mesh.material = this.fades.get('camera')!.finish(snapshot.state === 'live' ? this.materials.accent : this.materials.ink);
    const failed = !['idle', 'live', 'requesting'].includes(snapshot.state);
    this.workstation.cameraStatus.setPoints(failed ? [new Vector3(-1.1, -2.42, 1), new Vector3(1.1, -2.42, 3.2)] : []);
    this.invalidate();
  }

  controllerStyle(style: LegendStyle): void { this.legends.setStyle(style); this.invalidate(); }

  private setDetail(selected: DeviceId | null, start?: ReadonlyMap<DeviceId, { detail: number; fade: number }>, progress = 1): void {
    if (this.debugOptions.flat || this.debugOptions.silhouette) return;
    const fadeProgress = MathUtils.smoothstep(progress, .06, .9);
    let deskFade = 0;
    for (const id of DEVICE_IDS) {
      const arriving = id === selected;
      const from = start?.get(id);
      const background = selected !== null && !arriving;
      const fade = this.fades.get(id)!;
      fade.amount = MathUtils.lerp(from?.fade ?? 0, background ? .94 : 0, fadeProgress);
      deskFade = Math.max(deskFade, fade.amount);
      this.workstation.fadeShadows(id, fade.amount);
      const mix = arriving ? MathUtils.smoothstep(progress, .24, .93) : MathUtils.smoothstep(progress, 0, .7);
      const value = MathUtils.lerp(from?.detail ?? 0, arriving ? 1 : 0, mix);
      if (this.detailStrength.get(id) === value) continue;
      this.detailStrength.set(id, value);
      this.workstation.detail(id, value);
      if (id === 'audio') this.speakers.forEach(speaker => speaker.detail(value));
      if (id === 'controller') this.legends.detail(value);
      if (id === 'keyboard') this.keys.detail(value);
    }
    this.workbench.fadeShadow(deskFade);
  }

  gamepad(snapshot: GamepadSnapshot | null): void {
    this.legends.mapping(snapshot?.standard ?? null);
    const active = snapshot?.standard ? snapshot : null;
    for (const [index, button] of this.workstation.buttons) {
      const rest = this.workstation.buttonRest.get(index)!;
      const trigger = index === 6 || index === 7;
      const amount = active?.buttons[index] ?? 0;
      const pressed = trigger ? amount > 0 : active?.pressed[index] ?? false;
      button.object.position.copy(rest);
      if (trigger) button.object.rotation.x = -.34 * amount;
      else if (index === 4 || index === 5) button.object.position.y -= pressed ? .156 : 0;
      else if (pressed) button.object.position.z -= index < 4 ? .16 : .085;
      button.mesh.material = pressed ? this.fades.get('controller')!.finish(this.materials.accent) : this.workstation.buttonFinishes.get(index)!;
    }
    this.workstation.sticks.forEach((stick, i) => {
      if (!active) return;
      stick.position.x += (active.axes[i * 2] ?? 0) * .58;
      stick.position.y -= (active.axes[i * 2 + 1] ?? 0) * .58;
    });
    this.invalidate();
  }

  audio(snapshot: AudioSnapshot, nowMs: number): void {
    const moving = snapshot.channel === 'pan' || snapshot.channel === 'scene';
    const audible = snapshot.output && snapshot.outputLevel > 0;
    for (const speaker of this.speakers) {
      const playing = audible && (moving || snapshot.channel === speaker.side || snapshot.channel === 'both');
      // Equal-power weights for Pan, and a lateral balance cue for stereo scenes.
      const angle = (snapshot.pan + 1) * Math.PI / 4;
      const weight = moving ? (speaker.side === 'left' ? Math.cos(angle) : Math.sin(angle)) : 1;
      // Keep the rim proportional to the signal. Crossfade the original waves
      // and channel highlights over a narrower band so the louder side is clear.
      const balance = speaker.side === 'left' ? -snapshot.pan : snapshot.pan;
      const emphasis = snapshot.channel === 'pan' ? MathUtils.smoothstep(balance, -.24, -.04) : null;
      speaker.update(playing, nowMs, this.reducedMotion, this.cameraRig.camera.position, snapshot.outputLevel * weight, emphasis);
    }
    this.invalidate();
  }

  microphone(snapshot: MicrophoneSnapshot): void {
    this.workstation.micLight.mesh.material = this.fades.get('microphone')!.finish(snapshot.state === 'live' ? this.materials.accent : this.materials.ink);
    const effect = this.workstation.micEffect;
    if (snapshot.state === 'live') {
      effect.updateWorldMatrix(true, false);
      const count = this.wavePoints.length;
      for (let i = 0; i < count; i++) {
        const sample = snapshot.waveform[Math.floor(i * snapshot.waveform.length / count)] ?? 0;
        this.wavePoints[i]!.set(i / (count - 1) * 21, 0, sample * 6).applyMatrix4(effect.matrixWorld);
      }
      this.waveform.setPath(this.wavePoints);
    } else if (snapshot.state === 'idle' || snapshot.state === 'requesting') {
      this.waveform.setPoints([]);
    } else {
      this.waveform.setPoints([effect.localToWorld(new Vector3(0, 0, -1)), effect.localToWorld(new Vector3(2, 0, 1))]);
    }
    this.invalidate();
  }

  anchor(id: DeviceId): { x: number; y: number; visible: boolean } {
    const visual = this.workstation.visuals.get(id)!;
    const anchor = this.deviceRoots.get(id)!.getObjectByName('labelAnchor') ?? this.deviceRoots.get(id)!.getObjectByName('cameraFocus')!;
    const point = visual.localToWorld(anchor.position.clone());
    point.project(this.cameraRig.camera);
    return { x: (point.x + 1) / 2 * this.width, y: (1 - point.y) / 2 * this.height, visible: Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && point.z < 1 };
  }
  overviewBounds(id: DeviceId): { left: number; top: number; right: number; bottom: number; visible: boolean } {
    const box = this.detailBounds.get(id)!;
    const corners: Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      corners.push(new Vector3(x, y, z).project(this.cameraRig.camera));
    }
    return {
      left: Math.min(...corners.map(p => (p.x + 1) / 2 * this.width)),
      right: Math.max(...corners.map(p => (p.x + 1) / 2 * this.width)),
      top: Math.min(...corners.map(p => (1 - p.y) / 2 * this.height)),
      bottom: Math.max(...corners.map(p => (1 - p.y) / 2 * this.height)),
      visible: this.deviceRoots.get(id)!.visible && corners.some(p => Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1),
    };
  }

  controllerBounds() {
    // Project the resting mount points so pressing a bumper cannot move the diagram.
    const project = (index: number) => {
      const mount = this.workstation.buttons.get(index)!.object.parent!;
      return mount.localToWorld(new Vector3(0, 1.1, 3.62)).project(this.cameraRig.camera);
    };
    const left = project(4), right = project(5);
    const narrow = this.cameraRig.camera.aspect < CONTROLLER_WIDE_ASPECT;
    const body = this.workstation.visuals.get('controller')!;
    const center = body.localToWorld(narrow ? new Vector3(0, -6.15, 3) : new Vector3(14.25, -1, 3));
    center.project(this.cameraRig.camera);
    const span = (right.x - left.x) * this.width / 2;
    return {
      sticks: {
        x: (center.x + 1) * this.width / 2,
        y: (1 - center.y) * this.height / 2,
        diameter: span * (narrow ? .365 : .55),
        spacing: span * (narrow ? .43 : .69),
      },
      x: (left.x + right.x + 2) * this.width / 4,
      top: (1 - Math.max(left.y, right.y)) * this.height / 2,
      width: span * 480 / 306,
    };
  }

  screenBounds(): { left:number;top:number;right:number;bottom:number } {
    const mesh=this.workstation.screen,positions=mesh.geometry.getAttribute('position');
    const points=Array.from({length:positions.count},(_,i)=>mesh.localToWorld(new Vector3().fromBufferAttribute(positions,i)).project(this.cameraRig.camera));
    return {left:Math.min(...points.map(p=>(p.x+1)/2*this.width)),right:Math.max(...points.map(p=>(p.x+1)/2*this.width)),top:Math.min(...points.map(p=>(1-p.y)/2*this.height)),bottom:Math.max(...points.map(p=>(1-p.y)/2*this.height))};
  }
  focusBounds(id: DeviceId): { right: number; bottom: number } {
    const box = this.detailBounds.get(id)!;
    const corners: Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new Vector3(x, y, z).project(this.cameraRig.camera));
    return { right: Math.max(...corners.map(p => (p.x + 1) / 2 * this.width)), bottom: Math.max(...corners.map(p => (1 - p.y) / 2 * this.height)) };
  }

  render(): boolean {
    if (!this.dirty) return false;
    this.worldRoot.updateMatrixWorld(true);
    this.presentFields();
    this.workbench.update(this.cameraRig.camera, this.reducedMotion);
    if (this.debugOptions.flat) {
      this.workstation.solids.forEach(solid => { solid.mesh.material = this.materials.white; });
      this.workstation.screen.material.color.set(0xffffff);
      this.keys.inspect(); this.workstation.cameraStatus.object.visible = false;
      this.trail.object.visible = false; this.waveform.object.visible = false;
      this.direction.object.visible = false;
    }
    if (this.debugOptions.silhouette) {
      this.workstation.screenIdentity.visible = false;
      this.legends.detail(0);
      this.workstation.solids.forEach(solid => { solid.mesh.material = this.materials.ink; });
      this.worldRoot.traverse(object => { if (object.name === 'ContactShadow' || object.name === 'FocusDetail') object.visible = false; });
      this.trail.object.visible = false; this.waveform.object.visible = false; this.workstation.cameraStatus.object.visible=false;
      this.direction.object.visible = false;
    }
    this.debug?.update();
    this.renderer.render(this.scene, this.cameraRig.camera);
    this.dirty = false;
    return true;
  }

  dispose(): void {
    this.motion.cancel();
    this.workstation.dispose();
    this.fades.forEach(fade => fade.dispose());
    this.workbench.dispose();
    this.keys.dispose(); this.trail.dispose();
    this.direction.dispose(); this.measurementField.dispose();
    this.waveform.dispose(); this.speakers.forEach(speaker => speaker.dispose()); this.screenTexture?.dispose(); this.legends.dispose();
    this.debug?.dispose();
    this.scene.clear();
    this.worldRoot.clear();
    this.deviceRoots.clear();
    for (const material of Object.values(this.materials)) material.dispose();
    this.renderer.dispose();
  }
}
