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
  let captureTab = false;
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
  const capture = textAction('Capture Tab', () => {
    setCapture(!captureTab);
    focus();
  });
  controls.append(capture);

  function setCapture(enabled: boolean) {
    if (captureTab === enabled) return;
    captureTab = enabled;
    capture.textContent = enabled ? 'Release Tab' : 'Capture Tab';
    capture.classList.toggle('labeled-action', enabled);
    render(performance.now());
  }

  // Runs only on the test surface, before the adapter observes the key on window.
  // A Tab press check owns Tab from the selection press through the last release.
  function handleNavigation(event: KeyboardEvent) {
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const tab = event.key === 'Tab';
    if (!tab && event.key !== 'Escape') return;
    const { phase, code } = keyboard.pressCheck;
    const countingTab = (phase === 'selecting' || phase === 'counting') && code === 'Tab';
    if (tab) {
      if (captureTab || countingTab || (phase === 'selecting' && !code)) event.preventDefault();
    } else if (captureTab || countingTab) {
      event.preventDefault();
      event.stopPropagation();
      setCapture(false);
      const exit = countingTab ? finish : capture;
      (exit.hidden ? tabs[modes.indexOf(mode)]! : exit).focus({ preventScroll: true });
    }
  }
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
      setCapture(false);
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
    const instruction = captureTab ? 'Tab stays in the test. Press Esc to release it.' : hint;
    overlay.setMessage(needsFocus ? 'Select the active test again or click the keyboard to resume.' : instruction, true);
  }

  function syncControls() {
    const checking = mode === 'Press count';
    const showingCoverage = mode === 'Coverage';
    const { phase, code } = keyboard.pressCheck;
    const selecting = checking && phase === 'selecting' && !code;
    tabs.forEach((tab, i) => tab.ariaPressed = String(modes[i] === mode));
    layout.hidden = !showingCoverage;
    capture.hidden = checking;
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
    handleNavigation,
    releaseTab: () => setCapture(false),
    get timingHold() { return value.held.size === 1 && mode !== 'Press count'; },
    tick(now: number) {
      if (focused !== (document.activeElement === surface) || this.timingHold) render(now);
    },
  };
}
