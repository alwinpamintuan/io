import type { DeviceId, SceneState } from '../app/state';
import { deviceAction, DEVICES, DEVICE_IDS } from '../app/devices';
import type { SceneController } from '../scene/SceneController';
import { icon } from './icons';

export class OverviewField {
  private active: DeviceId | null = null;
  private enabled = true;
  private rightSide = false;
  private readonly label = document.createElement('button');
  private readonly caption = document.createElement('span');
  private interaction?: { enter: (id: DeviceId) => void; leave: () => void; activate: (id: DeviceId) => void };

  constructor(private readonly parent: HTMLElement, private readonly scene: Pick<SceneController, 'overviewBounds'>) {
    this.label.type = 'button';
    this.label.className = 'overview-label';
    this.label.tabIndex = -1;
    this.label.hidden = true;
    this.label.append(this.caption, icon('arrow-right'));
    this.label.addEventListener('pointerenter', () => { if (this.active) this.interaction?.enter(this.active); });
    this.label.addEventListener('pointerleave', () => this.interaction?.leave());
    this.label.addEventListener('click', () => { if (this.active) this.interaction?.activate(this.active); });
    parent.append(this.label);
  }

  setInteraction(value: NonNullable<OverviewField['interaction']>): void { this.interaction = value; }

  state(state: SceneState): void {
    this.enabled = state.mode === 'overview';
    if (!this.enabled) {
      this.active = null;
      this.label.hidden = true;
    }
  }

  hover(id: DeviceId | null, pointerX?: number): void {
    if (!this.enabled && id) return;
    // Speakers share a route but occupy opposite sides of the workstation.
    const right = id === 'audio' && pointerX !== undefined && pointerX > this.parent.clientWidth / 2;
    if (this.active === id && (pointerX === undefined || right === this.rightSide)) return;
    this.rightSide = right;
    this.active = id;
    if (!id) {
      this.label.inert = true;
      return;
    }
    this.label.inert = false;
    this.label.toggleAttribute('data-pointer', pointerX !== undefined);
    this.caption.textContent = DEVICES[id].name;
    this.label.ariaLabel = deviceAction(id);
    this.update();
  }

  update(): void {
    if (!this.active) return;
    const b = this.scene.overviewBounds(this.active);
    this.label.hidden = !b.visible;
    if (!b.visible) return;

    const w = this.label.offsetWidth, h = this.label.offsetHeight;
    const maxX = this.parent.clientWidth - w - 8, maxY = this.parent.clientHeight - h - 8;
    const anchorX = this.active === 'audio' ? (this.rightSide ? b.right : b.left)
      : this.active === 'monitor' ? b.left + (b.right - b.left) * .25
      : (b.left + b.right) / 2;
    const cx = anchorX - w / 2, cy = (b.top + b.bottom - h) / 2;
    const obstacles = [
      ...DEVICE_IDS.map(id => id === this.active ? b : this.scene.overviewBounds(id)).filter(box => box.visible),
      ...Array.from(this.parent.querySelectorAll('.view-header,.site-info,.overview-hint button,.device-navigation'),
        el => el.getBoundingClientRect()),
    ];
    // Diagonal candidates fit the webcam label above the monitor.
    const candidates = obstacles.flatMap(box => [
      [cx, box.top - h - 8], [cx, box.bottom + 8],
      [box.left - w - 8, cy], [box.right + 8, cy],
      [b.left - w - 8, box.top - h - 8], [b.right + 8, box.top - h - 8],
      [b.left - w - 8, box.bottom + 8], [b.right + 8, box.bottom + 8],
    ] as const);
    const position = candidates.map(([x, y]) => ({
      x: Math.max(8, Math.min(maxX, x)), y: Math.max(8, Math.min(maxY, y)),
    })).filter(({x, y}) => obstacles.every(o =>
      x + w <= o.left - 4 || x >= o.right + 4 || y + h <= o.top - 4 || y >= o.bottom + 4
    )).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];

    this.label.hidden = !position;
    if (position) {
      this.label.style.left = position.x + 'px';
      this.label.style.top = position.y + 'px';
      const originX = Math.max(0, Math.min(w, anchorX - position.x));
      const originY = Math.max(0, Math.min(h, cy + h / 2 - position.y));
      this.label.style.transformOrigin = `${originX}px ${originY}px`;
    }
  }

  dispose(): void { this.label.remove(); }
}
