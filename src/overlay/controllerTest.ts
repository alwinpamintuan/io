import { hasStickAxes } from '../input/StickChecks';
import { DEVICES } from '../app/devices';
import type { GamepadAdapter } from '../input/GamepadAdapter';
import { ERROR_TEXT } from '../input/MediaCapture';
import { LEGEND_STYLES, type LegendStyle } from '../app/controllerLegends';
import type { OverlayManager } from './OverlayManager';
import { syncChoices, textAction } from './controls';
import {
  TESTS, buttonCoverage, instructions, liveInput, stickReadout, triggerTravel, type ControllerMode, type Readout,
} from './controllerReadings';

export function installControllerTest(
  overlay: OverlayManager,
  controller: GamepadAdapter,
  setStyle: (style: LegendStyle) => void,
) {
  const picker = overlay.select('Controller test', []);
  const action = textAction('Start', () => {
    const run = controller.run;
    if (!controller.snapshot()) return;
    if (mode === 'buttons') controller.resetButtons();
    else if (mode === 'triggers') controller.resetTriggers();
    else if (mode !== 'live') {
      if (finishing) run.finish();
      else run.start(mode);
    }
    update();
  });
  action.className = 'labeled-action';
  overlay.controls.append(action);

  const legends = overlay.select('Controller legend style', LEGEND_STYLES);
  legends.value = overlay.controllerDiagram.legendStyle;
  legends.addEventListener('change', () => {
    const style = legends.value as LegendStyle;
    setStyle(style);
    overlay.controllerDiagram.setStyle(style);
    update();
  });
  const devices = overlay.select('Connected controller', []);
  devices.addEventListener('change', () => {
    controller.select(Number(devices.value));
    syncChoices(overlay.controls);
  });
  const haptics = overlay.button('Haptics', async () => {
    const run = controller.run;
    const ok = await controller.vibrate();
    if (haptics.isConnected && run === controller.run) {
      overlay.announce(ok ? 'Haptic pulse sent.' : 'Haptics are unavailable for this controller.');
    }
  }, 'Send a brief haptic pulse');

  let mode: ControllerMode = 'live';
  let finishing = false;
  let standard: boolean | undefined;
  let lastAnnouncement = '';
  picker.addEventListener('change', () => {
    if (mode === picker.value) return;
    controller.run.finish();
    mode = picker.value as ControllerMode;
    overlay.metrics.parentElement!.scrollTop = 0;
    update();
  });

  function update(now?: number, changed = true) {
    const pad = controller.snapshot();
    const run = controller.run;
    const pads = controller.available();
    const listChanged = pads.length !== devices.length || pads.some((p, i) =>
      devices.options[i]?.value !== String(p.index) || devices.options[i]?.text !== p.id);
    const selectionChanged = pad && devices.value !== String(pad.index);
    const mappingChanged = standard !== (pad?.standard ?? true);
    if (listChanged) {
      devices.replaceChildren(...pads.map(p => new Option(p.id, String(p.index))));
    }
    if (pad && (listChanged || selectionChanged)) devices.value = String(pad.index);
    // Extra controllers can appear without changing the selected pad's snapshot.
    if (!changed && !finishing && !listChanged && !selectionChanged) return;
    if (haptics.hidden !== !pad?.haptics) haptics.hidden = !pad?.haptics;
    if (mappingChanged) {
      standard = pad?.standard ?? true;
      legends.hidden = !standard;
      if (!standard && mode !== 'buttons') mode = 'live';
      const options = Object.entries(TESTS).filter(([key]) => standard || key === 'buttons' || key === 'live');
      picker.replaceChildren(...options.map(([key, label]) => new Option(label, key)));
      picker.value = mode;
    }
    if (now === undefined || mappingChanged || listChanged || selectionChanged) {
      devices.hidden = pads.length < 2;
      syncChoices(overlay.controls);
    }

    let reading: Readout;
    let label = '';
    let disabled = !pad;
    let announcement = '';
    const stickMode = mode === 'drift' || mode === 'return' || mode === 'circle' ? mode : null;
    const result = stickMode ? run.result(stickMode) : undefined;
    finishing = result?.status === 'running';
    overlay.controllerDiagram.trace(result?.mode === 'circle' ? result.sticks : null);
    if (!pad) {
      const disconnected = controller.connection === 'disconnected';
      reading = {
        title: disconnected ? 'Previously exposed controller disconnected' : DEVICES.controller.prompt,
        detail: '',
        hint: controller.error ? ERROR_TEXT[controller.error] : disconnected ? DEVICES.controller.prompt : instructions[mode],
      };
    } else if (mode === 'live') {
      reading = liveInput(pad);
      announcement = `Controller connected. ${pad.pressed.filter(Boolean).length} buttons held.`;
    } else if (mode === 'buttons' || mode === 'triggers') {
      label = 'Reset';
      reading = mode === 'buttons' ? buttonCoverage(run, pad, overlay.controllerDiagram.legendStyle) : triggerTravel(run);
      announcement = mode === 'buttons' ? reading.title : reading.detail;
    } else {
      const available = hasStickAxes(pad.axes);
      disabled = !available;
      label = finishing ? 'Finish' : result ? 'Retry' : 'Start';
      reading = stickReadout(mode, result);
      if (!available) reading.hint = 'No complete stick axis pair is available on this controller.';
      if (result?.status === 'running') {
        announcement = result.mode === 'return' ? reading.detail : TESTS[mode] + ' started.';
      } else if (result) announcement = reading.title + '. ' + reading.detail;
    }

    if (action.hidden !== !label) action.hidden = !label;
    if (action.disabled !== disabled) action.disabled = disabled;
    if (action.textContent !== label) action.textContent = label;
    const text = reading.title + (reading.detail ? '\n' + reading.detail : '');
    if (overlay.metrics.textContent !== text) overlay.metrics.textContent = text;
    overlay.setMessage(reading.hint, !!reading.hint);
    announcement ||= reading.title;
    if (announcement !== lastAnnouncement) overlay.announce(announcement);
    lastAnnouncement = announcement;
  }
  update();
  return update;
}
