import { MONITOR_MODES, type MonitorAdapter, type MonitorMode, type MonitorSnapshot } from '../input/MonitorAdapter';
import type { OverlayManager } from './OverlayManager';
import { designButton, syncChoices, textAction } from './controls';
import { monitorReading } from './monitorReadings';

const REFRESH_RATE = 'Refresh rate (Hz)';

export function installMonitorTest(overlay: OverlayManager, monitor: MonitorAdapter) {
  let denied = false;
  let last: MonitorSnapshot | undefined;
  let wasExpanded = false;
  const action = (label: string, fn: () => void) => {
    const button = textAction(label, fn);
    overlay.controls.append(button);
    return button;
  };

  const start = action('Check pixels', () => requestFullscreen(true));
  start.className = 'labeled-action';
  const refresh = action(REFRESH_RATE, () => monitor.setMode('timing'));
  refresh.className = 'refresh-rate';
  const previous = overlay.button('Previous pattern', () => monitor.step(-1));
  const picker = overlay.select('Monitor test pattern', MONITOR_MODES, true);
  picker.options[MONITOR_MODES.indexOf('timing')]!.label = REFRESH_RATE;
  picker.addEventListener('change', () => monitor.setMode(picker.value as MonitorMode));
  const next = overlay.button('Next pattern', () => monitor.step(1));
  const speed = overlay.select('Motion speed in CSS pixels per second', ['60', '180', '360', '720']);
  const direction = overlay.select('Motion direction', ['right', 'left', 'down', 'up']);
  function motion(toggle: boolean) {
    const { paused } = monitor.snapshot();
    monitor.setMotion(Number(speed.value), direction.value as MonitorSnapshot['direction'], toggle ? !paused : paused);
  }
  speed.addEventListener('change', () => motion(false));
  direction.addEventListener('change', () => motion(false));
  const pause = overlay.button('Pause motion', () => motion(true));
  const back = action('Back', () => monitor.back());
  const clear = action('Looks clear', () => monitor.record('clear'));
  clear.className = 'labeled-action';
  const spot = action('Spot seen', () => monitor.record('spot'));
  const end = action('End check', () => monitor.endInspection());
  const hide = action('Hide controls', () => monitor.hideControls());
  const expand = overlay.button('Fullscreen', () => {
    if (monitor.expanded) monitor.leaveFullscreen();
    else void requestFullscreen(false);
  });

  async function requestFullscreen(inspect: boolean) {
    denied = false;
    const request = inspect ? monitor.startInspection() : monitor.fullscreen();
    const { pixels } = monitor.snapshot();
    const ok = await request;
    if (start.isConnected && !ok && monitor.canFullscreen && pixels === monitor.snapshot().pixels) {
      denied = true;
      last = undefined;
      update();
    }
  }

  function update(value?: MonitorSnapshot) {
    if (!value && last && last.mode !== 'timing') return;
    value ??= monitor.snapshot();
    const { mode, pixels, paused } = value;
    const running = pixels.phase === 'running';
    const expanded = monitor.expanded;
    // Canvas-only motion frames never need to rebuild or resync the controls.
    if (last && last.mode === mode && last.pixels === pixels && wasExpanded === expanded &&
        last.paused === paused && last.speed === value.speed && last.direction === value.direction) {
      if (last.repaint !== value.repaint) showReading(value, expanded);
      last = value;
      return;
    }
    if (last && (last.pixels.phase !== pixels.phase || (!running && last.mode !== mode))) denied = false;
    last = value;
    wasExpanded = expanded;
    start.hidden = previous.hidden = next.hidden = picker.hidden = running;
    refresh.hidden = running || mode === 'motion' || (expanded && mode !== 'timing');
    refresh.ariaPressed = String(mode === 'timing');
    back.hidden = clear.hidden = spot.hidden = end.hidden = !running;
    back.disabled = pixels.index === 0;
    clear.ariaPressed = String(pixels.answer === 'clear');
    spot.ariaPressed = String(pixels.answer === 'spot');
    hide.hidden = !expanded || mode === 'timing';
    expand.hidden = !expanded && !monitor.canFullscreen;
    const fullLabel = expanded ? 'Exit fullscreen' : 'Fullscreen';
    if (expand.ariaLabel !== fullLabel) designButton(expand, fullLabel);

    picker.value = mode;
    speed.hidden = direction.hidden = pause.hidden = mode !== 'motion';
    speed.value = String(value.speed);
    direction.value = value.direction;
    const pauseLabel = paused ? 'Resume motion' : 'Pause motion';
    if (pause.ariaLabel !== pauseLabel) designButton(pause, pauseLabel);
    pause.ariaPressed = String(paused);
    syncChoices(overlay.controls);
    showReading(value, expanded);
  }

  function showReading(value: MonitorSnapshot, expanded: boolean) {
    const { text, hint } = monitorReading(value, expanded, monitor.canFullscreen);
    if (overlay.metrics.textContent !== text) overlay.metrics.textContent = text;
    overlay.setMessage(denied && !expanded ? 'Fullscreen didn’t open. Only the preview area is visible.' : hint, true);
    if (value.mode !== 'timing') overlay.announce(text);
  }

  update();
  return update;
}
