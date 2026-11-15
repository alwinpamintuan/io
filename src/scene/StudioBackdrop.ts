import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import type { Camera } from 'three';

/** A soft procedural light field in the shared scene; no idle animation loop. */
export function createStudioBackdrop() {
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      aspect: { value: 1 }, offset: { value: new Vector2() },
      pearl: { value: new Color(0xe4e7eb) }, silver: { value: new Color(0xb3bbc5) },
      light: { value: new Color(0xf8f9fa) },
    },
    vertexShader: `varying vec2 point;
      void main() { point = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `varying vec2 point; uniform float aspect; uniform vec2 offset;
      uniform vec3 pearl, silver, light;
      float field(vec2 p, vec2 scale) { return exp(-dot(p * scale, p * scale)); }
      void main() {
        vec2 p = (point - .5) * vec2(aspect, 1.0);
        float fold = sin(p.x * 2.1 + p.y * 1.4 + offset.x * .4) * .10;
        float glow = field(p - vec2(-.5, .3) - offset * .12, vec2(.95, 1.8));
        float shade = field(p - vec2(.75, -.15) - offset * .08, vec2(.85, 1.5));
        float ribbon = field(vec2(p.x + p.y * .5 + fold - .3, p.y - .1), vec2(2.2, .7));
        vec3 color = mix(pearl, silver, shade * .34 + ribbon * .07);
        color = mix(color, light, glow * .72);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const object = new Mesh(geometry, material);
  object.name = 'StudioLightField'; object.renderOrder = -1000; object.frustumCulled = false;
  return {
    object,
    update(camera: Camera, reduced: boolean) {
      material.uniforms.offset!.value.set(reduced ? 0 : camera.position.x / 180, reduced ? 0 : camera.position.z / 300);
    },
    resize(width: number, height: number) { material.uniforms.aspect!.value = width / Math.max(1, height); },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
