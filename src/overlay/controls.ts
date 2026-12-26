import { DEVICES } from '../app/devices';
import type { DeviceId } from '../app/state';
import { icon, explain } from './icons';

const ICONS: Record<string, string> = {
  'Next key': 'keyboard', Reset: 'rotate-ccw', Mirror: 'flip-horizontal', 'Start camera': 'camera', 'Start microphone': 'mic',
  Stop: 'square', pan: 'waves', 'Play 3D': 'play', Haptics: 'waves', left: 'arrow-left', right: 'arrow-right', both: 'volume-2',
  Fullscreen: 'maximize', 'Exit fullscreen': 'minimize', 'Previous pattern': 'arrow-left', 'Next pattern': 'arrow-right',
  'Pause motion': 'pause', 'Resume motion': 'play', Loop: 'rotate-ccw',
};
const PATTERN_SAMPLES: Record<string, string> = {
  white: '#fff', black: '#000', red: '#f00', green: '#0f0', blue: '#00f', gray: '#808080',
  gradient: 'linear-gradient(90deg,black,white)',
  'near-black': 'linear-gradient(90deg,#000 33%,#111 33% 66%,#222 66%)',
  'near-white': 'linear-gradient(90deg,#ddd 33%,#eee 33% 66%,#fff 66%)',
  'color-ramps': 'linear-gradient(90deg,#000,transparent),linear-gradient(#f00 33%,#0f0 33% 66%,#00f 66%)',
  checkerboard: 'repeating-conic-gradient(black 0 25%,white 0 50%) 0 0/8px 8px',
  'horizontal-lines': 'repeating-linear-gradient(black 0 2px,white 2px 4px)',
  'vertical-lines': 'repeating-linear-gradient(90deg,black 0 2px,white 2px 4px)',
};
const PATTERN_ICONS: Record<string, string> = {
  white: 'sun', black: 'moon', gray: 'contrast', red: 'palette', green: 'palette', blue: 'palette',
  gradient: 'contrast', 'near-black': 'moon', 'near-white': 'sun', 'color-ramps': 'palette',
  grid: 'grid-3x3', checkerboard: 'grid-3x3', 'horizontal-lines': 'rows-3', 'vertical-lines': 'columns-3', motion: 'waves', timing: 'timer',
};
export function designDeviceButton(button: HTMLButtonElement, id: DeviceId): void {
  const { name, icon: symbol, hint } = DEVICES[id];
  const caption = document.createElement('span');
  caption.textContent = name;
  button.replaceChildren(icon(symbol), caption); button.ariaLabel = `Test ${id}`;
  button.dataset.device = id;
  explain(button, name + ' \u00b7 ' + hint);
}

export function updateDockSelection(nav: HTMLElement, device: DeviceId | null): void {
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>('button[data-device]')];
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.device === device)));
  let indicator = nav.querySelector<HTMLElement>('.dock-selection');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'dock-selection';
    indicator.ariaHidden = 'true';
    indicator.hidden = true;
    nav.prepend(indicator);
  }
  const selected = buttons.find(button => button.dataset.device === device), first = buttons[0];
  if (!selected || !first) { indicator.hidden = true; return; }
  if (selected.offsetLeft < nav.scrollLeft || selected.offsetLeft + selected.offsetWidth > nav.scrollLeft + nav.clientWidth) {
    nav.scrollLeft = selected.offsetLeft - (nav.clientWidth - selected.offsetWidth) / 2;
  }
  indicator.style.left = `${first.offsetLeft}px`; indicator.style.top = `${selected.offsetTop}px`;
  indicator.style.width = `${selected.offsetWidth}px`; indicator.style.height = `${selected.offsetHeight}px`;
  indicator.style.transform = `translateX(${selected.offsetLeft - first.offsetLeft}px)`;
  // Measure and position before showing so only device-to-device switches slide.
  indicator.hidden = false;
}

export function designButton(button: HTMLButtonElement, label: string, name = label): void {
  button.classList.add('glyph-control'); button.ariaLabel = name; explain(button, name);
  button.replaceChildren(icon(ICONS[label] ?? 'settings-2'));
  if (['Start camera', 'Start microphone', 'Stop', 'Reset', 'Next key'].includes(label)) {
    button.classList.add('labeled-action');
    button.classList.toggle('secondary-action', label === 'Reset');
    button.append(label.startsWith('Start') ? 'Start' : label);
  }
  if (['left','right','both','pan','Play 3D','Loop'].includes(label)) {
    button.classList.add('labeled-channel');
    button.append(label[0]!.toUpperCase() + label.slice(1));
  }
}

interface Choice { root: HTMLDivElement; trigger: HTMLButtonElement; list: HTMLDivElement; signature: string; displayed?: string; patterns: boolean }
const choices = new WeakMap<HTMLSelectElement, Choice>();
let nextId = 0;

export function designChoice(select: HTMLSelectElement, patterns = false): void {
  if (choices.has(select)) return;
  select.classList.add('semantic-choice'); select.tabIndex = -1; select.ariaHidden = 'true';
  const root = document.createElement('div'); root.className = patterns ? 'pattern-rail' : 'inline-choice';
  const list = document.createElement('div'); list.className = patterns ? 'pattern-options' : 'choice-options';
  list.id = `io-choice-${++nextId}`; list.setAttribute('role', patterns ? 'group' : 'listbox'); list.ariaLabel = select.ariaLabel;
  const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'choice-trigger';
  trigger.ariaLabel = select.ariaLabel;
  if (!patterns) { trigger.setAttribute('role', 'combobox'); trigger.setAttribute('aria-haspopup', 'listbox'); }
  trigger.setAttribute('aria-controls', list.id); trigger.setAttribute('aria-expanded', 'false');
  list.hidden = true; root.append(trigger);
  root.append(list); select.after(root); const choice = { root, trigger, list, signature: '', patterns }; choices.set(select, choice);
  const close = (focus = false): void => { list.hidden = true; trigger.setAttribute('aria-expanded', 'false'); if (focus) trigger.focus(); };
  const open = (): void => { list.hidden = false; trigger.setAttribute('aria-expanded', 'true'); (list.querySelector<HTMLButtonElement>('[aria-selected="true"], [aria-pressed="true"]') ?? list.querySelector('button'))?.focus(); };
  trigger.addEventListener('click', () => list.hidden ? open() : close());
  trigger.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); open(); } });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget as Node | null)) close(); });
  list.addEventListener('click', e => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button'); if (!button) return;
    select.value = button.dataset.value!; select.dispatchEvent(new Event('change', { bubbles: true })); syncChoices(select.parentElement!); close(true);
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); close(true); }
    if (!list.contains(e.target as Node) || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault(); const buttons = [...list.querySelectorAll<HTMLButtonElement>('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  });
  syncChoices(select.parentElement!);
}

export function syncChoices(parent: HTMLElement): void {
  parent.querySelectorAll('select').forEach(select => {
    const choice = choices.get(select); if (!choice) return;
    const { root, trigger, list, patterns } = choice; root.hidden = select.hidden;
    trigger.disabled = select.disabled;
    const value = select.selectedOptions[0]?.textContent ?? '—';
    const label = select.ariaLabel ?? 'Choose an option';
    const signature = [...select.options].map(o => `${o.value}:${o.textContent}`).join('|');
    const displayed = JSON.stringify([label, signature, select.value, select.disabled]);
    if (choice.displayed === displayed) return;
    choice.displayed = displayed;
    const direction = { right: 'arrow-right', left: 'arrow-left', up: 'arrow-left', down: 'arrow-right' }[value];
    const name = patterns ? PATTERN_ICONS[select.value] ?? 'monitor' : label === 'Test sound' ? 'headphones' : label.startsWith('Motion speed') ? 'gauge' : label === 'Motion direction' ? direction ?? 'arrow-right' : label === 'Connected controller' ? 'gamepad-2' : 'settings-2';
    const symbol = icon(name); if (label === 'Motion direction' && (value === 'up' || value === 'down')) symbol.style.transform = 'rotate(90deg)';
    const chevron = trigger.lastElementChild ?? icon('chevron-down');
    trigger.replaceChildren(symbol);
    if (label === 'Test sound' || label.startsWith('Motion speed')) { const caption = document.createElement('span'); caption.textContent = value; trigger.append(caption); }
    if (label === 'Controller legend style') trigger.append(value);
    trigger.append(chevron);
    explain(trigger, `${label}: ${value === '—' ? 'No device detected' : value}`);
    if (signature !== choice.signature) {
      choice.signature = signature; list.replaceChildren();
      const groups = new Map<HTMLOptGroupElement, HTMLDivElement>();
      [...select.options].forEach(option => {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.value = option.value;
        button.ariaLabel = patterns ? `${option.value} pattern` : option.textContent;
        button.className = patterns ? 'pattern-glyph' : 'choice-option';
        const sample = PATTERN_SAMPLES[option.value];
        if (patterns && sample) {
          button.classList.add('sample');
          button.style.setProperty('--sample', sample);
        }
        if (patterns) { button.append(icon(PATTERN_ICONS[option.value] ?? 'monitor')); const label = document.createElement('span'); label.textContent = option.value.replaceAll('-', ' '); button.append(label); }
        else { button.textContent = option.textContent; button.setAttribute('role', 'option'); }
        const parent = option.parentElement;
        if (parent instanceof HTMLOptGroupElement) {
          let group = groups.get(parent);
          if (!group) {
            group = document.createElement('div');
            group.setAttribute('role', 'group');
            group.ariaLabel = parent.label;
            const title = document.createElement('span');
            title.textContent = parent.label;
            title.ariaHidden = 'true';
            group.append(title);
            groups.set(parent, group);
            list.append(group);
          }
          group.append(button);
        } else list.append(button);
      });
    }
    list.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
      const active = button.dataset.value === select.value; button.disabled = select.disabled;
      button.setAttribute(patterns ? 'aria-pressed' : 'aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
  });
}
