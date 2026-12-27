import type { SceneController } from '../scene/SceneController';
import type { GamepadSnapshot } from '../input/GamepadAdapter';
import type { CircleReading } from '../input/StickChecks';
import { CONTROLLER_LEGENDS, type LegendStyle } from '../app/controllerLegends';

const trigger = 'M-26 58H26Q37 58 36 70L31 113Q30 127 16 127H-16Q-30 127-31 113L-36 70Q-37 58-26 58Z';

function shoulder(side: 'L' | 'R') {
  const left = side === 'L';
  return `<g transform="translate(${left ? 87 : 393},0)" data-side="${side}">
    <g class="bumper">
      <path d="M-35 19H35Q46 19 46 32V42Q46 51 36 51H-36Q-46 51-46 42V32Q-46 19-35 19Z"/>
      <text y="43"></text>
    </g>
    <path d="${trigger}"/>
    <clipPath id="trigger-${side}"><path d="${trigger}"/></clipPath>
    <clipPath id="travel-${side}"><rect class="travel" x="-39" width="78" y="127" height="70"/></clipPath>
    <g clip-path="url(#trigger-${side})">
      <text y="99" class="trigger-label"></text>
      <g clip-path="url(#travel-${side})">
        <rect x="-39" y="57" width="78" height="71" fill="var(--accent)"/>
        <text y="99" class="trigger-label filled"></text>
      </g>
    </g>
    <text x="${left ? 76 : -76}" y="82" class="percentage"></text>
  </g>`;
}

// Each reported axis spans the same distance in screen space. Keep diagonals
// intact even for pads that can reach the corners of a square gate.
const travel = 42;
function stick(side: string) {
  const ticks = Array.from(
    { length: 12 },
    (_, i) => `<path transform="rotate(${i * 30})" d="M0 -54V${i % 3 ? -50 : -46}"/>`,
  ).join('');
  return `<svg class="controller-stick" viewBox="-64 -64 128 128" role="img" data-stick="${side}">
    <circle class="stick-shell" r="60"/>
    <g fill="none" stroke="#9ba1ad" stroke-width="1.6">
      ${ticks}
      <path d="M-42 0H42M0 -42V42" stroke-opacity=".5"/>
      <circle r="42" stroke-dasharray="2 4"/>
      <circle r="10.5"/><circle r="4.2"/>
    </g>
    <path class="stick-trace" fill="none" stroke="#167653" stroke-width="4" stroke-linecap="round"/>
    <line class="stick-vector" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
    <g class="stick-cap">
      <circle r="18"/><text y="1"></text>
    </g>
  </svg>`;
}

export class ControllerDiagram {
  readonly element = document.createElement('div');
  private style: LegendStyle = 'Neutral';
  private snapshot: GamepadSnapshot | null = null;
  private readonly shoulders = document.createElement('div');
  private readonly sides;
  private readonly sticks;
  private signature = '';

  constructor() {
    this.element.className = 'controller-diagram';
    this.shoulders.className = 'controller-shoulders';
    this.element.hidden = true;
    this.shoulders.setAttribute('role', 'img');
    this.shoulders.innerHTML = `<svg viewBox="0 0 480 136" fill="none" aria-hidden="true">
      <g stroke="#858c9b" stroke-width="1.65">
        <path d="M140 28V16h-12c-6 0-6-13 1-13h42c7 0 7 13 1 13h-12v12M320 28V16h-12c-6 0-6-13 1-13h42c7 0 7 13 1 13h-12v12" fill="#d9dce4"/>
        <path d="M240 21H123Q112 21 103 16Q92 11 83 11H45Q7 11 5 48L4 69Q3 114 43 117L117 101Q135 97 155 97H325Q345 97 363 101L437 117Q477 114 476 69L475 48Q473 11 435 11H397Q388 11 377 16Q368 21 357 21Z" fill="#fff" fill-opacity=".7"/>
        <rect x="222" y="50" width="36" height="11" rx="5.5" fill="#d9dbe2"/>
      </g>
      ${shoulder('L')}${shoulder('R')}
    </svg>`;
    this.element.innerHTML = stick('left') + stick('right');
    this.element.prepend(this.shoulders);
    this.sticks = Array.from(this.element.querySelectorAll<SVGSVGElement>('.controller-stick'), (svg) => ({
      svg,
      cap: svg.querySelector('.stick-cap')!,
      label: svg.querySelector('text')!,
      line: svg.querySelector('line')!,
      trace: svg.querySelector('.stick-trace')!,
      traced: null as CircleReading | null,
      signature: '',
    }));
    this.sides = Array.from(this.element.querySelectorAll('[data-side]'), (node) => ({
      bumper: node.querySelector('.bumper')!,
      button: node.querySelector('.bumper text')!,
      trigger: node.querySelectorAll('.trigger-label'),
      fill: node.querySelector('.travel')!,
      percentage: node.querySelector('.percentage')!,
    }));
    this.gamepad(null);
  }

  get legendStyle(): LegendStyle { return this.style; }

  // Draw only measured sectors. Preserve gaps and radial overshoot on square gates.
  trace(readings: readonly (CircleReading | null)[] | null) {
    this.sticks.forEach((stick, i) => {
      const reading = readings?.[i] ?? null;
      if (stick.traced === reading) return;
      stick.traced = reading;
      const radii = reading?.radii;
      let path = '';
      radii?.forEach((radius, sector) => {
        if (!radius) return;
        const angle = 2 * Math.PI / radii.length;
        const r = radius * travel;
        for (const edge of [-0.42, 0.42]) {
          const a = (sector + edge) * angle;
          path += (edge < 0 ? 'M' : 'L') + (r * Math.cos(a)).toFixed(1) + ' ' + (r * Math.sin(a)).toFixed(1);
        }
      });
      stick.trace.setAttribute('d', path);
    });
  }

  setStyle(style: LegendStyle) {
    this.style = style;
    this.gamepad(this.snapshot);
  }

  gamepad(snapshot: GamepadSnapshot | null) {
    this.snapshot = snapshot;
    if (!snapshot?.standard) this.trace(null);
    if (snapshot && !snapshot.standard) {
      this.element.hidden = true;
      return;
    }
    const style = this.style;
    const labels = CONTROLLER_LEGENDS[style];
    this.sticks.forEach((stick, i) => {
      const x = snapshot?.axes[i * 2],
        y = snapshot?.axes[i * 2 + 1];
      const down = snapshot?.pressed[10 + i];
      const name = labels[10 + i]!;
      const key = `${name}/${x}/${y}/${down}`;
      if (key === stick.signature) return;
      stick.signature = key;
      const available = x != null && y != null;
      const dx = available ? x * travel : 0,
        dy = available ? y * travel : 0;
      stick.line.setAttribute('x2', String(dx));
      stick.line.setAttribute('y2', String(dy));
      stick.cap.setAttribute('transform', `translate(${dx} ${dy})`);
      stick.cap.classList.toggle('pressed', !!down);
      stick.cap.classList.toggle('moving', dx !== 0 || dy !== 0);
      if (stick.label.textContent !== name) stick.label.textContent = name;
      const axes = available ? `X ${x.toFixed(3)}, Y ${y.toFixed(3)}` : 'axes unavailable';
      stick.svg.ariaLabel = `${name} stick, ${axes}, ${down == null ? 'click unavailable' : down ? 'pressed' : 'released'}`;
    });
    const signature = `${style}/${snapshot?.pressed[4]}/${snapshot?.pressed[5]}/${snapshot?.buttons[6]}/${snapshot?.buttons[7]}`;
    if (this.signature === signature) return;
    this.signature = signature;
    const description = this.sides.map((side, i) => {
      const down = snapshot?.pressed[4 + i];
      const amount = snapshot?.buttons[6 + i];
      const percent = amount == null ? '—' : Math.round(amount * 100) + '%';
      side.bumper.classList.toggle('pressed', !!down);
      if (side.button.textContent !== labels[4 + i]) side.button.textContent = labels[4 + i]!;
      side.trigger.forEach((text) => {
        if (text.textContent !== labels[6 + i]) text.textContent = labels[6 + i]!;
      });
      side.fill.setAttribute('y', String(127 - 70 * (amount ?? 0)));
      if (side.percentage.textContent !== percent) side.percentage.textContent = percent;
      return `${labels[4 + i]} ${down == null ? 'unavailable' : down ? 'pressed' : 'released'}, ${labels[6 + i]} ${percent}`;
    });
    this.shoulders.ariaLabel = description.join(', ');
  }

  place(bounds: ReturnType<SceneController['controllerBounds']> | undefined, opacity: string) {
    if (this.snapshot && !this.snapshot.standard) return;
    const width = Math.min(
      window.innerWidth - 28,
      bounds ? Math.max(214, bounds.width * 0.93) : Math.min(340, window.innerHeight * 0.39),
    );
    const x = bounds?.x ?? window.innerWidth / 2;
    const gap = window.innerHeight < 500 ? 6 : 15;
    const top = bounds ? Math.max(6, bounds.top - (width * 136) / 480 - gap) : window.innerHeight * 0.24;
    this.element.hidden = false;
    this.shoulders.style.width = width + 'px';
    this.shoulders.style.transform = `translate(${Math.round(x - width / 2)}px, ${Math.round(top)}px)`;
    this.element.style.opacity = opacity;
    const layout = bounds?.sticks ?? {
      x,
      y: top + width * 0.42,
      diameter: width * 0.24,
      spacing: width * 0.34,
    };
    this.sticks.forEach(({ svg }, i) => {
      const left = layout.x + (i - 0.5) * layout.spacing - layout.diameter / 2;
      svg.style.width = layout.diameter + 'px';
      svg.style.transform = `translate(${Math.round(left)}px, ${Math.round(layout.y - layout.diameter / 2)}px)`;
    });
  }
}
