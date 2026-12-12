import { Group, Mesh, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { SurfaceMaterial } from '../materials';
import type { createMaterials } from '../materials';

export type Materials = ReturnType<typeof createMaterials>;

// Counterclockwise when viewed from above.
export function roundedRing(width: number, depth: number, radius: number, z: number): Vector3[] {
  const ring: Vector3[] = [];
  for (let corner = 0; corner < 4; corner += 1) {
    const angle = corner * Math.PI / 2;
    const x = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - radius);
    const y = (corner < 2 ? 1 : -1) * (depth / 2 - radius);
    for (let segment = 0; segment <= 3; segment += 1) {
      const t = angle + segment * Math.PI / 6;
      ring.push(new Vector3(x + radius * Math.cos(t), y + radius * Math.sin(t), z));
    }
  }
  return ring;
}

export class GraphicSolid {
  readonly object = new Group();
  readonly mesh: Mesh<BufferGeometry, SurfaceMaterial>;
  constructor(geometry: BufferGeometry, material: SurfaceMaterial, flat: boolean) {
    this.mesh = new Mesh(geometry, material);
    this.mesh.castShadow = !flat;
    this.object.add(this.mesh);
  }
  dispose(): void { this.mesh.geometry.dispose(); }
}
