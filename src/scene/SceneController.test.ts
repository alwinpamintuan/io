import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Raycaster, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type ShaderMaterial } from 'three';
import { SceneStore } from '../app/state';
import { DEVICE_IDS } from '../app/state';
import { SceneController } from './SceneController';
import { KEY_LAYOUT } from '../input/keyboardLayout';
import { PALETTE } from './materials';
import { loadGeometry } from './geometryAsset';

await loadGeometry();

const { renderFrame } = vi.hoisted(() => ({ renderFrame: vi.fn() }));
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return { ...actual, WebGLRenderer: class {
    info = { render: { calls: 0, triangles: 0 } };
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio() {} setSize() {} setClearColor() {} render = renderFrame; dispose() {}
  } };
});
afterEach(() => vi.unstubAllGlobals());
function fixture(reduced = false, hash = '') {
  const fillText = vi.fn();
  vi.stubGlobal('window', { location: { hash, search: '' } });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillText, clearRect() {}, fillRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    moveTo() {}, lineTo() {}, bezierCurveTo() {}, createLinearGradient: () => ({ addColorStop() {} }) }) }) });
  const scene = new SceneController({} as HTMLCanvasElement, reduced, {} as WebGL2RenderingContext); const store = new SceneStore();
  const dispatch = store.dispatch.bind(store); store.subscribe((state) => scene.applyState(state, dispatch));
  scene.applyState(store.getState(), dispatch); scene.resize(1440, 900, 2);
  return { scene, store, dispatch, fillText };
}
describe('scene navigation integration', () => {
  it('projects resting hardware bounds for responsive overview fields and reports omitted devices', () => {
    const { scene } = fixture();
    for (const width of [1440, 700, 390]) {
      scene.resize(width, 900, 1);
      for (const id of DEVICE_IDS) {
        const bounds = scene.overviewBounds(id);
        expect(bounds.visible).toBe(true);
        expect(bounds.right).toBeGreaterThan(bounds.left);
        expect(bounds.bottom).toBeGreaterThan(bounds.top);
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width);
        expect(bounds.top).toBeGreaterThanOrEqual(0);
        expect(bounds.bottom).toBeLessThanOrEqual(900);
      }
    }
    scene.setDeviceVisibility(['camera', 'controller']);
    expect(scene.overviewBounds('camera').visible).toBe(false);
    expect(scene.overviewBounds('controller').visible).toBe(false);
    expect(scene.overviewBounds('monitor').visible).toBe(true);
    scene.dispose();
  });
  it('keeps each selected device at full contrast and restores the desk on return', () => {
    const { scene, dispatch } = fixture(true);
    const shadow = scene.workbench.surface.material;
    const resting = shadow.opacity;
    const fades = DEVICE_IDS.map(id => {
      const mesh = scene.workstation.visuals.get(id)!.getObjectByProperty('isMesh', true) as Mesh;
      const material = mesh.material as ShaderMaterial;
      const shader = { uniforms: {}, fragmentShader: '#include <colorspace_fragment>' } as Parameters<typeof material.onBeforeCompile>[0];
      material.onBeforeCompile(shader, {} as Parameters<typeof material.onBeforeCompile>[1]);
      return { id, fade: shader.uniforms.deskFade! };
    });
    for (const device of [...DEVICE_IDS, null]) {
      dispatch({ type: 'navigate', device }); scene.update(.7);
      for (const { id, fade } of fades) {
        if (device === null || id === device) expect(fade.value).toBe(0);
        else expect(fade.value).toBeGreaterThan(.8);
      }
      if (device === null) expect(shadow.opacity).toBe(resting);
      else expect(shadow.opacity).toBeLessThan(resting);
    }
    scene.dispose();
  });

  it('continues the contact shadow fade across an interrupted switch', () => {
    const { scene, dispatch } = fixture();
    const shadow = scene.deviceRoots.get('keyboard')!.getObjectByName('ContactShadow') as Mesh<BufferGeometry, ShaderMaterial>;
    const opacity = shadow.material.uniforms.opacity!;
    const resting = opacity.value;
    dispatch({ type: 'navigate', device: 'mouse' }); scene.update(.08);
    const partial = opacity.value;
    expect(partial).toBeGreaterThan(resting * .1);
    expect(partial).toBeLessThan(resting);
    dispatch({ type: 'navigate', device: 'keyboard' });
    expect(opacity.value).toBe(partial);
    scene.update(.7);
    expect(opacity.value).toBe(resting);
    scene.dispose();
  });

  it('preserves physical layout during focus and direct switches', () => {
    const { scene, dispatch } = fixture();
    const positions = () => scene.workstation.drivers.map(driver => driver.getWorldPosition(new Vector3()));
    const resting = positions();
    dispatch({ type: 'navigate', device: 'audio' }); scene.update(1);
    expect(positions()).toEqual(resting);
    dispatch({ type: 'navigate', device: 'camera' });
    for (const delta of [.1, .2, .3]) {
      scene.update(delta);
      expect(positions()).toEqual(resting);
      for (const [id, visual] of scene.workstation.visuals) {
        expect(scene.deviceRoots.get(id)!.visible).toBe(true);
        expect(visual.scale.toArray()).toEqual([1, 1, 1]);
        expect(visual.position.z).toBe(0);
      }
    }
    expect(scene.deviceRoots.get('monitor')!.visible).toBe(true);
    expect(scene.workstation.screenIdentity.visible).toBe(false);
    dispatch({ type: 'navigate', device: null }); scene.update(1);
    expect(positions()).toEqual(resting);
    expect(scene.workstation.screenIdentity.visible).toBe(true);
    for (const visual of scene.workstation.visuals.values()) expect(visual.scale.x).toBe(1);
    scene.dispose();
  });

  it('picks only the cabinets during the speaker test and leaves the monitor inactive', () => {
    const { scene, dispatch } = fixture();
    dispatch({ type: 'navigate', device: 'audio' });
    scene.update(.1);
    expect(scene.speakerChannel(720, 450)).toBeNull();
    scene.update(.6);
    for (const [width, height] of [[1440,900],[390,844]] as const) {
      scene.resize(width, height, 1, 190);
      scene.worldRoot.updateMatrixWorld(true);
      const screen = scene.screenBounds();
      for (const [i, driver] of scene.workstation.drivers.entries()) {
        const side = i === 0 ? 'left' : 'right';
        const point = driver.getWorldPosition(new Vector3()).project(scene.cameraRig.camera);
        expect(scene.speakerChannel((point.x+1)*width/2,(1-point.y)*height/2)).toBe(side);
        expect(scene.speakerChannel(screen.left + (screen.right-screen.left)*(i ? .75 : .25),
          (screen.top+screen.bottom)/2)).toBeNull();
      }
      expect(scene.speakerChannel((screen.left+screen.right)/2,(screen.top+screen.bottom)/2)).toBeNull();
    }
    scene.dispose();
  });

  it('launches waves from the selected woofer toward the viewer and clears them on stop and exit', () => {
    const { scene, dispatch } = fixture();
    const screenMap = scene.workstation.screenIdentity.material.map!;
    const version = screenMap.version;
    dispatch({ type: 'navigate', device: 'audio' }); scene.update(.7);
    const left = scene.workstation.drivers[0]!.getObjectsByProperty('name', 'SoundWave');
    const right = scene.workstation.drivers[1]!.getObjectsByProperty('name', 'SoundWave');
    const tone = { output: true, outputLevel: 1, channel: 'left', pan: -1, loading: false, error: null } as const;
    scene.audio(tone, 100);
    const wave = left[0]!;
    const distance = () => wave.getWorldPosition(new Vector3()).distanceTo(scene.cameraRig.camera.position);
    const initial = distance(), radius = wave.scale.x;
    expect(left.filter(w => w.visible)).toHaveLength(1);
    expect(right.some(w => w.visible)).toBe(false);
    scene.audio(tone, 420);
    expect(distance()).toBeLessThan(initial);
    expect(wave.scale.x).toBeGreaterThan(radius);
    expect(left.filter(w => w.visible).length).toBeGreaterThan(1);
    scene.audio({ ...tone, channel: 'right' }, 430);
    expect(left.some(w => w.visible)).toBe(false);
    expect(right[0]!.visible).toBe(true);
    scene.audio({ ...tone, output: false, outputLevel: 0 }, 440);
    expect(right.some(w => w.visible)).toBe(false);
    expect(screenMap.version).toBe(version);
    scene.audio({ ...tone, channel: 'both' }, 500);
    dispatch({ type: 'navigate', device: 'mouse' }); scene.update(.7);
    for (const driver of scene.workstation.drivers) {
      expect(driver.getObjectByName('SpeakerChannel')!.visible).toBe(false);
      expect(driver.getObjectByName('PlaybackRing')!.visible).toBe(false);
      expect(driver.getObjectsByProperty('name', 'SoundWave').some(w => w.visible)).toBe(false);
    }
    scene.dispose();
  });

  it('weights the speaker rings by stereo position during a pan', () => {
    const { scene, dispatch } = fixture();
    dispatch({ type: 'navigate', device: 'audio' }); scene.update(.7);
    const rings = scene.workstation.drivers.map(driver => driver.getObjectByName('PlaybackRing') as Mesh);
    for (const [pan, left, right] of [[-1, 1, 0], [0, Math.SQRT1_2, Math.SQRT1_2], [1, 0, 1]] as const) {
      scene.audio({ output: true, outputLevel: 1, channel: 'pan', pan, loading: false, error: null }, 100);
      const levels = rings.map(ring => Array.isArray(ring.material) ? 0 : ring.material.opacity);
      expect(levels[0]).toBeCloseTo(left);
      expect(levels[1]).toBeCloseTo(right);
    }
    scene.dispose();
  });

  it('anchors Pan waves and channel highlights to the louder woofer on both passes', () => {
    const { scene, dispatch } = fixture();
    dispatch({ type: 'navigate', device: 'audio' }); scene.update(.7);
    const drivers = scene.workstation.drivers;
    const highlights = () => drivers.map(d => d.getObjectByName('ChannelHighlight')!.visible);
    const waves = () => drivers.map(d => d.getObjectsByProperty('name', 'SoundWave').some(w => w.visible));
    const sample = { output: true, outputLevel: 1, channel: 'pan', pan: 0, loading: false, error: null } as const;
    for (const returning of [false, true]) {
      for (const position of [-1, -.4, 0, .4, 1]) {
        const pan = returning ? -position : position;
        scene.audio({ ...sample, pan, returning }, 100);
        expect(highlights()).toEqual([pan <= 0, pan >= 0]);
        expect(waves()).toEqual(highlights());
      }
    }
    scene.audio({ ...sample, output: false }, 130);
    expect(highlights()).toEqual([false, false]);
    expect(waves()).toEqual([false, false]);
    scene.audio({ ...sample, outputLevel: 0 }, 150);
    expect(highlights()).toEqual([false, false]);
    scene.setReducedMotion(true, dispatch);
    scene.audio({ ...sample, pan: .7 }, 170);
    expect(highlights()).toEqual([false, true]);
    expect(waves()).toEqual([false, true]);
    scene.dispose();
  });

  it('keeps both channels and their static reduced-motion waves in frame', () => {
    const { scene, dispatch } = fixture(true);
    dispatch({ type: 'navigate', device: 'audio' }); scene.update(.7);
    const tone = { output: true, outputLevel: 1, channel: 'both', pan: 0, loading: false, error: null } as const;
    for (const [width, height] of [[1440, 900], [1200, 800], [390, 844], [844, 390]] as const) {
      const inset = height < 500 ? 150 : 190;
      scene.resize(width, height, 1, inset);
      scene.audio(tone, 0);
      const waves = scene.worldRoot.getObjectsByProperty('name', 'SoundWave');
      scene.worldRoot.updateMatrixWorld(true);
      const poses = waves.map(wave => wave.matrixWorld.clone());
      scene.audio(tone, 350);
      scene.worldRoot.updateMatrixWorld(true);
      expect(waves.map(wave => wave.matrixWorld)).toEqual(poses);
      for (const driver of scene.workstation.drivers) {
        expect(driver.getObjectByName('SpeakerChannel')!.visible).toBe(true);
        expect(driver.getObjectByName('SoundWave')!.visible).toBe(true);
      }
      for (const wave of waves) {
        for (let i = 0; i < 32; i++) {
          const angle = i * Math.PI / 16;
          const p = wave.localToWorld(new Vector3(Math.cos(angle), Math.sin(angle), 0)).project(scene.cameraRig.camera);
          expect(Math.abs(p.x)).toBeLessThan(1);
          expect(p.y).toBeLessThan(1);
          expect((1 - p.y) * height / 2).toBeLessThan(height - inset);
        }
      }
    }
    scene.dispose();
  });
  it('reframes reduced layouts, omits hit targets, and restores optional testers without moving roots', () => {
    const { scene, dispatch } = fixture();
    const roots = [...scene.deviceRoots.values()], positions = roots.map(r => r.position.clone());
    const original = scene.cameraRig.snapshot();
    scene.setDeviceVisibility(['controller', 'camera', 'microphone', 'audio', 'monitor']);
    expect(scene.deviceRoots.get('monitor')!.visible).toBe(true);
    expect(scene.deviceRoots.get('controller')!.visible).toBe(false);
    const compact = scene.cameraRig.snapshot(); expect(compact.position.distanceTo(compact.target)).toBeLessThan(original.position.distanceTo(original.target));
    const point = scene.deviceRoots.get('controller')!.position.clone().project(scene.cameraRig.camera);
    expect(scene.pick((point.x + 1) * 720, (1 - point.y) * 450)).not.toBe('controller');
    dispatch({ type: 'navigate', device: 'controller' }); scene.update(.2);
    scene.setDeviceVisibility(['controller', 'camera']); scene.update(.7);
    expect(scene.deviceRoots.get('controller')!.visible).toBe(true);
    dispatch({ type: 'navigate', device: null }); scene.update(.54);
    expect(scene.deviceRoots.get('controller')!.visible).toBe(false);
    expect(roots.map(r => r.position)).toEqual(positions);
    scene.setDeviceVisibility([]); expect(scene.cameraRig.snapshot()).toEqual(original); scene.dispose();
  });
  it('finishes interrupted visibility transitions and excludes measurement graphics from device bounds', () => {
    const { scene, store, dispatch } = fixture();
    dispatch({ type: 'navigate', device: 'mouse' }); scene.update(.2);
    scene.setDeviceVisibility(['microphone']); scene.update(.7);
    expect(store.getState()).toMatchObject({ device: 'mouse', phase: 'active' });
    const bounds = scene.focusBounds('mouse');
    const field = scene.workstation.visuals.get('mouse')!.getObjectByName('mouse:MeasurementField')!;
    field.position.x += 100;
    expect(scene.focusBounds('mouse')).toEqual(bounds);
    dispatch({ type: 'navigate', device: null }); scene.update(.2);
    scene.setDeviceVisibility(['controller']); scene.update(.7);
    expect(store.getState().mode).toBe('overview'); scene.dispose();
  });
  it('keeps both primary button skins above their recess floors throughout press travel', () => {
    const { scene } = fixture();
    const { workstation, worldRoot: world } = scene;
    world.updateMatrixWorld(true);
    const shell = workstation.solids.find(solid => solid.object.name === 'mouse.shell')!;
    for (const [index, x] of [[0, -1], [1, 1]]) {
      const button = workstation.mouseButtons[index!]!;
      const ray = new Raycaster(new Vector3(x!, 2, 10), new Vector3(0, 0, -1));
      ray.ray.applyMatrix4(button.object.parent!.matrixWorld);
      const resting = ray.intersectObjects([shell.mesh, button.mesh], false);
      expect(resting[0]!.object).toBe(button.mesh);
      expect(resting[1]!.object).toBe(shell.mesh);
      button.object.position.z -= .08; world.updateMatrixWorld(true);
      const pressed = ray.intersectObjects([shell.mesh, button.mesh], false);
      expect(pressed[0]!.object).toBe(button.mesh);
      expect(pressed[0]!.point.z - pressed[1]!.point.z).toBeGreaterThan(0);
    }
    scene.dispose();
  });
  it('keeps the shallow side controls attached and visible while pressing into the shell', () => {
    const { scene } = fixture();
    const { workstation, worldRoot: world } = scene;
    world.updateMatrixWorld(true);
    const meshes = workstation.solids.filter(solid => solid.mesh.name.startsWith('mouse.')).map(solid => solid.mesh);
    for (const [index,y,z] of [[2,.6,1.9],[3,2.3,1.75]]) {
      const button = workstation.mouseButtons[index!]!;
      for (const travel of [0,.035]) {
        button.object.position.x = travel;world.updateMatrixWorld(true);
        for (const offset of [-.3,0,.3]) {
          const ray = new Raycaster(new Vector3(-10,y!+offset,z!),new Vector3(1,0,0));
          ray.ray.applyMatrix4(button.object.parent!.matrixWorld);
          expect(ray.intersectObjects(meshes,false)[0]!.object.name, `side ${index}, travel ${travel}, sample ${offset}`).toBe(button.mesh.name);
        }
      }
    }
    scene.dispose();
  });
  it('shows mouse presses and bounds wheel display without changing observations', () => {
    const {scene}=fixture();
    const snapshot={buttons:5,wheel:{x:0,y:10000,mode:0,angle:150},trail:[]};
    scene.pointer(snapshot);
    const button=scene.workstation.mouseButtons[0]!;
    expect(button.mesh.material.color.getHex()).toBe(PALETTE.ink);
    expect(button.object.position.z).toBeLessThan(scene.workstation.mouseRest[0]!.z);
    scene.update(.09); expect(scene.workstation.mouseWheel.rotation.x).toBeGreaterThan(0);
    expect(scene.workstation.mouseWheel.rotation.x).toBeLessThanOrEqual(Math.PI/3);
    expect(snapshot.wheel.angle).toBe(150);scene.dispose();
  });
  it('separates reported digital pressed state from analog trigger travel without changing mapping for legends', () => {
    const { scene } = fixture(); const buttons = Array(17).fill(0); buttons[0] = 0.42; buttons[6] = 0.42;
    const snapshot = { id: 'Fixture', index: 0, standard: true, buttons, pressed: Array(17).fill(false), axes: [0.001, -0.003, 0, 0], timestamp: 1, haptics: false };
    const { buttons: controls, buttonRest } = scene.workstation;
    const trigger = controls.get(6)!.object;
    const bumper = controls.get(5)!.object;
    snapshot.pressed[5] = true;
    scene.gamepad(snapshot);
    expect(controls.get(0)!.mesh.material).toBe(scene.workstation.buttonFinishes.get(0));
    expect(trigger.position).toEqual(buttonRest.get(6));
    expect(trigger.rotation.x).toBeLessThan(0);
    const partial = trigger.rotation.x;
    expect(bumper.position.y).toBeLessThan(buttonRest.get(5)!.y);
    expect(controls.get(4)!.object.position).toEqual(buttonRest.get(4));
    const positions = scene.workstation.sticks.map(stick => stick.position.clone()); scene.controllerStyle('Xbox'); scene.gamepad(snapshot); expect(scene.workstation.sticks.map(stick => stick.position)).toEqual(positions);
    snapshot.pressed[0] = true; scene.gamepad(snapshot); expect(controls.get(0)!.mesh.material.color.getHex()).toBe(PALETTE.accent);
    snapshot.buttons[6] = 1;
    scene.gamepad(snapshot);
    expect(trigger.rotation.x).toBeLessThan(partial);
    scene.gamepad(null);
    expect(trigger.rotation.x).toBeCloseTo(0);
    expect(bumper.position).toEqual(buttonRest.get(5));
    scene.dispose();
  });
  it('reveals dark controls and inset details only as the camera approaches the controller', () => {
    const { scene, dispatch } = fixture();
    const seat = scene.workstation.solids.find(s => s.mesh.name === 'controller.face_seat')!.mesh;
    const key = scene.workstation.buttonFinishes.get(0)!;
    const rest = key.color.clone();
    expect(seat.visible).toBe(false);
    dispatch({ type: 'navigate', device: 'controller' });
    scene.update(.07);
    expect(key.color.equals(rest)).toBe(false);
    expect(key.color.getHex()).not.toBe(scene.materials.secondary.color.getHex());
    scene.update(.7);
    expect(seat.visible).toBe(true);
    expect(key.color.getHex()).toBe(scene.materials.secondary.color.getHex());
    dispatch({ type: 'navigate', device: 'keyboard' });
    scene.update(.7);
    expect(seat.visible).toBe(false);
    expect(key.color.equals(rest)).toBe(true);
    scene.dispose();
  });
  it('previews all legends without a pad and hides implied labels for unknown mappings', () => {
    const { scene, dispatch, fillText } = fixture();
    for (const [style, label] of [['Xbox', 'A'], ['PlayStation', '\u00d7'], ['Neutral', '0']] as const) {
      fillText.mockClear();
      scene.controllerStyle(style);
      expect(fillText).toHaveBeenCalledWith(label, expect.any(Number), expect.any(Number));
    }
    dispatch({ type: 'navigate', device: 'controller' }); scene.update(.7);
    const legend = scene.workstation.buttons.get(0)!.object.getObjectByName('ControlLegend')!;
    expect(legend.visible).toBe(true);
    scene.gamepad({ id: 'Unknown', index: 0, standard: false, buttons: [1], pressed: [true], axes: [0], timestamp: 1, haptics: false });
    scene.update(.2); expect(legend.visible).toBe(false);
    scene.gamepad(null); scene.update(.2); expect(legend.visible).toBe(true);
    scene.dispose();
  });
  it('keeps the small menu buttons and their marks above the controller crown when pressed', () => {
    const { scene } = fixture(); const buttons = Array(17).fill(0), pressed = Array(17).fill(false);
    for (const index of [8,9,16]) { buttons[index] = 1; pressed[index] = true; }
    scene.gamepad({ id: 'Standard', index: 0, standard: true, buttons, pressed, axes: [0,0,0,0], timestamp: 1, haptics: false });
    scene.worldRoot.updateMatrixWorld(true);
    const shell = scene.workstation.solids.find(solid => solid.mesh.name === 'controller.shell')!;
    const crown = new Box3().setFromObject(shell.mesh).max.z;
    for (const index of [8,9,16]) expect(new Box3().setFromObject(scene.workstation.buttons.get(index)!.mesh).max.z).toBeGreaterThan(crown);
    scene.dispose();
  });
  it('reattaches the persistent monitor texture after exit and keeps inspection fields untinted', () => {
    const { scene, dispatch } = fixture(); const canvas = { width: 1024, height: 560 } as HTMLCanvasElement;
    scene.monitor(canvas); const texture = scene.workstation.screen.material.map;
    expect(scene.workstation.screenIdentity.visible).toBe(false);
    scene.resetMonitor(); expect(scene.workstation.screen.material.map).toBeNull();
    expect(scene.workstation.screenIdentity.visible).toBe(true);
    scene.monitor(canvas); expect(scene.workstation.screen.material.map).toBe(texture);
    const release = vi.spyOn(texture!, 'dispose');
    canvas.width = 350;
    scene.monitor(canvas);
    expect(release).toHaveBeenCalledOnce();
    expect(scene.workstation.screen.material.map).not.toBe(texture);
    dispatch({ type: 'navigate', device: 'monitor' }); scene.update(0.7);
    expect(scene.workstation.screen.material.color.getHex()).toBe(0xffffff); scene.dispose();
  });
  it.each(DEVICE_IDS)('activates %s and returns to overview without recreating devices', (device) => {
    const { scene, store, dispatch } = fixture(); const roots = [...scene.deviceRoots.values()];
    const positions = roots.map(root => root.position.clone());
    dispatch({ type: 'navigate', device }); scene.update(0.45);
    scene.update(0.25); expect(store.getState()).toMatchObject({ phase: 'active', device });
    expect([...scene.deviceRoots.values()]).toEqual(roots); expect(roots.map(root => root.position)).toEqual(positions);
    dispatch({ type: 'navigate', device: null }); scene.update(0.54); expect(store.getState().mode).toBe('overview'); scene.dispose();
  });
  it('retargets interrupted entry and restores exact canonical transforms with persistent roots', () => {
    const { scene, store, dispatch } = fixture(); const roots = [...scene.deviceRoots.values()]; const overview = scene.cameraRig.snapshot();
    dispatch({ type: 'navigate', device: 'keyboard' }); scene.update(0.2); const interrupted = scene.cameraRig.snapshot();
    dispatch({ type: 'navigate', device: null }); expect(scene.cameraRig.snapshot()).toEqual(interrupted);
    scene.update(0.54); expect(store.getState().mode).toBe('overview'); expect(scene.cameraRig.snapshot()).toEqual(overview);
    expect([...scene.deviceRoots.values()]).toEqual(roots);
    for (const visual of scene.workstation.visuals.values()) { expect(visual.position.z).toBe(0); expect(visual.rotation.z).toBe(0); }
    scene.dispose();
  });
  it('retargets a resize during motion and fits monitor screen at desktop and portrait aspect ratios', () => {
    const { scene, store, dispatch } = fixture();
    dispatch({ type: 'navigate', device: 'monitor' }); scene.update(0.2); scene.resize(700, 900, 2); scene.update(1);
    expect(store.getState()).toMatchObject({ phase: 'active', device: 'monitor' });
    expect(scene.cameraRig.snapshot()).toEqual(scene.cameraRig.poseFor('monitor'));
    for (const [width, height] of [[1440, 900], [1280, 720], [700, 900]]) {
      scene.resize(width!, height!, 2); scene.worldRoot.updateMatrixWorld(true);
      const bounds = scene.screenBounds();
      expect(bounds.left).toBeGreaterThanOrEqual(0); expect(bounds.right).toBeLessThanOrEqual(width!);
      expect(bounds.top).toBeGreaterThanOrEqual(0); expect(bounds.bottom).toBeLessThanOrEqual(height!);
    }
    scene.dispose();
  });
  it('uses reduced-motion near-pose travel without an animated FOV sweep', () => {
    const { scene, store, dispatch } = fixture(true);
    dispatch({ type: 'navigate', device: 'mouse' }); const departure = scene.cameraRig.snapshot(); const destination = scene.cameraRig.poseFor('mouse');
    expect(departure.fov).toBe(destination.fov);
    expect(departure.position.distanceTo(destination.position)).toBeLessThan(scene.cameraRig.poseFor(null).position.distanceTo(destination.position));
    scene.update(0.15); expect(store.getState()).toMatchObject({ phase: 'active' }); expect(scene.cameraRig.snapshot()).toEqual(destination);
    scene.dispose();
  });

  it('grounds devices on a shared surface outside picking and diagnostic bounds', () => {
    const { scene } = fixture();
    scene.worldRoot.updateMatrixWorld(true);
    const surface = scene.workbench.surface;
    expect(new Box3().setFromObject(surface).max.z).toBe(0);
    expect(scene.workstation.hitTargets).not.toContain(surface);
    const before = scene.focusBounds('keyboard');
    const tabletopPoint = new Vector3(-42, -35, 0).project(scene.cameraRig.camera);
    expect(scene.pick((tabletopPoint.x + 1) * 720, (1 - tabletopPoint.y) * 450)).toBeNull();
    surface.scale.setScalar(2); scene.worldRoot.updateMatrixWorld(true);
    expect(scene.focusBounds('keyboard')).toEqual(before);
    expect(scene.workstation.solids.every(solid => solid.mesh.geometry.hasAttribute('normal'))).toBe(true);
    expect(scene.workstation.screen.material.type).toBe('MeshBasicMaterial');
    expect(scene.materials.ink.type).toBe('MeshBasicMaterial');
    scene.dispose();
  });

  it('leads the keyboard approach with aim and retargets resize and reversal continuously', () => {
    const { scene, store, dispatch } = fixture();
    const overview = scene.cameraRig.snapshot();
    dispatch({ type: 'navigate', device: 'keyboard' }); scene.update(.32);
    const halfway = scene.cameraRig.snapshot(), destination = scene.cameraRig.poseFor('keyboard');
    const aimRemaining = halfway.target.distanceTo(destination.target) / overview.target.distanceTo(destination.target);
    const approachRemaining = Math.log(halfway.position.distanceTo(halfway.target) / destination.position.distanceTo(destination.target))
      / Math.log(overview.position.distanceTo(overview.target) / destination.position.distanceTo(destination.target));
    expect(aimRemaining).toBeLessThan(approachRemaining);
    scene.resize(390, 844, 1);
    expect(scene.cameraRig.snapshot().position).toEqual(halfway.position);
    scene.update(.64); expect(store.getState()).toMatchObject({ device: 'keyboard', phase: 'active' });
    expect(scene.workstation.visuals.get('keyboard')!.position.z).toBe(0);
    dispatch({ type: 'navigate', device: null }); scene.update(.15);
    const returning = scene.cameraRig.snapshot();
    dispatch({ type: 'navigate', device: 'keyboard' });
    expect(scene.cameraRig.snapshot()).toEqual(returning);
    scene.update(.64); dispatch({ type: 'navigate', device: null }); scene.update(.54);
    expect(scene.cameraRig.snapshot()).toEqual(scene.cameraRig.poseFor(null));
    expect(store.getState().mode).toBe('overview'); scene.dispose();
  });

  it('fades legends with the camera and continues from the current detail level on interruption', () => {
    const { scene, dispatch } = fixture();
    const keys = scene.workstation.visuals.get('keyboard')!.getObjectByName('KeyLegends') as InstancedMesh<BufferGeometry, ShaderMaterial>;
    const strength = () => keys.material.uniforms.detail!.value as number;
    const tread = scene.workstation.mouseWheel.getObjectByName('detail:Ink')!;
    expect(keys.visible).toBe(false);
    expect(tread.visible).toBe(false);
    dispatch({ type: 'navigate', device: 'keyboard' });
    scene.update(.24);
    const partial = strength();
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
    dispatch({ type: 'navigate', device: 'mouse' });
    expect(strength()).toBe(partial);
    scene.update(.6);
    expect(keys.visible).toBe(false);
    expect(tread.visible).toBe(true);
    dispatch({ type: 'navigate', device: 'keyboard' });
    scene.update(.6);
    expect(tread.visible).toBe(false);
    expect(strength()).toBe(1);
    dispatch({ type: 'navigate', device: null });
    scene.update(.6);
    expect(keys.visible).toBe(false);
    expect(strength()).toBe(0);
    scene.dispose();
  });

  it('shows perforations only on the selected device on narrow screens with reduced motion', () => {
    const { scene, dispatch } = fixture(true);
    scene.resize(390, 844, 2, 190);
    const devices = ['camera', 'microphone', 'audio', 'controller'] as const;
    for (const device of [...devices, null]) {
      dispatch({ type: 'navigate', device });
      scene.update(.7);
      for (const id of devices) {
        const grille = scene.workstation.visuals.get(id)!.getObjectByName('FocusDetail')!;
        expect(grille.visible).toBe(id === device);
      }
    }
    scene.dispose();
  });

  it('skips idle GPU redraws and releases the studio and shadow resources', () => {
    const { scene } = fixture();
    scene.update(.1); scene.render(); renderFrame.mockClear();
    for (let i = 0; i < 12; i++) { scene.update(1 / 60); scene.render(); }
    expect(renderFrame).not.toHaveBeenCalled();
    const geometryDisposed = vi.spyOn(scene.workbench.surface.geometry, 'dispose');
    const backdrop = scene.workbench.root.getObjectByName('StudioLightField') as import('three').Mesh;
    const backdropGeometryDisposed = vi.spyOn(backdrop.geometry, 'dispose');
    const backdropMaterialDisposed = vi.spyOn(backdrop.material as import('three').Material, 'dispose');
    const key = scene.workbench.root.children.find(child => child.type === 'DirectionalLight') as import('three').DirectionalLight;
    const shadowDisposed = vi.spyOn(key.shadow, 'dispose');
    scene.dispose();
    expect(geometryDisposed).toHaveBeenCalledOnce(); expect(shadowDisposed).toHaveBeenCalledOnce();
    expect(backdropGeometryDisposed).toHaveBeenCalledOnce(); expect(backdropMaterialDisposed).toHaveBeenCalledOnce();
  });

  it('follows the supplied guide key and preserves observed keys outside the target', () => {
    const { scene } = fixture();
    const keyboard = scene.workstation.visuals.get('keyboard')!;
    const faces = keyboard.getObjectByName('KeyStateFaces') as InstancedMesh;
    const legends = keyboard.getObjectByName('KeyLegends') as InstancedMesh;
    const index = (code: string) => KEY_LAYOUT.findIndex(key => key.code === code);
    const color = new Color(), matrix = new Matrix4();
    const snapshot = { held: new Map([['KeyA', 0]]), tested: new Set(['KeyA', 'KeyB']), last: 'KeyA', holdMs: 0, repeatMs: null };
    scene.keyboard(snapshot, 'NumpadEnter', 'Numpad');
    faces.getMatrixAt(index('NumpadEnter'), matrix); expect(matrix.elements[0]).toBeGreaterThan(0);
    faces.getMatrixAt(index('NumLock'), matrix); expect(matrix.elements[0]).toBe(0);
    faces.getColorAt(index('KeyA'), color); expect(color.getHex()).toBe(PALETTE.ink);
    faces.getColorAt(index('KeyB'), color); expect(color.getHex()).toBe(PALETTE.tested);
    legends.getColorAt(index('KeyC'), color); expect(color.getHex()).toBe(PALETTE.sideDeep);
    scene.keyboard(snapshot, 'NumpadEnter', 'Full size');
    legends.getColorAt(index('KeyC'), color); expect(color.getHex()).toBe(PALETTE.ink);
    scene.keyboard(snapshot);
    faces.getMatrixAt(index('NumpadEnter'), matrix); expect(matrix.elements[0]).toBe(0);
    scene.dispose();
  });

  it('keeps keyboard deep-link arrival timing and state colors independent of lighting', () => {
    const { scene, store, dispatch } = fixture(false, '#keyboard');
    dispatch({ type: 'navigate', device: 'keyboard' }); scene.update(.4);
    expect(store.getState()).toMatchObject({ phase: 'entering' });
    scene.update(.24); expect(store.getState()).toMatchObject({ phase: 'active' });
    const faces = scene.workstation.visuals.get('keyboard')!.getObjectByName('KeyStateFaces') as import('three').InstancedMesh;
    expect((faces.material as import('three').Material).type).toBe('MeshBasicMaterial');
    const color = new Color(), matrix = new Matrix4(), index = KEY_LAYOUT.findIndex(key => key.code === 'KeyA');
    scene.keyboard({ held: new Map([['KeyA', 0]]), tested: new Set(['KeyA']), last: 'KeyA', holdMs: 0, repeatMs: null });
    faces.getColorAt(index, color); expect(color.getHex()).toBe(PALETTE.ink);
    scene.keyboard({ held: new Map(), tested: new Set(['KeyA']), last: 'KeyA', holdMs: 1, repeatMs: null });
    faces.getColorAt(index, color); expect(color.getHex()).toBe(PALETTE.tested);
    scene.keyboard({ held: new Map(), tested: new Set(), last: null, holdMs: null, repeatMs: null });
    faces.getMatrixAt(index, matrix); expect(matrix.elements[0]).toBe(0);
    scene.dispose();
  });
});
