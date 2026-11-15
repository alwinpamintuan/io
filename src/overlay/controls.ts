import type { DeviceId } from '../app/state';
import { icon, explain } from './icons';

const ICONS: Record<string, string> = {
  Reset: 'rotate-ccw', Mirror: 'flip-horizontal', 'Start camera': 'camera', 'Start microphone': 'mic',
  Stop: 'square', 'Stop tone': 'square', Haptics: 'waves', left: 'headphones', right: 'headphones', both: 'volume-2',
  Fullscreen: 'maximize', 'Exit fullscreen': 'minimize', 'Previous pattern': 'arrow-left', 'Next pattern': 'arrow-right',
  'Pause motion': 'pause', 'Resume motion': 'play',
};
const PATTERN_ICONS: Record<string, string> = {
  white: 'sun', black: 'moon', gray: 'contrast', red: 'palette', green: 'palette', blue: 'palette',
  gradient: 'contrast', 'near-black': 'moon', 'near-white': 'sun', 'color-ramps': 'palette',
  grid: 'grid-3x3', checkerboard: 'grid-3x3', 'horizontal-lines': 'rows-3', 'vertical-lines': 'columns-3', motion: 'waves', timing: 'timer',
};
const DEVICE_ICONS: Record<DeviceId, string> = { keyboard: 'keyboard', mouse: 'mouse', monitor: 'monitor', camera: 'webcam', controller: 'gamepad-2', audio: 'volume-2', microphone: 'mic' };
const DEVICE_HINTS: Record<DeviceId, string> = {
  keyboard: 'Keyboard · test keys and combinations', mouse: 'Mouse · test buttons, wheel and movement',
  monitor: 'Monitor · inspect pixels, color and motion', camera: 'Webcam · preview your local camera',
  controller: 'Controller · test buttons and sticks', audio: 'Speakers · test left and right output', microphone: 'Microphone · test local input levels',
};
export function designDeviceButton(button: HTMLButtonElement, id: DeviceId): void {
  button.replaceChildren(icon(DEVICE_ICONS[id])); button.ariaLabel = `Test ${id}`;
  button.dataset.device = id;
  explain(button, DEVICE_HINTS[id]);
}

export function updateDockSelection(nav: HTMLElement, device: DeviceId | null): void {
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>('button[data-device]')];
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.device === device)));
  let indicator = nav.querySelector<HTMLElement>('.dock-selection');
  if (!indicator) { indicator = document.createElement('span'); indicator.className = 'dock-selection'; indicator.ariaHidden = 'true'; nav.prepend(indicator); }
  const selected = buttons.find(button => button.dataset.device === device), first = buttons[0];
  indicator.style.opacity = selected ? '1' : '0';
  if (!selected || !first) return;
  indicator.style.left = `${first.offsetLeft}px`; indicator.style.top = `${selected.offsetTop}px`;
  indicator.style.width = `${selected.offsetWidth}px`; indicator.style.height = `${selected.offsetHeight}px`;
  indicator.style.transform = `translateX(${selected.offsetLeft - first.offsetLeft}px)`;
}

export function designButton(button: HTMLButtonElement, label: string, name = label): void {
  button.classList.add('glyph-control'); button.ariaLabel = name; explain(button, name);
  button.replaceChildren(icon(ICONS[label] ?? 'settings-2'));
  if (label === 'left' || label === 'right') {
    const side = document.createElement('span'); side.className = 'channel-indicator'; side.ariaHidden = 'true'; side.textContent = label === 'left' ? 'L' : 'R'; button.append(side);
  }
}

interface Choice { root: HTMLDivElement; trigger: HTMLButtonElement; list: HTMLDivElement; signature: string; patterns: boolean }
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
    const direction = { right: 'arrow-right', left: 'arrow-left', up: 'arrow-left', down: 'arrow-right' }[value];
    const name = patterns ? PATTERN_ICONS[select.value] ?? 'monitor' : label === 'Tone frequency' ? 'audio-lines' : label.startsWith('Motion speed') ? 'gauge' : label === 'Motion direction' ? direction ?? 'arrow-right' : label === 'Connected controller' ? 'gamepad-2' : 'settings-2';
    const symbol = icon(name); if (label === 'Motion direction' && (value === 'up' || value === 'down')) symbol.style.transform = 'rotate(90deg)';
    trigger.replaceChildren(symbol);
    if (label === 'Tone frequency' || label.startsWith('Motion speed')) { const number = document.createElement('span'); number.textContent = label === 'Tone frequency' ? `${value} Hz` : value; trigger.append(number); }
    trigger.append(icon('chevron-down'));
    explain(trigger, `${label}: ${value === '—' ? 'No device detected' : value}`);
    const signature = [...select.options].map(o => `${o.value}:${o.textContent}`).join('|');
    if (signature !== choice.signature) {
      choice.signature = signature; list.replaceChildren();
      [...select.options].forEach(option => {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.value = option.value;
        button.ariaLabel = patterns ? `${option.value} pattern` : option.textContent;
        button.className = patterns ? 'pattern-glyph' : 'choice-option';
        if (patterns) { button.append(icon(PATTERN_ICONS[option.value] ?? 'monitor')); const label = document.createElement('span'); label.textContent = option.value.replaceAll('-', ' '); button.append(label); }
        else { button.textContent = option.textContent; button.setAttribute('role', 'option'); }
        list.append(button);
      });
    }
    list.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
      const active = button.dataset.value === select.value; button.disabled = select.disabled;
      button.setAttribute(patterns ? 'aria-pressed' : 'aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
  });
}
