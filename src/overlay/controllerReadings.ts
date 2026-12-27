import type { TriggerReading } from '../input/gamepadDiagnostics';
import type { GamepadSnapshot } from '../input/GamepadAdapter';
import type { ControllerRun } from '../input/ControllerRun';
import { CIRCLE_SECTORS, RETURN_TRIALS, type StickMode, type StickResult } from '../input/StickChecks';
import { CONTROLLER_LEGENDS, type LegendStyle } from '../app/controllerLegends';

export const TESTS = {
  live: 'Live input',
  drift: 'Stick drift',
  return: 'Return to center',
  circle: 'Circularity',
  triggers: 'Triggers',
  buttons: 'Buttons',
} as const;
export type ControllerMode = keyof typeof TESTS;

export interface Readout {
  title: string;
  detail: string;
  hint: string;
}

const side = ['L', 'R'];
const fixed = (value: number | null) => value == null ? '—' : value.toFixed(3);
const percent = (value: number) => Math.round(value * 100);
const coverage = (run: ControllerRun) => `${run.inputs.count}/${run.inputs.observed.length} buttons`;

function pair<T>(values: readonly (T | null)[], format: (value: T) => string, divider = '\n'): string {
  return values.map((value, i) => `${side[i]} ${value === null ? '—' : format(value)}`).join(divider);
}

export function controllerSummary(run: ControllerRun): string {
  const parts = [coverage(run)];
  const triggers = run.inputs.triggers;
  if (triggers.some(t => t && t.max > t.min)) {
    parts.push('Trigger ranges ' + pair(triggers, range, ', '));
  }
  for (const mode of ['drift', 'return', 'circle'] as const) {
    const result = run.result(mode);
    if (!result) continue;
    if (result.status !== 'complete') {
      parts.push(TESTS[mode] + (result.status === 'interrupted' ? ' interrupted' : ' incomplete'));
    } else if (result.mode === 'drift') {
      parts.push('Mean offset during drift check ' + pair(result.sticks, s => fixed(s.mean), ', '));
    } else if (result.mode === 'return') {
      parts.push('Return spread ' + pair(result.sticks, s => fixed(s.spread), ', '));
    } else {
      parts.push('Circularity deviation ' + pair(result.sticks, s => deviation(s.error), ', '));
    }
  }
  return parts.join('. ') + '.';
}

export function liveInput(pad: GamepadSnapshot): Readout {
  const title = `${pad.buttons.length} buttons and ${pad.axes.length} axes`;
  if (!pad.standard) return { title, detail: '', hint: 'Generic indexed mapping. Physical button locations are unknown.' };
  const axes = pad.axes.slice(0, 4).map((v, i) => `A${i} ${fixed(v)}`).join('  ');
  const buttons = pad.buttons.slice(0, 17).map((v, i) => v > 0 ? `B${i} ${v.toFixed(2)}` : '').filter(Boolean);
  const offsets = [0, 2].map(i => {
    const x = pad.axes[i], y = pad.axes[i + 1];
    return x == null || y == null ? '—' : fixed(Math.hypot(x, y));
  });
  const detail = [axes, buttons.join('  ') || '—', `Stick offset  L ${offsets[0]}  R ${offsets[1]}`].join('\n');
  return { title, detail, hint: '' };
}

export function buttonCoverage(run: ControllerRun, pad: GamepadSnapshot, style: LegendStyle): Readout {
  const labels = pad.standard ? CONTROLLER_LEGENDS[style] : [];
  const missing: string[] = [];
  run.inputs.observed.forEach((seen, i) => {
    if (!seen) missing.push(labels[i] ?? 'B' + i);
  });
  return {
    title: coverage(run) + ' detected',
    detail: missing.length ? 'Untested  ' + missing.join('  ') : '',
    hint: !pad.buttons.length ? 'No buttons reported.' : missing.length
      ? 'Press each remaining button. Some system buttons may be reserved.'
      : 'All reported buttons registered a press.',
  };
}

function range(t: TriggerReading) {
  return `${percent(t.min)}–${percent(t.max)}%`;
}

export function triggerTravel(run: ControllerRun): Readout {
  const triggers = run.inputs.triggers;
  const detail = pair(triggers, t => {
    const next = t.phase === 'pull' ? 'pull' : 'release';
    return `${range(t)}  ${t.cycles} cycle${t.cycles === 1 ? '' : 's'}  ${next}`;
  });
  return {
    title: 'Trigger travel',
    detail,
    hint: triggers.some(Boolean) ? 'Release, squeeze fully, then release again. Each cycle goes from ≤5% to ≥95% and back.'
      : 'This controller reports no standard trigger values.',
  };
}

export const instructions: Record<ControllerMode, string> = {
  live: 'Open Live input to check stick drift, return to center, circularity, triggers or buttons.',
  drift: 'Take your thumbs off both sticks. Keep them still for three seconds.',
  return: 'Push each stick out, let go and wait for it to settle. Repeat in three directions.',
  circle: 'Rotate each stick slowly around the outer edge. Fill every gap in the rings.',
  triggers: 'Check how far each trigger travels as you squeeze and release it.',
  buttons: 'Press each button to see which ones still need a check.',
};

function deviation(error: number | null): string {
  return error === null ? '—' : (error * 100).toFixed(1) + '%';
}

export function stickReadout(mode: StickMode, result: StickResult | undefined): Readout {
  const hint = instructions[mode];
  if (!result) return { title: TESTS[mode], detail: '', hint };
  if (result.status === 'interrupted') {
    return { title: 'Sampling interrupted', detail: '', hint: 'Keep this tab active and retry with the controller connected.' };
  }
  const running = result.status === 'running';
  const status = result.status === 'partial' ? 'Partial   ' : '';
  if (result.mode === 'drift') {
    return {
      title: running ? `Hands off for ${result.secondsLeft} s` : status + 'Mean offset, range and jitter',
      detail: pair(result.sticks, s => `${fixed(s.mean)}  ${fixed(s.min)}–${fixed(s.max)}  ${fixed(s.jitter)}`),
      hint: running ? hint : 'Zero is centered. Repeat after moving the sticks to see whether the offset persists.',
    };
  }
  if (result.mode === 'return') {
    const phases = { deflect: 'push out', release: 'let go', settle: 'wait', done: 'done' };
    return {
      title: status + (running ? 'Release each stick' : 'Last offset and spread'),
      detail: pair(result.sticks, s => {
        const count = `${s.count}/${RETURN_TRIALS}`;
        return running ? `${count}  ${phases[s.phase]}` : `${count}  ${fixed(s.last)}  ${fixed(s.spread)}`;
      }),
      hint: running ? hint : 'Spread is the largest gap between settled positions. Repeat to compare.',
    };
  }
  return {
    title: status + 'Sectors and radial deviation',
    detail: pair(result.sticks, s => `${s.covered}/${CIRCLE_SECTORS}  ${deviation(s.error)}`),
    hint: running ? hint : result.status === 'partial' ? 'Deviation needs a full circle on that stick. Retry to fill every sector.'
      : 'Deviation compares the outer path with a unit circle. Stick gates vary by design.',
  };
}
