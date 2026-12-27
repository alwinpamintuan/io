import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { GraphicSolid } from './primitives';
import { CONTROLLER_LEGENDS, type LegendStyle } from '../../app/controllerLegends';

/** Legends are view state; indexes always retain the browser's standard mapping. */
export function createControllerLegends(buttons: Map<number, GraphicSolid>) {
  const geometry = new PlaneGeometry(1, 1);
  // Shoulder labels live on the simultaneous rear silhouette.
  const entries = [...buttons]
    .filter(([index]) => index < 4 || index > 7)
    .map(([index, part]) => {
      const wide = index === 10 || index === 11;
      const canvas = document.createElement('canvas');
      canvas.width = wide ? 256 : 128;
      canvas.height = 128;
      const texture = new CanvasTexture(canvas);
      const material = new MeshBasicMaterial({ map: texture, color: 0xffffff, transparent: true, depthWrite: false });
      const mesh = new Mesh(geometry, material);
      mesh.scale.set(
        wide ? 1.5 : index === 8 || index === 9 || index === 16 ? 0.56 : 0.9,
        wide ? 0.7 : index === 8 || index === 9 || index === 16 ? 0.42 : 0.9,
        1,
      );
      part.mesh.geometry.computeBoundingBox();
      mesh.position.z = part.mesh.geometry.boundingBox!.max.z + 0.012;
      mesh.renderOrder = 3;
      const group = new Group();
      group.name = 'ControlLegend';
      group.add(mesh);
      part.object.add(group);
      return { index, canvas, texture, material, group };
    });
  let mapping: boolean | null = null;
  function setStyle(style: LegendStyle) {
    entries.forEach(({ index, canvas, texture }) => {
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 108px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(CONTROLLER_LEGENDS[style][index]!, canvas.width / 2, 64);
      texture.needsUpdate = true;
    });
  }
  setStyle('Neutral');
  let strength = 0;
  function detail(amount: number) {
    strength = amount;
    entries.forEach(({ group, material }) => {
      group.visible = amount > 0 && mapping !== false;
      material.opacity = amount;
    });
  }
  return {
    setStyle,
    detail,
    mapping(standard: boolean | null) {
      if (mapping === standard) return;
      mapping = standard;
      detail(strength);
    },
    dispose() {
      geometry.dispose();
      entries.forEach(({ texture, material, group }) => {
        group.removeFromParent();
        texture.dispose();
        material.dispose();
      });
    },
  };
}
