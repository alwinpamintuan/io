// Insertion order is the shared dock order, including the 2D fallback.
export const DEVICES = {
  keyboard: {
    name: 'Keyboard',
    icon: 'keyboard',
    hint: 'test keys and combinations',
    prompt: 'Press a key or combination',
  },
  mouse: { name: 'Mouse', icon: 'mouse', hint: 'test buttons, wheel and movement', prompt: 'Move, click or scroll' },
  monitor: {
    name: 'Monitor',
    icon: 'monitor',
    hint: 'inspect pixels, color and motion',
    prompt: 'Choose a test pattern',
  },
  camera: { name: 'Webcam', icon: 'webcam', hint: 'preview your local camera', prompt: 'Start a local preview' },
  controller: {
    name: 'Controller',
    icon: 'gamepad-2',
    hint: 'test buttons and sticks',
    prompt: 'Connect a controller and press a button',
  },
  audio: { name: 'Speakers', icon: 'volume-2', hint: 'test left and right output', prompt: 'Choose a channel' },
  microphone: {
    name: 'Microphone',
    icon: 'mic',
    hint: 'test local input levels',
    prompt: 'Start to check your input level',
  },
} as const;

export type DeviceId = keyof typeof DEVICES;
export const DEVICE_IDS = Object.keys(DEVICES) as DeviceId[];

export function deviceAction(id: DeviceId): string {
  return 'Test ' + DEVICES[id].name.toLowerCase();
}
