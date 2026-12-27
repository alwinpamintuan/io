import { BufferAttribute, BufferGeometry } from 'three';
import { partGeometry } from '../geometryAsset';
import { GraphicSolid } from './primitives';
import type { Materials } from './primitives';

const finishes: Record<string, keyof Materials> = {
  'mouse.shell': 'paper', 'mouse.wheel': 'secondary', 'mouse.wheel_well': 'ink', 'mouse.underside': 'ink',
  'mouse.side_button_1': 'sideDeep', 'mouse.side_button_2': 'sideDeep',
  'controller.bridge': 'sideLight', 'controller.pad_frame': 'secondary', 'controller.mount': 'sideLight',
  'controller.stick_well': 'ink', 'controller.stick': 'secondary', 'controller.menu': 'secondary',
  'controller.dpad_seat': 'sideLight', 'controller.hub': 'secondary', 'controller.home': 'secondary',
  'controller.face_seat': 'sideDeep', 'controller.face_button': 'secondary',
  'controller.dpad': 'secondary', 'controller.trigger': 'secondary', 'controller.shoulder': 'secondary',
  'monitor.display': 'ink', 'monitor.power': 'accent', 'monitor.junction': 'sideDeep',
  'monitor.stem': 'sideLight',
  'keyboard.deck': 'sideLight',
  'keyboard.dial': 'paper', 'keyboard.marker': 'secondary',
  'controller.pad': 'sideLight',
  'webcam.glass': 'graphite', 'webcam.light': 'ink',
  'microphone.light': 'ink', 'microphone.base': 'sideLight', 'microphone.grille': 'secondary',
  'microphone.body': 'sideDeep',
  'webcam.hinge': 'secondary', 'webcam.lens_outer': 'secondary', 'webcam.lens_ring': 'sideDeep',
  'webcam.lens_center': 'ink', 'microphone.collar': 'sideLight',
  'microphone.stem': 'sideLight', 'speaker.base': 'sideLight',
  'speaker.woofer': 'sideDeep', 'speaker.woofer_center': 'graphite', 'speaker.tweeter': 'graphite',
};

export function authoredPart(name: string, materials: Materials, flat: boolean): GraphicSolid {
  const { positions, indices } = partGeometry(name);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const solid = new GraphicSolid(geometry, materials[flat ? 'paper' : finishes[name] ?? 'paper'], flat);
  solid.object.name = solid.mesh.name = name;
  return solid;
}
