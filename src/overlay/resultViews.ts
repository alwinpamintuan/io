import { DEVICES, type DeviceId } from '../app/devices';
import type { DeviceReport } from './deviceReport';
import type { GuidedSession } from './guidedSession';
import { textAction } from './controls';
import { icon } from './icons';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function observation(report: DeviceReport) {
  return element('p', report.observation, 'result-observation');
}

function advice(report: DeviceReport) {
  return element('div', report.advice, 'result-advice');
}

export function showDeviceResult(
  dialog: HTMLDialogElement, id: DeviceId, report: DeviceReport, notice: string, dismiss: () => void,
) {
  const title = DEVICES[id].name + ' results';
  dialog.ariaLabel = title;
  dialog.className = 'check-summary device-result';
  const heading = element('h2', title);
  heading.prepend(icon(DEVICES[id].icon));
  const next = element('section', '', 'result-next');
  next.append(element('h3', 'What to try'), advice(report));
  dialog.replaceChildren(heading, observation(report), next);
  if (notice) dialog.append(element('p', notice, 'result-notice'));
  dialog.append(textAction('Back to test', dismiss));
  dialog.showModal();
}

type Review = ReturnType<GuidedSession['review']>;

export function showChecklist(
  dialog: HTMLDialogElement, rows: Review, retest: (id: DeviceId) => void, dismiss: () => void,
  revised?: DeviceId,
) {
  dialog.className = 'check-summary';
  dialog.ariaLabel = 'Check summary';
  const header = element('header', '');
  header.append(element('h2', 'Your checklist'), textAction('Done', dismiss));
  const totals = element('div', '', 'check-totals');
  for (const decision of ['Checked', 'Problem', 'Skipped', 'Unreviewed']) {
    const count = rows.filter(row => row.decision === decision).length;
    const label = decision === 'Problem' && count !== 1 ? 'Problems' : decision;
    const item = element('span', label);
    item.prepend(element('strong', String(count)));
    totals.append(item);
  }
  const note = element('p', 'Your choices are separate from what the browser observed.', 'result-notice');
  const list = element('ul', '');
  let revisedRow: HTMLLIElement | undefined;
  for (const report of rows) {
    const { id, decision } = report;
    const device = DEVICES[id];
    const row = element('li', '');
    const choice = element('dl', '');
    const name = element('dt', device.name);
    name.prepend(icon(device.icon));
    choice.append(name, element('dd', decision, decision === 'Problem' ? 'reported-problem' : ''));
    const retry = textAction('Retest', () => retest(id));
    retry.ariaLabel = 'Retest ' + device.name;
    if (id === revised) {
      retry.autofocus = true;
      revisedRow = row;
    }
    const help = element('details', '');
    help.open = decision === 'Problem';
    const toggle = element('summary', 'Troubleshoot');
    toggle.ariaLabel = 'Troubleshoot ' + device.name;
    toggle.append(icon('chevron-down'));
    // Only reveal help opened here. Automatically expanded problems must not
    // pull the checklist away from a retested row.
    toggle.addEventListener('click', () => {
      if (!help.open) requestAnimationFrame(() => {
        if (help.open && help.isConnected) help.scrollIntoView({ block: 'nearest' });
      });
    });
    help.append(toggle, advice(report));
    row.append(choice, retry, observation(report), help);
    list.append(row);
  }
  dialog.replaceChildren(header, totals, note, list);
  dialog.showModal();
  revisedRow?.scrollIntoView({ block: 'nearest' });
}
