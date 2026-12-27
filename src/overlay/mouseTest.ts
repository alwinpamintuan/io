import { CLICK_TARGET, DRAG_DISTANCE, MOUSE_BUTTONS } from '../input/PointerAdapter';
import type { MouseDiagnostics, PointerAdapter } from '../input/PointerAdapter';
import type { OverlayManager } from './OverlayManager';
import { textAction } from './controls';

function dragResult({ state, distance }: MouseDiagnostics['drag']): string {
  if (state === 'finished') return `Held through ${DRAG_DISTANCE} px`;
  if (state === 'interrupted') return `Released early at ${Math.floor(distance)} px`;
  return '';
}

function clickResult({ count, shortestMs }: MouseDiagnostics['clicks']): string {
  const shortest = shortestMs === null ? '' : `. Shortest gap ${shortestMs} ms`;
  return `${count} press${count === 1 ? '' : 'es'} for ${CLICK_TARGET} planned clicks${shortest}`;
}

export function mouseSummary({ clicks, drag, counts }: MouseDiagnostics): string {
  const results = [
    clicks.state === 'finished' && clickResult(clicks),
    clicks.state === 'running' && 'Click test unfinished',
    dragResult(drag),
    (drag.state === 'dragging' || drag.state === 'ready') && 'Drag test unfinished',
  ].filter(Boolean);
  if (results.length) return results.join('. ') + '.';
  const total = counts.reduce((a, b) => a + b, 0);
  return total ? `${total} button press${total === 1 ? '' : 'es'} detected.` : '';
}

function recent(intervals: readonly number[]): string {
  return intervals.length ? 'Recent gaps  ' + intervals.join('  ') + ' ms' : '';
}

function describe({ clicks, drag }: MouseDiagnostics, mode: 'clicks' | 'drag'): [string, string] {
  if (mode === 'drag') {
    const result = dragResult(drag);
    switch (drag.state) {
      case 'ready': return [`Hold left and drag ${DRAG_DISTANCE} px`, 'Start anywhere on the desk above the controls.'];
      case 'dragging': return [`${Math.floor(drag.distance)} / ${DRAG_DISTANCE} px`, 'Keep moving with the left button held.'];
      case 'finished': return [result, 'You can release the button now.'];
      case 'interrupted': return [result, 'If you were still holding the button, repeat the drag to confirm.'];
      default: return ['Drag cancelled', 'Start a new drag when ready.'];
    }
  }
  if (clicks.state === 'cancelled') return ['Click test cancelled', 'Start a new click test when ready.'];
  const running = clicks.state === 'running';
  const title = running ? `${clicks.count} press${clicks.count === 1 ? '' : 'es'} detected` : clickResult(clicks);
  const hint = running
    ? `Make ${CLICK_TARGET} single left clicks on the desk. Count them yourself, then choose Finish.`
    : clicks.count === CLICK_TARGET
      ? 'Count matches the target. Repeat if unexpected clicks persist.'
      : 'Count differs from the target. Try again with slow clicks on the desk.';
  return [[title, recent(clicks.intervals)].filter(Boolean).join('\n'), hint];
}

export function installMouseTest(overlay: OverlayManager, mouse: PointerAdapter, focus: () => void) {
  let mode: 'clicks' | 'drag' | null = null;
  function showLive() {
    mode = null;
    update(performance.now());
    focus();
  }
  const live = textAction('Live input', showLive);
  const click = textAction('Click test', () => {
    if (mouse.diagnostics().clicks.state === 'running') mouse.finishClicks();
    else {
      mode = 'clicks';
      mouse.startClicks();
    }
    update(performance.now());
  });
  const drag = textAction('Drag test', () => {
    const { state } = mouse.diagnostics().drag;
    if (state === 'ready' || state === 'dragging') {
      mouse.cancelCheck();
      return showLive();
    }
    mode = 'drag';
    mouse.startDrag();
    update(performance.now());
  });
  overlay.controls.append(click, drag, live);
  overlay.button('Reset', () => {
    mouse.reset();
    overlay.mouseButtons(0, mouse.diagnostics().counts);
    showLive();
  }, 'Reset mouse test');

  let sampling = false;
  function update(now: number, changed = true) {
    // A displayed event rate can still expire after the last pointer event.
    if (!changed && !sampling) return;
    const timing = mode ? null : mouse.timing.estimate(now);
    sampling = timing !== null;
    const diagnostics = mouse.diagnostics();
    const { clicks, drag: trial, lastButton, intervals } = diagnostics;
    const clicking = clicks.state === 'running';
    const dragging = trial.state === 'ready' || trial.state === 'dragging';
    const hideLive = !mode || clicking || dragging;
    if (live.hidden !== hideLive) live.hidden = hideLive;
    if (click.disabled !== dragging) click.disabled = dragging;
    if (drag.disabled !== clicking) drag.disabled = clicking;
    const clickLabel = clicking ? 'Finish' : 'Click test';
    const dragLabel = dragging ? 'Cancel' : 'Drag test';
    if (click.textContent !== clickLabel) click.textContent = clickLabel;
    if (drag.textContent !== dragLabel) drag.textContent = dragLabel;

    const { buttons, wheel, extra } = mouse.snapshot();
    const states = MOUSE_BUTTONS.map((name, i) => name + (buttons & (1 << i) ? ' down' : ' up')).join(', ');
    let message: string;
    let readings: string;
    if (mode) {
      [readings, message] = describe(diagnostics, mode);
    } else {
      const units = ['px', 'lines', 'pages'][wheel.mode] ?? 'units';
      const extras = extra?.map(b => ` B${b.index} ${b.down ? 'down' : 'up'}`).join('') ?? '';
      const gaps = lastButton === null ? '' : recent(intervals[lastButton]!);
      readings = [
        `Wheel X ${wheel.x}  Y ${wheel.y} ${units}${extras}`,
        timing ? `Browser events  ${timing.hz} Hz` : 'Move to sample browser events',
        gaps && `${MOUSE_BUTTONS[lastButton!]}  ${gaps}`,
      ].filter(Boolean).join('\n');
      message = 'Click above the controls with a mouse or trackpad. Touchscreen taps don’t count.';
    }
    if (overlay.metrics.textContent !== readings) overlay.metrics.textContent = readings;
    const label = states + '. ' + readings;
    if (overlay.metrics.ariaLabel !== label) overlay.metrics.ariaLabel = label;
    overlay.setMessage(message, true);
    overlay.announce(mode ? readings.split('\n')[0]! : states);
  }
  update(performance.now());
  return { update, get sampling() { return sampling; } };
}
