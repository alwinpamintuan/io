import { deviceAction, DEVICES, DEVICE_IDS, type DeviceId } from '../app/devices';
import type { AppRouter } from '../app/router';
import { explain, icon } from './icons';
import { nextOption } from './optionNavigation';

/** Focus previews a device. Only activation changes the route or starts a tester. */
export function installDeviceDock(
  surface: HTMLCanvasElement, router: AppRouter, preview?: (id: DeviceId | null) => void,
) {
  const nav = document.createElement('nav');
  nav.className = preview ? 'device-navigation' : 'fallback-navigation';
  nav.ariaLabel = 'Peripheral tests';
  nav.ariaDescription = 'Arrow keys to choose, Enter to open';
  const indicator = document.createElement('span');
  indicator.className = 'dock-selection';
  indicator.ariaHidden = 'true';
  indicator.hidden = true;
  nav.append(indicator);
  let selected: HTMLButtonElement | undefined;

  const buttons = DEVICE_IDS.map(id => {
    const { name, icon: symbol, hint } = DEVICES[id];
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.device = id;
    button.ariaLabel = deviceAction(id);
    const caption = document.createElement('span');
    caption.textContent = name;
    button.append(icon(symbol), caption);
    explain(button, name + '. ' + hint.charAt(0).toUpperCase() + hint.slice(1) + '.');
    button.addEventListener('click', () => {
      if (button === selected) surface.focus({ preventScroll: true });
      router.navigate(id);
    });
    button.addEventListener('focus', () => {
      tabStop(button);
      keepVisible(button);
      preview?.(id);
    });
    button.addEventListener('blur', () => preview?.(null));
    nav.append(button);
    return button;
  });
  surface.parentElement!.append(nav);

  function tabStop(target: HTMLButtonElement) {
    for (const button of buttons) button.tabIndex = button === target ? 0 : -1;
  }

  function keepVisible(button: HTMLButtonElement) {
    const left = button.offsetLeft - nav.scrollLeft;
    if (left < 4 || left + button.offsetWidth > nav.clientWidth - 4) {
      nav.scrollLeft = button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2;
    }
  }

  nav.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return;
    const next = nextOption(buttons, event.target, event.key);
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
  });
  nav.addEventListener('focusout', event => {
    if (!nav.contains(event.relatedTarget as Node | null)) tabStop(selected ?? buttons[0]!);
  });

  function layout() {
    const focused = buttons.find(button => button === document.activeElement);
    const target = focused ?? selected;
    if (target) keepVisible(target);
    if (!selected) { indicator.hidden = true; return; }
    const origin = buttons[0]!.offsetLeft;
    indicator.style.left = origin + 'px';
    indicator.style.top = selected.offsetTop + 'px';
    indicator.style.width = selected.offsetWidth + 'px';
    indicator.style.height = selected.offsetHeight + 'px';
    indicator.style.transform = `translateX(${selected.offsetLeft - origin}px)`;
    indicator.hidden = false;
  }

  function select(id: DeviceId | null) {
    selected = buttons.find(button => button.dataset.device === id);
    for (const button of buttons) button.ariaPressed = String(button === selected);
    tabStop(selected ?? buttons[0]!);
    layout();
  }

  select(null);
  return { select, layout, dispose: () => nav.remove() };
}
