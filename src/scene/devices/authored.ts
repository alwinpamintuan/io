import { BufferAttribute, BufferGeometry } from 'three';
import source from '../../../assets/devices.gltf?raw';
import { GraphicSolid } from './primitives';
import type { Materials } from './primitives';

// The authoring script packs aligned Float32 positions and Uint16 indices.
const asset = JSON.parse(source) as {
  buffers: { uri: string }[];
  bufferViews: { byteOffset: number }[];
  accessors: { bufferView: number; count: number }[];
  meshes: { name: string; primitives: { attributes: { POSITION: number }; indices: number }[] }[];
};
const bytes = Uint8Array.from(atob(asset.buffers[0]!.uri.split(',')[1]!), c => c.charCodeAt(0));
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
  const primitive = asset.meshes.find(mesh => mesh.name === name)?.primitives[0];
  if (!primitive) throw new Error('Missing authored part: ' + name);
  const pos = asset.accessors[primitive.attributes.POSITION]!;
  const idx = asset.accessors[primitive.indices]!;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(bytes.buffer,
    asset.bufferViews[pos.bufferView]!.byteOffset, pos.count * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes.buffer,
    asset.bufferViews[idx.bufferView]!.byteOffset, idx.count), 1));
  geometry.computeVertexNormals();
  const solid = new GraphicSolid(geometry, materials[flat ? 'paper' : finishes[name] ?? 'paper'], flat);
  solid.object.name = solid.mesh.name = name;
  return solid;
}
