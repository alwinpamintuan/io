import { MeshBasicMaterial, MeshPhongMaterial } from 'three';

export type SurfaceMaterial = MeshBasicMaterial | MeshPhongMaterial;

export const PALETTE = {
  background: 0xe6e6eb,
  paper: 0xfffcf9,
  accent: 0x4778cd,
  tested: 0x8ed6b7,
  screen: 0x242930,
  ink: 0x202833,
  secondary: 0x43454a,
  keycap: 0xf4f1ec,
  sideLight: 0xdddcd9,
  sideDeep: 0xaaa9a8,
} as const;

// CSS-pixel widths used by the explicit wide-line system.
export const LINE_WIDTHS = { silhouette: 1.1, construction: 0.5, detail: 0.45 } as const;

export function createMaterials(flat = false) {
  const FaceMaterial = flat ? MeshBasicMaterial : MeshPhongMaterial;
  const face = (color: number): SurfaceMaterial => new FaceMaterial({
    color, ...(!flat && { specular: 0x1b1917, shininess: 9 }), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  return {
    graphite: flat ? face(PALETTE.secondary) : new MeshPhongMaterial({
      color: 0x3e4044, specular: 0x353538, shininess: 12,
    }),
    accent: face(PALETTE.accent),
    paper: face(PALETTE.paper),
    white: face(0xffffff),
    ink: new MeshBasicMaterial({ color: PALETTE.ink, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    secondary: face(PALETTE.secondary),
    sideLight: face(PALETTE.sideLight),
    sideDeep: face(PALETTE.sideDeep),
  };
}
