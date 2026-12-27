import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

// The authoring script writes one aligned Float32/Uint16 pair per mesh.
export interface Devices {
  buffers: { uri: string }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  accessors: { bufferView: number; count: number }[];
  meshes: { name: string; primitives: { attributes: { POSITION: number }; indices: number }[] }[];
}

function pack(asset: Devices) {
  const bytes = Buffer.from(asset.buffers[0]!.uri.split(',')[1]!, 'base64');
  const parts = Object.fromEntries(asset.meshes.map(({ name, primitives }) => {
    const primitive = primitives[0]!;
    const pos = asset.accessors[primitive.attributes.POSITION]!;
    const idx = asset.accessors[primitive.indices]!;
    const positions = asset.bufferViews[pos.bufferView]!.byteOffset;
    const indices = asset.bufferViews[idx.bufferView]!.byteOffset;
    // Adjacent triangles repeat the same small steps. Uint16 wraps losslessly.
    const values = new Uint16Array(bytes.buffer, bytes.byteOffset + indices, idx.count);
    for (let i = values.length - 1; i > 0; i--) values[i] = values[i]! - values[i - 1]!;
    return [name, [positions, pos.count * 3, indices, idx.count]];
  }));
  return { parts, source: gzipSync(bytes, { level: 9 }) };
}

const devUrl = '/assets/devices.bin';
export function geometryPlugin(): Plugin {
  let binary: Buffer | undefined;
  return {
    name: 'io-geometry',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use(devUrl, (_request, response, next) => {
        if (!binary) return next();
        response.setHeader('Content-Type', 'application/octet-stream');
        response.end(binary);
      });
    },
    async load(id) {
      if (!id.endsWith('/devices.gltf?geometry')) return;
      const { parts, source } = pack(JSON.parse(await readFile(id.split('?')[0]!, 'utf8')));
      let url: string;
      if (this.environment.config.consumer === 'server') {
        // Node tests exercise the same fetch and decoder without a running server.
        url = JSON.stringify('data:application/octet-stream;base64,' + source.toString('base64'));
      } else if (this.environment.config.command === 'build') {
        const ref = this.emitFile({ type: 'asset', name: 'devices.bin', source });
        url = 'import.meta.ROLLDOWN_FILE_URL_' + ref;
      } else {
        binary = source;
        url = JSON.stringify(devUrl);
      }
      return `export const url = ${url}, parts = ${JSON.stringify(parts)};`;
    },
  };
}
