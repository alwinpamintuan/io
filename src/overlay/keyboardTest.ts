import type { KeyboardAdapter, KeyboardSnapshot } from '../input/KeyboardAdapter';
import { KEY_PROFILES, KEY_PROFILE_CODES, keyboardCoverage } from '../input/keyboardCoverage';
import type { SceneController } from '../scene/SceneController';
import type { OverlayManager } from './OverlayManager';
import { syncChoices, textAction } from './controls';
import { liveKeys, pressReadout } from './keyboardReadings';

const modes = ['Coverage', 'Press count', 'Simultaneous'] as const;
type Mode = typeof modes[number];

export function installKeyboardTest(
  overlay: OverlayManager, keyboard: KeyboardAdapter, scene: Pick<SceneController, 'keyboard'>,
  surface: HTMLElement,
) {
  const { controls, metrics, coverage } = overlay;
  let mode: Mode = 'Coverage';
  let guiding = false;
  let previousPhase = '';
  let value = keyboard.snapshot();
  let profile = keyboard.profile;
  let target = keyboardCoverage(profile, value.tested);
  let pending = [...target.remaining];
  const focus = () => surface.focus({ preventScroll: true });

  const picker = document.createElement('div');
  picker.className = 'keyboard-modes';
  const tabs = modes.map(name => textAction(name, () => selectMode(name)));
  picker.append(...tabs);
  controls.append(picker);

  const layout = overlay.select('Keyboard layout', KEY_PROFILES);
  layout.value = profile;
  layout.addEventListener('change', () => {
    keyboard.setProfile(KEY_PROFILES[layout.selectedIndex]!);
    // Return to the test surface after the shared choice menu closes.
    queueMicrotask(focus);
  });
  const guide = overlay.button('Next key', () => {
    guiding = !guiding;
    update(value, true);
    focus();
  }, 'Highlight next key');
  const skip = textAction('Skip key', () => {
    if (pending.length > 1) pending.push(pending.shift()!);
    update(value, true);
    focus();
  });
  skip.className = 'keyboard-skip';
  controls.append(skip);
  const reset = overlay.button('Reset', () => {
    guiding = false;
    pending = [...target.remaining];
    previousPhase = '';
    keyboard.reset();
    focus();
  }, 'Reset keyboard test');
  const useNext = textAction('', () => {
    keyboard.startPressCheck(pending[0]);
    focus();
  });
  const finish = textAction('Finish', () => {
    keyboard.finishPressCheck();
    retry.focus({ preventScroll: true });
  });
  finish.className = 'labeled-action keyboard-action';
  const retry = textAction('Try again', () => {
    keyboard.startPressCheck();
    focus();
  });
  const resetPeak = textAction('Reset peak', () => {
    keyboard.restartPeak();
    focus();
  });
  retry.className = resetPeak.className = 'keyboard-action';
  controls.append(useNext, finish, retry, resetPeak);

  // Build the long position list only when the user starts a press check.
  let keyPicker: HTMLSelectElement | undefined;
  function showKeyPicker(visible: boolean) {
    if (visible && !keyPicker) {
      keyPicker = overlay.select('Test key', [...KEY_PROFILE_CODES[profile]]);
      keyPicker.addEventListener('change', () => {
        keyboard.startPressCheck(keyPicker!.value);
        queueMicrotask(focus);
      });
    }
    if (!keyPicker) return;
    if (visible) {
      if (keyPicker.options.length !== target.total) {
        keyPicker.replaceChildren(...Array.from(KEY_PROFILE_CODES[profile], code => new Option(code, code)));
      }
      keyPicker.selectedIndex = -1;
    }
    keyPicker.hidden = !visible;
  }

  function selectMode(next: Mode) {
    if (mode !== next) {
      mode = next;
      if (mode === 'Press count') keyboard.startPressCheck();
      else if (['selecting', 'counting'].includes(keyboard.pressCheck.phase)) keyboard.cancelPressCheck();
      else update(value, true);
    }
    focus();
  }

  function readout(now: number): [string, string] {
    if (mode === 'Press count') return pressReadout(keyboard.pressCheck, value);
    const held = value.held.size + ' held';
    const live = liveKeys(value, now);
    if (mode === 'Simultaneous') {
      return [`${held}   Peak ${keyboard.peak}\n${value.held.size ? live : 'Hold several keys together'}`,
        'Try a combination you use. Peak is the most keys the browser saw held together.'];
    }
    const total = `${target.count}/${target.total} ${profile}`;
    const status = `${value.tested.size} detected   ${held}   ${total}`;
    const next = guiding && pending.length ? '\nNext   ' + pending[0] : '';
    const hint = !pending.length ? 'All target keys detected. Reset to start over.'
      : guiding ? 'Skip key moves the suggestion to the end without counting it.'
      : 'Choose your layout and press each physical key. Some shortcuts may be reserved.';
    return [status + '\n' + live + next, hint];
  }

  let focused = false;
  function render(now: number) {
    focused = document.activeElement === surface;
    const [reading, hint] = readout(now);
    if (metrics.textContent !== reading) metrics.textContent = reading;
    const needsFocus = !focused && (mode !== 'Press count' || ['counting', 'selecting'].includes(keyboard.pressCheck.phase));
    overlay.setMessage(needsFocus ? 'Select the active test again or click the keyboard to resume.' : hint, true);
  }

  function syncControls() {
    const checking = mode === 'Press count';
    const showingCoverage = mode === 'Coverage';
    const { phase, code } = keyboard.pressCheck;
    const selecting = checking && phase === 'selecting' && !code;
    tabs.forEach((tab, i) => tab.ariaPressed = String(modes[i] === mode));
    layout.hidden = !showingCoverage;
    guide.hidden = reset.hidden = coverage.hidden = !showingCoverage;
    guide.ariaPressed = String(guiding);
    guide.disabled = !pending.length;
    skip.hidden = !showingCoverage || !guiding || pending.length < 2;
    resetPeak.hidden = mode !== 'Simultaneous';
    useNext.hidden = !selecting || !guiding || !pending.length;
    if (!useNext.hidden) useNext.textContent = 'Use ' + pending[0];
    finish.hidden = !checking || phase !== 'counting';
    retry.hidden = !checking || (phase !== 'complete' && phase !== 'interrupted');
    showKeyPicker(selecting);
    syncChoices(controls);
  }

  function update(snapshot: KeyboardSnapshot, controlsChanged = false) {
    const changed = profile !== keyboard.profile || value.tested.size !== snapshot.tested.size;
    if (changed) {
      target = keyboardCoverage(keyboard.profile, snapshot.tested);
      // Keep skipped keys at the back, but never give them credit.
      pending = profile !== keyboard.profile || !snapshot.tested.size
        ? [...target.remaining] : pending.filter(code => !snapshot.tested.has(code));
      profile = keyboard.profile;
    }
    value = snapshot;
    const next = guiding && mode === 'Coverage' ? pending[0] ?? null : null;
    scene.keyboard(value, next, profile);
    const check = keyboard.pressCheck;
    const phase = check.phase === 'selecting' && check.code ? 'releasing' : check.phase;
    if (changed || !previousPhase) {
      coverage.max = target.total;
      coverage.value = target.count;
      coverage.ariaLabel = profile + ' keys detected';
    }
    if (phase !== previousPhase || controlsChanged || guide.disabled !== !pending.length ||
      skip.hidden !== (!next || pending.length < 2)) syncControls();
    previousPhase = phase;
    render(performance.now());
    const summary = mode === 'Press count' ? metrics.textContent : `${target.count} of ${target.total} detected. ${value.held.size} held.`;
    overlay.announce(summary + (next ? ' Next ' + next : mode === 'Simultaneous' ? ' Peak ' + keyboard.peak : ''));
  }

  update(value, true);
  return {
    update,
    get timingHold() { return value.held.size === 1 && mode !== 'Press count'; },
    tick(now: number) {
      if (focused !== (document.activeElement === surface) || this.timingHold) render(now);
    },
  };
}
