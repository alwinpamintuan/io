import { MathUtils, Vector3 } from 'three';
import type { DeviceId } from '../app/state';
import type { CameraPose } from './CameraRig';

interface FocusProfile {
  duration: number;
  offset: [number, number, number];
  minAspect: number;
  fov?: number;
  wideX?: number;
  narrowZ?: number;
}

// The two lateral scopes require the full width of a landscape test area.
export const CONTROLLER_WIDE_ASPECT = 1.5;
const CONTROLLER_FRAME_HEIGHT = 180;

// One profile per physical tester, including room for its diagnostic graphics.
export const FOCUS: Record<DeviceId, FocusProfile> = {
  keyboard: { duration: .48, offset: [1, -36, 54], minAspect: 1.6, fov: 27 },
  mouse: { duration: .42, offset: [-12, -27, 29], minAspect: 1.15, wideX: 2 },
  monitor: { duration: .46, offset: [0, -84, 0], minAspect: 1.25 },
  camera: { duration: .46, offset: [0, -34, 3], minAspect: 1.6, fov: 31, wideX: 7, narrowZ: -7 },
  controller: { duration: .46, offset: [-3.1, -16, 40], minAspect: .76, wideX: 5.1 },
  audio: { duration: .42, offset: [0, -87, 21], minAspect: 1.9, fov: 32 },
  microphone: { duration: .42, offset: [10, -34, 14], minAspect: 1.3, wideX: 3 },
};

export function focusPose(id: DeviceId, target: Vector3, aspect: number, frameHeight: number): CameraPose {
  const profile = FOCUS[id];
  const fov = profile.fov ?? 30;
  const offset = new Vector3(...profile.offset);
  if (aspect < profile.minAspect) offset.multiplyScalar(profile.minAspect / Math.max(.3, aspect));
  const framing = target.clone();
  const narrow = aspect < (id === 'controller' ? CONTROLLER_WIDE_ASPECT : 1.2);
  if (id === 'controller' && narrow) {
    // In portrait the two stick scopes sit between the handles.
    offset.multiplyScalar(1.14);
    framing.y -= .78;
  } else if (id === 'controller' && frameHeight < CONTROLLER_FRAME_HEIGHT) {
    // Keep the controller below the fixed-size shoulder diagram in short landscape views.
    const halfHeight = offset.length() * Math.tan(MathUtils.degToRad(fov / 2));
    framing.y += halfHeight * (CONTROLLER_FRAME_HEIGHT / frameHeight - 1);
  }
  if (narrow) framing.z += profile.narrowZ ?? 0;
  else framing.x += profile.wideX ?? 0;
  return { position: framing.clone().add(offset), target: framing, fov, roll: 0 };
}
