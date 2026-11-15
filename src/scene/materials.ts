import { MeshBasicMaterial, MeshLambertMaterial } from 'three';

export type SurfaceMaterial = MeshBasicMaterial | MeshLambertMaterial;

export const PALETTE = {
  background: 0xe4e7eb,
  paper: 0xf1f2f3,
  screen: 0x242a32,
  ink: 0x30353b,
  secondary: 0x626b76,
  sideLight: 0xdadddf,
  sideDeep: 0xa4aaae,
} as const;

// CSS-pixel widths used by the explicit wide-line system.
export const LINE_WIDTHS = { silhouette: 1.1, construction: 0.5, detail: 0.45 } as const;

export function createMaterials(flat = false) {
  const FaceMaterial = flat ? MeshBasicMaterial : MeshLambertMaterial;
  const face = (color: number): SurfaceMaterial => new FaceMaterial({
    color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  return {
    paper: face(PALETTE.paper),
    white: face(0xffffff),
    ink: new MeshBasicMaterial({ color: PALETTE.ink, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    secondary: face(PALETTE.secondary),
    sideLight: face(PALETTE.sideLight),
    sideDeep: face(PALETTE.sideDeep),
  };
}
