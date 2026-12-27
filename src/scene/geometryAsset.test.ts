import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { parts, url } from '../../assets/devices.gltf?geometry';
import source from '../../assets/devices.gltf?raw';
import type { Devices } from '../../scripts/geometryPlugin';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

it('cancels a stalled response body and allows another load', async () => {
  const { loadGeometry } = await import('./geometryAsset');
  const cancel = vi.fn();
  const body = new ReadableStream({ cancel });
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(body));
  const controller = new AbortController();
  const pending = loadGeometry(controller.signal);
  await vi.waitFor(() => expect(body.locked).toBe(true));
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  await expect(loadGeometry()).resolves.toBeUndefined();
});

it('rejects a truncated gzip stream even when all mesh bytes arrived', async () => {
  const { loadGeometry } = await import('./geometryAsset');
  const compressed = await (await fetch(url)).arrayBuffer();
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(compressed.slice(0, -1)));
  await expect(loadGeometry()).rejects.toThrow();
  await expect(loadGeometry()).resolves.toBeUndefined();
});

it.each([
  ['short', 'Incomplete device geometry'],
  ['long', 'Oversized device geometry'],
  ['position', 'Invalid device position'],
  ['index', 'Invalid device index'],
] as const)('rejects a %s payload before exposing any mesh', async (fault, message) => {
  const { loadGeometry, partGeometry } = await import('./geometryAsset');
  const [name, [position, , index]] = Object.entries(parts).at(-1)!;
  const bytes = gunzipSync(await (await fetch(url)).arrayBuffer());
  let payload = bytes;
  if (fault === 'short') payload = bytes.subarray(0, -1);
  if (fault === 'long') payload = Buffer.concat([bytes, Buffer.alloc(1)]);
  if (fault === 'position') bytes.writeFloatLE(NaN, position);
  if (fault === 'index') bytes.writeUInt16LE(0xffff, index);
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(gzipSync(payload)));
  await expect(loadGeometry()).rejects.toThrow(message);
  expect(() => partGeometry(name)).toThrow('not loaded');
  await expect(loadGeometry()).resolves.toBeUndefined();
});

it('restores the exact authored positions and triangles for every part', async () => {
  const { loadGeometry, partGeometry } = await import('./geometryAsset');
  const asset: Devices = JSON.parse(source);
  const bytes = Buffer.from(asset.buffers[0]!.uri.split(',')[1]!, 'base64');
  function matches(view: Float32Array | Uint16Array, accessor: number) {
    const { bufferView } = asset.accessors[accessor]!;
    const { byteOffset, byteLength } = asset.bufferViews[bufferView]!;
    return Buffer.from(view.buffer, view.byteOffset, view.byteLength)
      .equals(bytes.subarray(byteOffset, byteOffset + byteLength));
  }
  const loading = loadGeometry();
  expect(loadGeometry()).toBe(loading);
  await loading;
  for (const { name, primitives } of asset.meshes) {
    const { positions, indices } = partGeometry(name);
    const primitive = primitives[0]!;
    expect(matches(positions, primitive.attributes.POSITION), name).toBe(true);
    expect(matches(indices, primitive.indices), name).toBe(true);
  }
});
