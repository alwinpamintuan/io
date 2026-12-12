import {
  BufferAttribute,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  CanvasTexture,
  SRGBColorSpace,
  BoxGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three';
import type { DeviceId } from '../../app/state';
import { createContactShadow } from '../contactShadow';
import { GraphicLines } from '../lines';
import { roundedRing, type GraphicSolid, type Materials } from './primitives';
import { PALETTE, type SurfaceMaterial } from '../materials';
import { authoredPart } from './authored';

interface WorkstationOptions {
  readonly flat: boolean;
  readonly noShadow: boolean;
}
export function createWorkstation(roots: Map<DeviceId, Group>, materials: Materials, options: WorkstationOptions) {
  const solids: GraphicSolid[] = [];
  const shadows: ReturnType<typeof createContactShadow>[] = [];
  const owned: { dispose(): void }[] = [];
  const anchors: Object3D[] = [];
  const hitTargets: Mesh[] = [];
  const visuals = new Map<DeviceId, Group>();
  const details = new Map<DeviceId, Array<(amount: number) => void>>();
  function addDetail(id: DeviceId, object: Object3D, material: { opacity: number }, opacity = 1) {
    const layers = details.get(id) ?? [];
    object.visible = false;
    layers.push((amount) => {
      object.visible = amount > 0;
      material.opacity = amount * opacity;
    });
    details.set(id, layers);
  }

  function setup(id: DeviceId, position: Vector3, yaw: number, focus: Vector3) {
    const root = roots.get(id)!;
    root.position.copy(position);
    root.rotation.z = MathUtils.degToRad(yaw);
    const visual = new Group();
    visual.name = 'VisualRoot';
    const anchorGroup = new Group();
    anchorGroup.name = 'Anchors';
    const support = new Object3D();
    support.name = 'support';
    const cameraFocus = new Object3D();
    cameraFocus.name = 'cameraFocus';
    cameraFocus.position.copy(focus);
    anchorGroup.add(support, cameraFocus);
    root.add(visual, anchorGroup);
    anchors.push(support, cameraFocus);
    visuals.set(id, visual);
    return { root, visual, anchorGroup };
  }
  const pixels = new Uint8Array(8 * 8 * 4);
  for (let i = 0; i < 64; i++) {
    const d = Math.hypot((i % 8) - 3.5, Math.floor(i / 8) - 3.5);
    const level = Math.round(255 * MathUtils.clamp(2.82 - d, 0, 1));
    pixels.set([level, level, level, 255], i * 4);
  }
  const grille = new DataTexture(pixels, 8, 8);
  grille.wrapS = grille.wrapT = RepeatWrapping;
  grille.generateMipmaps = true;
  grille.minFilter = LinearMipmapLinearFilter;
  grille.magFilter = LinearFilter;
  grille.needsUpdate = true;
  owned.push(grille);

  function part(parent: Object3D, name: string, x = 0, y = 0, z = 0, frontal = false) {
    const solid = authoredPart(name, materials, options.flat);
    solid.object.position.set(x, y, z);
    if (frontal) solid.object.rotation.x = Math.PI / 2;
    parent.add(solid.object);
    solids.push(solid);
    return solid;
  }
  // A tiled alpha mask keeps perforations out of the overview and the shadow map.
  function perforations(id: DeviceId, solid: GraphicSolid, spacing: number, opacity: number, backed = false) {
    const geometry = solid.mesh.geometry;
    const pos = geometry.getAttribute('position');
    const uv = new BufferAttribute(new Float32Array(pos.count * 2), 2);
    const phase = id === 'controller' ? 0.5 : 0; // Center the seven grille columns.
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * spacing + phase, (id === 'microphone' ? pos.getZ(i) : pos.getY(i)) * spacing);
    }
    geometry.setAttribute('uv', uv);
    const material = new MeshBasicMaterial({
      color: 0x12151b,
      alphaMap: grille,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    owned.push(material);
    const overlay = backed ? new Mesh(geometry, material) : solid.mesh;
    if (overlay !== solid.mesh) solid.object.add(overlay);
    overlay.material = material;
    overlay.castShadow = false;
    overlay.name = 'FocusDetail';
    addDetail(id, overlay, material, opacity);
  }
  function shadow(
    root: Group,
    w: number,
    d: number,
    { ellipse = false, x = 0, y = 0, radius = 0.5, opacity = 0.12 } = {},
  ) {
    const contact = createContactShadow(w, d, radius, opacity, ellipse);
    contact.object.visible = !options.flat && !options.noShadow;
    contact.object.position.x = x;
    contact.object.position.y = y;
    root.add(contact.object);
    shadows.push(contact);
  }
  function hit(id: DeviceId, parent: Object3D, size: Vector3, center: Vector3) {
    const geometry = new BoxGeometry(size.x, size.y, size.z);
    const material = new MeshBasicMaterial({ visible: false });
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(center);
    mesh.name = `${id}:HitTarget`;
    mesh.userData.device = id;
    parent.add(mesh);
    hitTargets.push(mesh);
    owned.push(geometry, material);
    return mesh;
  }

  const monitor = setup('monitor', new Vector3(-3, -1, 0), 0, new Vector3(0, 0, 26.6));
  part(monitor.visual, 'monitor.foot');
  part(monitor.visual, 'monitor.stem', 0, 0.6, 0.72);
  part(monitor.visual, 'monitor.junction', 0, 1.85, 11.2);
  const panel = part(monitor.visual, 'monitor.panel', 0, 0.7, 26.6, true);
  part(panel.object, 'monitor.display', 0, 0, 1.51);
  const bezel = new GraphicLines('construction');
  bezel.object.userData.authoredSeam = 'monitor bezel';
  const ring = roundedRing(52.2, 29, 0.3, 1.64);
  bezel.setPoints(ring.flatMap((point, i) => [point, ring[(i + 1) % ring.length]!]));
  panel.object.add(bezel.object);
  owned.push(bezel);
  const webcamMount = new Object3D();
  webcamMount.name = 'webcamMount';
  webcamMount.position.set(0, 0.5, 42.3);
  monitor.anchorGroup.add(webcamMount);
  anchors.push(webcamMount);
  shadow(monitor.root, 21.1, 11.1, { radius: 0.65, opacity: 0.14 });

  const keyboard = setup('keyboard', new Vector3(0, -16, 0), -2, new Vector3(0, 0, 1.7));
  part(keyboard.visual, 'keyboard.chassis');
  part(keyboard.visual, 'keyboard.deck', 0, 0, 1.34);
  const dial = part(keyboard.visual, 'keyboard.dial', 19.78, 5.26, 1.66);
  part(dial.object, 'keyboard.marker', 0, 0.49, 0.84);
  shadow(keyboard.root, 44.1, 14.6, { radius: 0.75 });

  const mouse = setup('mouse', new Vector3(29, -15, 0), 4, new Vector3(0, 0, 3));
  part(mouse.visual, 'mouse.shell');
  function mousePart(name: string, y = 0, z = 0) {
    const solid = part(mouse.visual, 'mouse.' + name, 0, y, z);
    solid.mesh.castShadow = false;
    return solid;
  }
  mousePart('underside');
  const mouseButtons = [mousePart('left_button'), mousePart('right_button')];
  mousePart('wheel_well', 2.6, 3.45);
  const mouseWheel = mousePart('wheel', 2.6, 3.45).object;
  mouseButtons.push(mousePart('side_button_1'), mousePart('side_button_2'));
  shadow(mouse.root, 7.2, 12, { radius: 0, opacity: 0.14, ellipse: true });
  hit('keyboard', keyboard.visual, new Vector3(45, 15.5, 4), new Vector3(0, 0, 2));
  hit('mouse', mouse.visual, new Vector3(8.5, 13, 5), new Vector3(0, 0, 2.5));
  hit('monitor', monitor.visual, new Vector3(54, 2, 30.8), new Vector3(0, 0, 26.6));

  const audio = setup('audio', new Vector3(), 0, new Vector3(-3.5, 4, 20));
  const drivers: Object3D[] = [];
  const speakerTargets: Mesh[] = [];
  for (const [x, y, yaw] of [
    [-36, 4, 8],
    [30, 4, -8],
  ]) {
    const cabinet = new Group();
    cabinet.position.set(x!, y!, 0);
    cabinet.rotation.z = MathUtils.degToRad(yaw!);
    audio.visual.add(cabinet);
    part(cabinet, 'speaker.base');
    part(cabinet, 'speaker.cabinet', 0, 0, 0.18);
    const baffle = part(cabinet, 'speaker.baffle', 0, -3.91, 9.53, true);
    perforations('audio', baffle, 2.75, 0.48);
    const driver = part(cabinet, 'speaker.woofer', 0, -3.98, 7.15, true);
    part(driver.object, 'speaker.woofer_center', 0, 0, 0.1);
    drivers.push(driver.object);
    part(cabinet, 'speaker.tweeter', 0, -3.98, 14.55, true);
    shadow(audio.root, 8.3, 7.6, { x, y });
    speakerTargets.push(hit('audio', cabinet, new Vector3(10, 10, 19), new Vector3(0, 0, 9.5)));
  }

  const controller = setup('controller', new Vector3(-32.7, -24, 0), -11, new Vector3(0, 1.4, 2.6));
  // Keep the thumb caps as landmarks on the desk. The remaining controls
  // pick up the graphite finish as the camera approaches.
  const controllerKeys = materials.secondary.clone();
  const controllerSticks = materials.secondary.clone();
  owned.push(controllerKeys, controllerSticks);
  function controllerFinish(amount: number) {
    const mix = MathUtils.smoothstep(amount, 0, 0.8);
    controllerKeys.color.lerpColors(materials.sideLight.color, materials.secondary.color, mix);
    controllerSticks.color.lerpColors(materials.sideDeep.color, materials.secondary.color, 0.45 + 0.55 * mix);
  }
  controllerFinish(0);
  details.set('controller', [controllerFinish]);

  // The insets fade together, so matching surfaces can share a material.
  const insetFinishes = new Map<SurfaceMaterial, SurfaceMaterial>();
  function inset(name: string, x: number, y: number, z: number) {
    const solid = part(controller.visual, 'controller.' + name, x, y, z);
    const material = solid.mesh.material;
    let finish = insetFinishes.get(material);
    if (!finish) {
      finish = material.clone();
      finish.transparent = true;
      finish.depthWrite = false;
      insetFinishes.set(material, finish);
      owned.push(finish);
    }
    solid.mesh.material = finish;
    solid.mesh.castShadow = false;
    addDetail('controller', solid.mesh, finish);
  }
  const sticks: Object3D[] = [];
  const buttons = new Map<number, GraphicSolid>();
  const buttonFinishes = new Map<number, SurfaceMaterial>();
  function control(index: number, name: string, x: number, y: number, z: number, parent = controller.visual) {
    const solid = part(parent, 'controller.' + name, x, y, z);
    solid.mesh.castShadow = false;
    const finish = name === 'stick' ? controllerSticks : controllerKeys;
    solid.mesh.material = finish;
    buttonFinishes.set(index, finish);
    buttons.set(index, solid);
    return solid.object;
  }
  const body = controller.visual;
  part(body, 'controller.bridge', 0, 0.63, 0.78);
  part(body, 'controller.shell', 0, 0.52, 2.58).object.name = 'ControllerShell';
  inset('pad_frame', 0, 2.14, 3.36);
  const touchpad = part(body, 'controller.pad', 0, 2.14, 3.59);
  perforations('controller', touchpad, 6.5, 0.095, true);
  perforations('controller', part(body, 'controller.grille', 0, 0.04, 3.622), 1 / 0.23, 0.9);
  control(16, 'home', 0, -1.11, 3.61);
  for (const side of [-1, 1]) {
    const offset = side < 0 ? 0 : 1;
    part(body, 'controller.grip').object.scale.x = side;
    shadow(controller.root, 4.3, 5.2, { ellipse: true, x: side * 6, y: -4 });
    shadow(controller.root, 3.5, 4.4, { ellipse: true, x: side * 4.72, y: 2.65 });
    part(body, 'controller.cluster', side * 4.87, 0.99, 2.72);
    const x = side * 2.61;
    part(body, 'controller.socket', x, -1.36, 2.77);
    inset('stick_well', x, -1.36, 3.635);
    sticks.push(control(10 + offset, 'stick', x, -1.36, 3.73));
    control(8 + offset, 'menu', side * 2.91, 2.56, 3.55);

    const mount = part(body, 'controller.mount', side * 4.72, 3.23, 0).object;
    mount.rotation.z = -side * 0.086;
    control(4 + offset, 'shoulder', 0, 0.36, 2.56, mount);
    control(6 + offset, 'trigger', 0, 0.495, 2.36, mount);
  }
  for (const [index, dx, dy] of [
    [0, 0, -1],
    [1, 1, 0],
    [2, -1, 0],
    [3, 0, 1],
  ] as const) {
    const x = 4.87 + dx * 1.28,
      y = 0.99 + dy * 1.28;
    inset('face_seat', x, y, 3.64);
    control(index, 'face_button', x, y, 3.68);
  }
  inset('dpad_seat', -4.87, 0.99, 3.67);
  part(body, 'controller.hub', -4.87, 0.99, 3.7).mesh.material = controllerKeys;
  for (const [index, dx, dy] of [
    [12, 0, 1],
    [13, 0, -1],
    [14, -1, 0],
    [15, 1, 0],
  ] as const) {
    control(index, 'dpad', -4.87 + dx * 0.98, 0.99 + dy * 0.98, 3.69);
  }
  const buttonRest = new Map([...buttons].map(([index, button]) => [index, button.object.position.clone()]));
  hit('controller', body, new Vector3(15.8, 12, 5), new Vector3(0, -0.55, 2.5));

  const mic = setup('microphone', new Vector3(38, -4, 0), 0, new Vector3(0, 0, 8));
  part(mic.visual, 'microphone.base');
  part(mic.visual, 'microphone.stem', 0, 0, 0.5);
  const capsule = new Group();
  mic.visual.add(capsule);
  capsule.position.z = 6.18;
  part(capsule, 'microphone.body');
  perforations('microphone', part(capsule, 'microphone.grille', 0, 0, 0.62), 5.4, 0.85, true);
  part(capsule, 'microphone.collar', 0, 0, 0.56);
  const micLight = part(capsule, 'microphone.light', 0, -1.47, 0.32, true);
  micLight.object.rotation.z = Math.PI / 2;
  const micEffect = new Object3D();
  micEffect.name = 'effectAnchor';
  micEffect.position.set(2.7, -1.42, 9);
  mic.visual.add(micEffect);
  anchors.push(micEffect);
  shadow(mic.root, 5.1, 5.1, { ellipse: true });
  hit('microphone', mic.visual, new Vector3(6.6, 6.6, 14.6), new Vector3(0, 0, 7.3));

  const webcam = setup('camera', new Vector3(), 0, new Vector3(0, -2, 2.1));
  webcamMount.add(webcam.root);
  part(webcam.visual, 'webcam.mount', 0, 0, -0.4);
  part(webcam.visual, 'webcam.hinge', 0, 0, 0);
  part(webcam.visual, 'webcam.housing', 0, 0.65, 2.25, true);
  for (const side of [-1, 1]) {
    const grille = part(webcam.visual, 'webcam.grille', side * 3.35, -1.41, 2.25, true);
    perforations('camera', grille, 5.7, 0.65);
  }
  const cameraLight = part(webcam.visual, 'webcam.light', 2, -1.41, 2.25, true);
  const lens = part(webcam.visual, 'webcam.lens_outer', 0, -1.41, 2.25, true);
  part(lens.object, 'webcam.lens_ring', 0, 0, 0.26);
  part(lens.object, 'webcam.lens_center', 0, 0, 0.41);
  part(lens.object, 'webcam.glass', 0, 0, 0.53);
  hit('camera', webcam.visual, new Vector3(12, 5, 5), new Vector3(0, 0, 2.1));
  const cameraStatus = new GraphicLines('construction');
  webcam.visual.add(cameraStatus.object);
  owned.push(cameraStatus);

  const screenGeometry = new PlaneGeometry(52.15, 28.95);
  const screenMaterial = new MeshBasicMaterial({ color: PALETTE.screen });
  const screen = new Mesh(screenGeometry, screenMaterial);
  screen.position.set(0, -0.91, 26.6);
  screen.rotation.x = Math.PI / 2;
  monitor.visual.add(screen);
  owned.push(screenGeometry, screenMaterial);
  for (const indicator of [cameraLight, micLight]) indicator.mesh.castShadow = false;
  const poster = document.createElement('canvas');
  poster.width = 900;
  poster.height = 500;
  const context = poster.getContext('2d')!;
  const texture = new CanvasTexture(poster);
  texture.colorSpace = SRGBColorSpace;
  const print = new MeshBasicMaterial({ map: texture });
  const screenIdentity = new Mesh(screenGeometry, print);
  screenIdentity.name = 'ScreenIdentity';
  screenIdentity.position.z = 0.12;
  screen.add(screenIdentity);
  owned.push(texture, print);
  const channels = [
    { side: 'left', x: 60, target: speakerTargets[0]! },
    { side: 'right', x: 470, target: speakerTargets[1]! },
  ] as const;
  let lastPrint = '';
  function showDestination(id: DeviceId | null, channel = '') {
    const stereo = id === 'audio';
    const signature = stereo ? 'stereo:' + channel : 'rest';
    if (lastPrint === signature) return;
    lastPrint = signature;
    if (stereo) {
      context.fillStyle = '#151f31';
      context.fillRect(0, 0, 900, 500);
      context.fillStyle = '#f6f8ff';
      context.textAlign = 'left';
      context.font = '500 40px system-ui';
      context.fillText('Stereo', 60, 81);
      context.font = '30px system-ui';
      context.textAlign = 'right';
      context.fillText(channel ? 'Tone started' : 'Select a channel', 840, 78);
      context.textAlign = 'center';
      for (const { side, x } of channels) {
        const active = channel === side || channel === 'both';
        context.fillStyle = active ? '#3869bf' : '#25334b';
        context.fillRect(x, 125, 370, 315);
        context.fillStyle = '#f5f8ff';
        context.font = '500 156px system-ui';
        context.fillText(side === 'left' ? 'L' : 'R', x + 185, 335);
      }
    } else {
      const shade = context.createLinearGradient(0, 0, 900, 500);
      shade.addColorStop(0, '#282c32');
      shade.addColorStop(0.56, '#22262b');
      shade.addColorStop(1, '#25282e');
      context.fillStyle = shade;
      context.fillRect(0, 0, 900, 500);
    }
    texture.needsUpdate = true;
  }
  showDestination(null);
  screenIdentity.visible = !options.flat;
  const mouseRest = mouseButtons.map((part) => part.object.position.clone());
  const tread = new GraphicLines(
    'detail',
    Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      const y = Math.cos(angle) * 1.012,
        z = Math.sin(angle) * 1.012;
      return [new Vector3(-0.29, y, z), new Vector3(0.29, y, z)];
    }).flat(),
  );
  mouseWheel.add(tread.object);
  tread.object.material.color.set(0xc8c6c3);
  tread.object.material.linewidth = 1.1;
  tread.object.material.transparent = true;
  addDetail('mouse', tread.object, tread.object.material, 0.8);
  owned.push(tread);
  const labelPositions: Record<DeviceId, Vector3> = {
    keyboard: new Vector3(22, -6, 3),
    mouse: new Vector3(3.6, 0, 3),
    monitor: new Vector3(30.5, -2.1, 11),
    camera: new Vector3(4.5, -1.1, 2.25),
    controller: new Vector3(8, 0, 3),
    audio: new Vector3(-31, 3.2, 7),
    microphone: new Vector3(2.3, -1.9, 9),
  };
  for (const [id, root] of roots) {
    const labelAnchor = new Object3D();
    labelAnchor.name = 'labelAnchor';
    labelAnchor.position.copy(labelPositions[id]);
    root.getObjectByName('Anchors')!.add(labelAnchor);
    anchors.push(labelAnchor);
  }

  return {
    solids,
    anchors,
    hitTargets,
    visuals,
    screen,
    screenIdentity,
    showDestination,
    speakerTargets,
    channels,
    drivers,
    sticks,
    buttons,
    buttonRest,
    buttonFinishes,
    mouseButtons,
    mouseRest,
    mouseWheel,
    micEffect,
    cameraLens: lens.object,
    cameraStatus,
    cameraLight,
    micLight,
    detail(id: DeviceId, amount: number) {
      details.get(id)?.forEach((set) => set(amount));
    },
    resize(width: number, height: number) {
      bezel.resize(width, height);
      cameraStatus.resize(width, height);
      tread.resize(width, height);
    },
    dispose() {
      for (const solid of solids) solid.dispose();
      shadows.forEach((item) => item.dispose());
      owned.forEach((item) => item.dispose());
    },
  };
}
