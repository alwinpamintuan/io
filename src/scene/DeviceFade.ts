import { Color, Mesh } from 'three';
import type { Group, Material } from 'three';
import { PALETTE, type SurfaceMaterial } from './materials';

const background = { value: new Color(PALETTE.background).convertLinearToSRGB() };
const accent = { value: new Color(PALETTE.accent).convertLinearToSRGB() };

export class DeviceFade {
  private readonly fade = { value: 0 };
  private readonly hover = { value: 0 };
  private readonly finishes = new Map<SurfaceMaterial, SurfaceMaterial>();

  constructor(visual: Group, shared: ReadonlySet<Material>) {
    visual.traverse(object => {
      if (!(object instanceof Mesh)) return;
      if (shared.has(object.material)) object.material = this.finish(object.material);
      else this.bind(object.material);
    });
  }

  private bind(material: Material) {
    material.onBeforeCompile = shader => {
      shader.uniforms.deskFade = this.fade;
      shader.uniforms.deskColor = background;
      shader.uniforms.deviceHover = this.hover;
      shader.uniforms.hoverColor = accent;
      shader.fragmentShader = 'uniform float deskFade, deviceHover; uniform vec3 deskColor, hoverColor;\n' +
        shader.fragmentShader.replace('#include <colorspace_fragment>', `
          #include <colorspace_fragment>
          #if defined(PHONG) || defined(LAMBERT)
            float rim = 1.0 - abs(normal.z);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, hoverColor, deviceHover * (0.13 + 0.45 * rim * rim));
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, deskColor, deskFade);
        `);
    };
  }

  // Shared finishes can also be swapped in by input handlers during a test.
  finish(source: SurfaceMaterial) {
    let material = this.finishes.get(source);
    if (!material) {
      material = source.clone();
      this.bind(material);
      this.finishes.set(source, material);
    }
    return material;
  }

  get amount() { return this.fade.value; }
  set amount(value: number) { this.fade.value = value; }

  updateHover(active: boolean, seconds: number): boolean {
    const target = active ? 1 : 0;
    if (this.hover.value === target) return false;
    const next = target + (this.hover.value - target) * Math.exp(-seconds / .032);
    this.hover.value = Math.abs(next - target) < .01 ? target : next;
    return true;
  }

  dispose() {
    this.finishes.forEach(material => material.dispose());
  }
}
