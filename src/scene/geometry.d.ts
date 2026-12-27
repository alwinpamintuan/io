declare module '*.gltf?geometry' {
  export const url: string;
  export const parts: Record<string, [positionOffset: number, floats: number, indexOffset: number, indices: number]>;
}
