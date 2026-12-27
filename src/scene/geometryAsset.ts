import { parts, url } from '../../assets/devices.gltf?geometry';

let ready: Promise<void> | undefined;
let buffer: ArrayBuffer;

async function decode(signal?: AbortSignal) {
  const options = signal ? { signal } : {};
  const response = await fetch(url, options);
  if (!response.ok || !response.body) throw new Error('Cannot load device geometry');
  // Each authored mesh ends with Uint16 indices padded to four bytes.
  const meshes = Object.values(parts);
  const end = Math.max(...meshes.map(([, , offset, count]) => offset + count * 2));
  const bytes = new Uint8Array(Math.ceil(end / 4) * 4);
  let written = 0;
  await response.body.pipeThrough(new DecompressionStream('gzip')).pipeTo(new WritableStream({
    write(chunk) {
      if (written + chunk.length > bytes.length) throw new Error('Oversized device geometry');
      bytes.set(chunk, written);
      written += chunk.length;
    },
  }), options);
  if (written !== bytes.length) throw new Error('Incomplete device geometry');

  // Reverse the index deltas once, even for parts used by multiple devices.
  for (const [start, floats, offset, count] of meshes) {
    const positions = new Float32Array(bytes.buffer, start, floats);
    if (!positions.every(Number.isFinite)) throw new Error('Invalid device position');
    const indices = new Uint16Array(bytes.buffer, offset, count);
    let index = 0;
    for (let i = 0; i < count; i++) {
      index = (index + indices[i]!) & 0xffff;
      if (index >= floats / 3) throw new Error('Invalid device index');
      indices[i] = index;
    }
  }
  buffer = bytes.buffer;
}

export function loadGeometry(signal?: AbortSignal): Promise<void> {
  return ready ??= decode(signal).catch(error => {
    ready = undefined;
    throw error;
  });
}

export function partGeometry(name: string) {
  const part = parts[name];
  if (!part) throw new Error('Missing authored part: ' + name);
  if (!buffer) throw new Error('Device geometry is not loaded');
  const [positionOffset, floats, indexOffset, indices] = part;
  return {
    positions: new Float32Array(buffer, positionOffset, floats),
    indices: new Uint16Array(buffer, indexOffset, indices),
  };
}
