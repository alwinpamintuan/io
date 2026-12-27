import { icon } from './icons';
import type { DeviceId } from '../app/devices';
import type { SceneStore } from '../app/state';
import type { AppRouter } from '../app/router';
import { GuidedSession, type Decision } from './guidedSession';
import { CheckObservations } from './CheckObservations';
import type { DeviceInputManager } from '../input/DeviceInputManager';
import { showChecklist, showDeviceResult } from './resultViews';
import { textAction } from './controls';

export function installGuidedCheck(store: SceneStore, router: AppRouter, inputs: DeviceInputManager) {
  const observations = new CheckObservations(inputs);
  const session = new GuidedSession(observations);
  const home = document.querySelector<HTMLElement>('.overview-hint')!;
  const steps = document.createElement('section');
  steps.className = 'check-steps';
  steps.ariaLabel = 'Guided check';
  const progress = document.createElement('span');
  const summary = document.createElement('dialog');
  const results = textAction('Results', reviewDevice);
  results.className = 'view-results';
  results.setAttribute('aria-haspopup', 'dialog');
  results.hidden = true;
  let reviewing: DeviceId | null = null;
  let focusStartOnReturn = false;
  summary.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  home.after(steps, results, summary);

  const start = textAction('Start guided check', () => router.navigate(session.begin()));
  start.append(icon('arrow-right'));
  home.replaceChildren(start);

  function closeSummary() {
    summary.close();
    summary.replaceChildren();
    reviewing = null;
  }

  function dismiss() {
    const device = reviewing;
    closeSummary();
    if (device) {
      if (device === 'keyboard') document.getElementById('scene')?.focus({ preventScroll: true });
      else results.focus();
    } else {
      session.end();
      // A quick dismissal can precede the end of the camera transition.
      focusStartOnReturn = store.getState().mode !== 'overview';
      if (!focusStartOnReturn) start.focus();
    }
  }

  function reviewDevice() {
    const id = inputs.activeDevice;
    if (!id || session.running) return;
    reviewing = id;
    const notice = stopMediaForReview(id, inputs);
    showDeviceResult(summary, id, observations.read(id), notice, dismiss);
  }

  function retest(id: DeviceId) {
    session.retest(id);
    closeSummary();
    router.navigate(id);
  }

  function finish() {
    if (session.running) router.navigate(null);
  }

  function record(decision: Decision) {
    const state = store.getState();
    if (!session.running || state.mode !== 'focus' || state.phase !== 'active') return;
    const next = session.record(state.device, decision);
    if (next) router.navigate(next);
    else finish();
  }

  steps.append(
    progress,
    textAction('Checked', () => record('Checked')),
    textAction('Problem', () => record('Problem')),
    textAction('Skip', () => record('Skipped')),
    textAction('End', finish),
  );
  steps.hidden = true;
  const unsubscribe = store.subscribe(state => {
    const active = state.mode === 'focus' && state.phase === 'active' ? state.device : null;
    if (focusStartOnReturn) {
      focusStartOnReturn = false;
      if (state.mode === 'overview') queueMicrotask(() => start.focus());
    }
    if (summary.open && (reviewing || state.mode === 'focus' && state.phase !== 'exiting')) {
      // Browser history may navigate away while a dialog is open.
      if (!reviewing) session.end();
      closeSummary();
    }
    // End, Home and history all pass through this exit before device cleanup.
    if (state.mode === 'focus' && state.phase === 'exiting' && session.running) {
      const revised = session.retesting ? state.device : undefined;
      showChecklist(summary, session.review(), retest, dismiss, revised);
    }
    observations.watch(active);
    results.hidden = !active || session.running;
    steps.hidden = !active || !session.running;
    progress.textContent = session.progress;
  });
  return () => {
    unsubscribe();
    observations.end();
    steps.remove();
    results.remove();
    summary.remove();
    start.remove();
  };
}

// Never leave an active stream or a looping sound behind a modal.
function stopMediaForReview(id: DeviceId, inputs: DeviceInputManager): string {
  if (id === 'camera' || id === 'microphone') {
    const media = inputs[id];
    const { state } = media.snapshot();
    if (state === 'live' || state === 'requesting') {
      media.stop();
      return id === 'camera' ? 'The camera is off. Select Start to reopen the preview.'
        : 'The microphone is off. Select Start to check the input again.';
    }
  }
  if (id === 'audio') {
    const { loading, output } = inputs.audio.snapshot();
    if (output || loading) {
      if (inputs.audio.check.current.phase === 'playing') inputs.audio.check.interrupt();
      else inputs.audio.stopOutput();
      return 'Playback stopped when you opened results.';
    }
  }
  return '';
}
