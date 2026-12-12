import { icon } from './icons';
import { DEVICES, DEVICE_IDS } from '../app/devices';
import type { DeviceId } from '../app/devices';
import type { SceneStore } from '../app/state';
import type { AppRouter } from '../app/router';

type Decision = 'Checked' | 'Skipped';

export function installGuidedCheck(store: SceneStore, router: AppRouter) {
  const home = document.querySelector<HTMLElement>('.overview-hint')!;
  const steps = document.createElement('section');
  steps.className = 'check-steps';
  steps.ariaLabel = 'Guided check';
  const progress = document.createElement('span');
  const summary = document.createElement('dialog');
  summary.className = 'check-summary';
  summary.ariaLabel = 'Check summary';
  home.after(steps, summary);

  const results = new Map<DeviceId, Decision>();
  let running = false;
  const button = (label: string, action: () => void) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', action);
    return control;
  };
  const start = button('Start guided check', () => {
    results.clear();
    running = true;
    router.navigate(DEVICE_IDS[0]!);
  });
  start.append(icon('arrow-right'));
  home.replaceChildren(start);

  function finish() {
    running = false;
    router.navigate(null);
    const heading = document.createElement('h2');
    heading.textContent = 'Your checklist';
    const list = document.createElement('dl');
    for (const id of DEVICE_IDS) {
      const name = document.createElement('dt'),
        decision = document.createElement('dd');
      name.textContent = DEVICES[id].name;
      decision.textContent = results.get(id) ?? 'Unreviewed';
      list.append(name, decision);
    }
    summary.replaceChildren(
      heading,
      list,
      button('Done', () => summary.close()),
    );
    summary.showModal();
  }

  function record(decision: Decision) {
    const state = store.getState();
    if (!running || state.mode !== 'focus' || state.phase !== 'active') return;
    results.set(state.device, decision);
    const next = DEVICE_IDS.find((id) => !results.has(id));
    if (next) router.navigate(next);
    else finish();
  }

  steps.append(
    progress,
    button('Checked', () => record('Checked')),
    button('Skip', () => record('Skipped')),
    button('End', finish),
  );
  steps.hidden = true;
  const unsubscribe = store.subscribe((state) => {
    if (state.mode === 'overview' || state.phase === 'exiting') running = false;
    steps.hidden = !running || state.mode !== 'focus' || state.phase !== 'active';
    progress.textContent = `${results.size} / ${DEVICE_IDS.length} steps`;
  });
  return () => {
    unsubscribe();
    steps.remove();
    summary.remove();
    start.remove();
  };
}
