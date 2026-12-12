import { Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { DeviceId } from '../app/state';
import { GraphicLines } from './lines';

const segment = (x: number, y: number, xx: number, yy: number) => [new Vector3(x, y, .025), new Vector3(xx, yy, .025)];

/** Localized desk drafting; never a viewport-wide grid or fabricated activity. */
export class MeasurementField {
  readonly root = new Group();
  private readonly fields = new Map<DeviceId, GraphicLines>();
  constructor(visuals: Map<DeviceId, Object3D>, drivers: Object3D[], mic: Object3D) {
    this.root.name = 'TechnicalSubstrate';
    const attach = (id: DeviceId, parent: Object3D, points: Vector3[]) => {
      const field = new GraphicLines('detail', points);
      field.object.name = `${id}:MeasurementField`;
      field.object.material.transparent = true; field.object.material.opacity = .14;
      parent.add(field.object); this.fields.set(id, field); field.object.visible = false;
      return field;
    };
    const mouse = [...Array.from({ length: 7 }, (_, i) => segment(5 + i * 2, -8, 5 + i * 2, 8)).flat(),
      ...Array.from({ length: 9 }, (_, i) => segment(5, -8 + i * 2, 17, -8 + i * 2)).flat()];
    attach('mouse', visuals.get('mouse')!, mouse);
    attach('keyboard', visuals.get('keyboard')!, [...segment(-23, -8, -20, -8), ...segment(20, -8, 23, -8)]);
    attach('audio', drivers[0]!, [...segment(4, 0, 18, 0), ...[6, 10, 14, 18].flatMap(x => segment(x, -.3, x, .3))]);
    const microphone = attach('microphone', mic, [...segment(0, 0, 21, 0), ...[5, 10, 15, 20].flatMap(x => segment(x, -.25, x, .25))]);
    microphone.object.rotation.x = Math.PI / 2;
  }
  state(device: DeviceId | null, stable: boolean): void {
    this.fields.forEach((field, id) => { field.object.visible = id === device && stable; });
  }
  resize(width: number, height: number): void {
    this.fields.forEach(f => f.resize(width, height));
  }
  dispose(): void { this.fields.forEach(f => { f.object.removeFromParent(); f.dispose(); }); this.root.removeFromParent(); }
}
