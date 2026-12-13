import { HemisphereLight, DirectionalLight, Group, Mesh, PlaneGeometry, ShadowMaterial, PCFShadowMap } from 'three';
import type { Camera, WebGLRenderer } from 'three';
import { createStudioBackdrop } from './StudioBackdrop';

/** One grounded studio surface, outside device picking and diagnostic bounds. */
export function createWorkbench(renderer: WebGLRenderer, inspection = false, noShadow = false) {
  const root = new Group(); root.name = 'Workbench';
  const backdrop = createStudioBackdrop(); backdrop.object.visible = !inspection;
  const geometry = new PlaneGeometry(2000, 2000);
  const material = new ShadowMaterial({ color: 0x3b3841, opacity: .25, depthWrite: false });
  const restingOpacity = material.opacity;
  const surface = new Mesh(geometry, material); surface.name = 'SupportSurface';
  surface.receiveShadow = !inspection && !noShadow; surface.visible = !inspection && !noShadow;
  const fill = new HemisphereLight(0xfffefd, 0xadacb2, 1.83);
  fill.position.set(0, 0, 1);
  const key = new DirectionalLight(0xffffff, 1.63);
  key.position.set(-56, -74, 100);
  key.target.position.set(0, -8, 0);
  key.castShadow = !inspection && !noShadow;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -80, right: 80, top: 70, bottom: -70, near: 1, far: 220 });
  key.shadow.camera.up.set(0, 0, 1);
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.15;
  key.shadow.radius = 14;
  key.shadow.intensity = 0.4;
  renderer.shadowMap.enabled = key.castShadow;
  renderer.shadowMap.type = PCFShadowMap;
  root.add(backdrop.object, surface, fill, key, key.target);
  return {
    root, surface,
    fadeShadow(amount: number) { material.opacity = restingOpacity * (1 - amount); },
    update(camera: Camera, reduced = false) { backdrop.update(camera, reduced); },
    resize(width: number, height: number) { backdrop.resize(width, height); },
    dispose() {
      geometry.dispose(); material.dispose(); backdrop.dispose();
      key.dispose(); root.clear();
    },
  };
}
