import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BufferGeometry, Float32BufferAttribute, CanvasTexture, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, ShaderMaterial } from 'three';
import { KEY_LAYOUT } from '../../input/keyboardLayout';
import { KEY_PROFILE_CODES, type KeyProfile } from '../../input/keyboardCoverage';
import type { KeyboardSnapshot } from '../../input/KeyboardAdapter';
import { PALETTE } from '../materials';

/** Shared instanced keycaps and legend atlas keep full-size keyboard draw calls bounded. */
export function createKeyboardKeys(parent: Group, flat = false) {
  const box = new RoundedBoxGeometry(1, 1, 1, 1, .145);
  // Taper the skirts so key rows have visible depth from the seated view.
  const skirt = box.clone();
  const position = skirt.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const factor = 1 - .16 * (position.getZ(i) + .5);
    position.setXY(i, position.getX(i) * factor, position.getY(i) * factor);
  }
  skirt.computeVertexNormals();
  const FaceMaterial = flat ? MeshBasicMaterial : MeshLambertMaterial;
  const material = new FaceMaterial({ color: 0xffffff });
  const restingSides = new Color(PALETTE.sideLight);
  const focusedSides = new Color(PALETTE.sideDeep);
  const outlineMaterial = new FaceMaterial({ color: PALETTE.sideLight });
  const caps = new InstancedMesh(box, material, KEY_LAYOUT.length);
  const outlines = new InstancedMesh(skirt, outlineMaterial, KEY_LAYOUT.length);
  const legendCanvas = document.createElement('canvas'); legendCanvas.width = 1024; legendCanvas.height = 1024;
  const ctx = legendCanvas.getContext('2d')!;
  ctx.font = '25px monospace'; ctx.fillStyle = '#f4f4f0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  KEY_LAYOUT.forEach((key, i) => ctx.fillText(key.label, i % 16 * 64 + 32, Math.floor(i / 16) * 64 + 32));
  const atlas = new CanvasTexture(legendCanvas);
  const legendGeometry = new PlaneGeometry(1, 1);
  // State colors sit on unlit top faces; the neutral keycaps retain diffuse volume.
  const stateMaterial = new MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const stateFaces = new InstancedMesh(legendGeometry, stateMaterial, KEY_LAYOUT.length);
  stateFaces.name = 'KeyStateFaces';
  const legendMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { atlas: { value: atlas }, detail: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying float cell; varying vec3 tint;
      void main(){ vUv=uv; cell=float(gl_InstanceID); tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D atlas; uniform float detail; varying vec2 vUv; varying float cell; varying vec3 tint;
      void main(){ vec2 tile=vec2(mod(cell,16.0),15.0-floor(cell/16.0));
        float a=texture2D(atlas,(tile+vUv)/16.0).a;
        if(a<0.01) discard; gl_FragColor=vec4(tint,a*detail);
        #include <colorspace_fragment>
      }`,
  });
  const legends = new InstancedMesh(legendGeometry, legendMaterial, KEY_LAYOUT.length);
  legends.name = 'KeyLegends';
  const edgeGeometry = new BufferGeometry();
  const positions: number[] = [];
  for (const [x0,y0,x1,y1] of [[-.5,-.5,.5,-.48],[-.5,.48,.5,.5],[-.5,-.48,-.48,.48],[.48,-.48,.5,.48]]) {
    positions.push(x0!,y0!,0,x1!,y0!,0,x1!,y1!,0,x0!,y0!,0,x1!,y1!,0,x0!,y1!,0);
  }
  edgeGeometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  const edgeMaterial=new MeshBasicMaterial({color:PALETTE.ink});
  const inspectionEdges=new InstancedMesh(edgeGeometry,edgeMaterial,KEY_LAYOUT.length);inspectionEdges.visible=false;
  const group = new Group(); group.name = 'AddressableKeys'; group.add(outlines, caps, stateFaces, legends, inspectionEdges); parent.add(group);
  const matrix = new Matrix4(); const color = new Color();
  const dial = parent.getObjectByName('keyboard.dial');
  let signature = '';
  function update(snapshot: KeyboardSnapshot, nextCode: string | null = null, profile: KeyProfile = 'Full size'): boolean {
    const next = profile + ':' + nextCode + ':' + [...snapshot.held.keys()].join(',') + ':' + [...snapshot.tested].join(',');
    if (signature === next) return false;
    signature = next;
    const target = KEY_PROFILE_CODES[profile];
    let count = 0;
    KEY_LAYOUT.forEach((key, index) => {
      const held = snapshot.held.has(key.code);
      const z = 1.5 + key.y / 14.5 * 0.5 + (held ? .22 : .45);
      matrix.makeScale(key.width, key.depth, .62); matrix.setPosition(key.x, key.y, z);
      outlines.setMatrixAt(index, matrix);
      matrix.makeScale(key.width * .96, key.depth * .96, 0.32); matrix.setPosition(key.x, key.y, z + .29);
      caps.setMatrixAt(index, matrix);
      const modifier = /^(Shift|Control|Alt|Meta|Tab|CapsLock|Backspace)/.test(key.code);
      const tested = snapshot.tested.has(key.code);
      const marked = held || tested || key.code === nextCode;
      const included = target.has(key.code);
      if (included && tested) count++;
      const muted = !included && !marked;
      caps.setColorAt(index, color.set(muted ? PALETTE.sideLight : modifier ? PALETTE.keycap : PALETTE.paper));
      matrix.makeScale(marked ? key.width * .96 : 0, marked ? key.depth * .96 : 0, 1);
      matrix.setPosition(key.x, key.y, z + .457);
      stateFaces.setMatrixAt(index, matrix); stateFaces.setColorAt(index, color.set(held ? PALETTE.ink : tested ? PALETTE.tested : 0xffc342));
      matrix.makeScale(Math.min(2, key.width), 1.45, 1); matrix.setPosition(key.x, key.y, z + .47);
      legends.setMatrixAt(index, matrix); legends.setColorAt(index, color.set(muted ? PALETTE.sideDeep : held ? PALETTE.paper : PALETTE.ink));
    });
    if (dial) dial.rotation.z = (0.5 - count / target.size) * Math.PI * 1.5;
    for (const mesh of [caps, outlines, stateFaces, legends]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.computeBoundingSphere(); }
    return true;
  }
  update({ held: new Map(), tested: new Set(), last: null, holdMs: null, repeatMs: null });
  return { group, update, inspect() {
    group.visible = true; legends.visible = false; stateFaces.visible = false;
    (caps.material as MeshBasicMaterial).color.set(0xffffff);
    (outlines.material as MeshBasicMaterial).color.set(0xffffff);
    inspectionEdges.visible=true;
    KEY_LAYOUT.forEach((_,i) => {
      caps.setColorAt(i,color.set(0xffffff));caps.getMatrixAt(i,matrix);
      matrix.elements[10]=1;matrix.elements[14]!+=.066;inspectionEdges.setMatrixAt(i,matrix);
    });inspectionEdges.instanceMatrix.needsUpdate=true;inspectionEdges.computeBoundingSphere();
    if(caps.instanceColor) caps.instanceColor.needsUpdate = true;
  }, detail(visible: boolean | number) {
    const amount = Number(visible);
    legends.visible = !flat && amount > 0;
    legendMaterial.uniforms.detail!.value = amount;
    outlineMaterial.color.lerpColors(restingSides, focusedSides, amount);
  }, dispose() {
    parent.remove(group); box.dispose(); skirt.dispose(); material.dispose(); outlineMaterial.dispose(); stateMaterial.dispose(); atlas.dispose(); legendGeometry.dispose(); legendMaterial.dispose(); edgeGeometry.dispose();edgeMaterial.dispose();inspectionEdges.dispose();caps.dispose(); outlines.dispose(); stateFaces.dispose(); legends.dispose();
  } };
}
