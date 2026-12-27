import { icon, explain } from './icons';
import { ChoiceSearch, nextOption } from './optionNavigation';

const ICONS: Record<string, string> = {
  'Next key': 'keyboard', Reset: 'rotate-ccw', Mirror: 'flip-horizontal', 'Start camera': 'camera', 'Retry camera': 'rotate-ccw', 'Start microphone': 'mic',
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
export function textAction(label: string, action: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

export function designButton(button: HTMLButtonElement, label: string, name = label): void {
  button.classList.add('glyph-control'); button.ariaLabel = name; explain(button, name);
  button.replaceChildren(icon(ICONS[label] ?? 'settings-2'));
  if (['Start camera', 'Retry camera', 'Start microphone', 'Stop', 'Reset', 'Next key'].includes(label)) {
    button.classList.add('labeled-action');
    button.classList.toggle('secondary-action', label === 'Reset');
    button.append(label === 'Retry camera' ? 'Retry' : label.startsWith('Start') ? 'Start' : label);
  }
  if (['left','right','both','pan','Play 3D','Loop'].includes(label)) {
    button.classList.add('labeled-channel');
    button.append(label[0]!.toUpperCase() + label.slice(1));
  }
}

interface Choice {
  root: HTMLDivElement; trigger: HTMLButtonElement; list: HTMLDivElement;
  signature: string; displayed?: string; patterns: boolean; close(focus?: boolean): void;
}
const choices = new WeakMap<HTMLSelectElement, Choice>();
let nextId = 0;

/** Keep an open picker clear of the current header, even when guided controls wrap. */
export function fitOpenChoice(parent: HTMLElement): void {
  const list = parent.querySelector<HTMLElement>('.choice-trigger[aria-expanded=true] + div');
  if (!list) return;
  list.style.translate = '';
  const bounds = list.getBoundingClientRect();
  const offset = Math.max(8 - bounds.left, Math.min(0, innerWidth - 8 - bounds.right));
  const header = document.fullscreenElement ? [] :
    document.querySelectorAll('.view-header, .site-info summary, .view-results:not([hidden]), .check-steps:not([hidden])');
  let top = 0;
  for (const element of header) {
    const rect = element.getBoundingClientRect();
    if (rect.top >= bounds.bottom) continue;
    if (rect.right > bounds.left + offset && rect.left < bounds.right + offset) top = Math.max(top, rect.bottom);
  }
  list.style.translate = offset + 'px';
  // Leave at least one complete option visible on a short landscape screen.
  const minimum = list.classList.contains('pattern-options') ? 76 : 56;
  list.style.maxHeight = Math.max(minimum, Math.min(360, bounds.bottom - top - 8)) + 'px';
  const focused = document.activeElement;
  if (focused && list.contains(focused)) focused.scrollIntoView({ block: 'nearest' });
}

export function designChoice(select: HTMLSelectElement, patterns = false): void {
  if (choices.has(select)) return;
  select.classList.add('semantic-choice'); select.tabIndex = -1; select.ariaHidden = 'true';
  const root = document.createElement('div'); root.className = patterns ? 'pattern-rail' : 'inline-choice';
  if (select.ariaLabel === 'Controller test') root.classList.add('controller-picker');
  const list = document.createElement('div'); list.className = patterns ? 'pattern-options' : 'choice-options';
  list.id = `io-choice-${++nextId}`; list.setAttribute('role', patterns ? 'group' : 'listbox'); list.ariaLabel = select.ariaLabel;
  const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'choice-trigger';
  trigger.ariaLabel = select.ariaLabel;
  if (!patterns) { trigger.setAttribute('role', 'combobox'); trigger.setAttribute('aria-haspopup', 'listbox'); }
  trigger.setAttribute('aria-controls', list.id); trigger.setAttribute('aria-expanded', 'false');
  list.hidden = true; root.append(trigger);
  root.append(list); select.after(root);
  const search = new ChoiceSearch();
  const options = () => [...list.querySelectorAll<HTMLButtonElement>('button:enabled')];
  let tabStop = trigger;
  function moveTabStop(button: HTMLButtonElement) {
    tabStop.tabIndex = -1;
    tabStop = button;
    tabStop.tabIndex = 0;
  }
  function close(focus = false) {
    search.reset();
    moveTabStop(trigger);
    if (focus) trigger.focus();
    trigger.setAttribute('aria-expanded', 'false');
    list.hidden = true;
  }
  function open() {
    const buttons = options();
    const selected = buttons.find(button => button.matches('[aria-selected=true], [aria-pressed=true]'));
    if (!buttons.length || trigger.disabled || root.hidden) return;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    fitOpenChoice(root);
    (selected ?? buttons[0])?.focus();
  }
  choices.set(select, { root, trigger, list, signature: '', patterns, close });
  trigger.addEventListener('click', () => list.hidden ? open() : close());
  // Move the sole tab stop with focus. Native Tab in either direction leaves the picker.
  list.addEventListener('focusin', e => {
    if (e.target instanceof HTMLButtonElement) moveTabStop(e.target);
  });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget as Node | null)) close(); });
  list.addEventListener('click', e => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button:enabled');
    if (!button || list.hidden) return;
    select.selectedIndex = Number(button.dataset.index);
    close(true);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    if (select.parentElement) syncChoices(select.parentElement);
  });
  root.addEventListener('keydown', e => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); close(true); return; }
    const typing = e.key.length === 1 && e.key !== ' ';
    if (!typing && !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    if (list.hidden) {
      open();
      if (e.key.startsWith('Arrow')) return;
    }
    const buttons = options();
    const current = document.activeElement;
    if (!(current instanceof HTMLButtonElement) || !list.contains(current)) return;
    if (typing) {
      const labels = buttons.map(button => button.ariaLabel ?? '');
      buttons[search.find(labels, buttons.indexOf(current), e.key, e.timeStamp)]?.focus();
    } else {
      search.reset();
      nextOption(buttons, current, e.key)?.focus();
    }
  });
  syncChoices(select.parentElement!);
}

export function syncChoices(parent: HTMLElement): void {
  parent.querySelectorAll('select').forEach(select => {
    const choice = choices.get(select); if (!choice) return;
    const { root, trigger, list, patterns } = choice; root.hidden = select.hidden;
    const options = [...select.options].filter(option => !option.hidden && !option.closest('optgroup')?.hidden);
    const disabled = select.disabled || !options.some(option => option.matches(':enabled'));
    const value = select.selectedOptions[0]?.label ?? '—';
    const label = select.ariaLabel ?? 'Choose an option';
    const signature = JSON.stringify(options.map(o => [
      o.index, o.value, o.label, o.matches(':disabled'), o.closest('optgroup')?.label,
    ]));
    if (!list.hidden && (disabled || root.hidden || signature !== choice.signature)) {
      choice.close(!disabled && !root.hidden);
    }
    const displayed = JSON.stringify([label, signature, select.selectedIndex, value, disabled]);
    if (choice.displayed === displayed) return;
    choice.displayed = displayed;
    trigger.disabled = disabled;
    trigger.ariaLabel = list.ariaLabel = label;
    trigger.ariaDescription = select.selectedIndex === -1 ? 'No selection' : `Current value: ${value}`;
    const direction = { right: 'arrow-right', left: 'arrow-left', up: 'arrow-left', down: 'arrow-right' }[value];
    const name = patterns ? PATTERN_ICONS[select.value] ?? 'monitor' : label === 'Keyboard layout' || label === 'Test key' ? 'keyboard' : label === 'Test sound' ? 'headphones' : label.startsWith('Motion speed') ? 'gauge' : label === 'Motion direction' ? direction ?? 'arrow-right' : label === 'Connected controller' ? 'gamepad-2' : 'settings-2';
    const symbol = icon(name); if (label === 'Motion direction' && (value === 'up' || value === 'down')) symbol.style.transform = 'rotate(90deg)';
    const chevron = trigger.lastElementChild ?? icon('chevron-down');
    const mediaInput = label === 'Camera input' || label === 'Microphone input';
    trigger.replaceChildren(mediaInput ? 'Input' : symbol);
    if (mediaInput || label === 'Keyboard layout' || label === 'Test sound' || label === 'Controller test' || label.startsWith('Motion speed')) {
      const caption = document.createElement('span');
      caption.textContent = value;
      trigger.append(caption);
    }
    if (label === 'Controller legend style') trigger.append(value);
    if (label === 'Test key') trigger.append('Choose from layout');
    trigger.append(chevron);
    if (label !== 'Controller test' && label !== 'Test key') explain(trigger, `${label}: ${value === '—' ? 'No device detected' : value}`);
    if (signature !== choice.signature) {
      choice.signature = signature; list.replaceChildren();
      const groups = new Map<HTMLOptGroupElement, HTMLDivElement>();
      options.forEach(option => {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.value = option.value;
        button.dataset.index = String(option.index);
        button.disabled = option.matches(':disabled');
        button.tabIndex = -1;
        button.ariaLabel = patterns ? `${option.label} pattern` : option.label;
        button.className = patterns ? 'pattern-glyph' : 'choice-option';
        const sample = PATTERN_SAMPLES[option.value];
        if (patterns && sample) {
          button.classList.add('sample');
          button.style.setProperty('--sample', sample);
        }
        if (patterns) { button.append(icon(PATTERN_ICONS[option.value] ?? 'monitor')); const label = document.createElement('span'); label.textContent = option.label.replaceAll('-', ' '); button.append(label); }
        else { button.textContent = option.label; button.setAttribute('role', 'option'); }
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
      const active = Number(button.dataset.index) === select.selectedIndex;
      button.setAttribute(patterns ? 'aria-pressed' : 'aria-selected', String(active));
    });
  });
}
