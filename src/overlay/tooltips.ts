export function installTooltips(): () => void {
  const tip = document.createElement('div'); tip.id = 'io-control-tooltip'; tip.className = 'control-tooltip';
  tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.append(tip);
  let active: HTMLElement | null = null, suppressed: HTMLElement | null = null;
  let hovering: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hold: ReturnType<typeof setTimeout> | undefined;
  let lastShown = -Infinity;
  const target = (node: EventTarget | null) => node instanceof Element ? node.closest<HTMLElement>('[data-tooltip]') : null;
  const hide = () => {
    clearTimeout(timer); hovering = null; tip.hidden = true;
    if (active) {
      const remaining = (active.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id && id !== tip.id);
      if (remaining.length) active.setAttribute('aria-describedby', remaining.join(' ')); else active.removeAttribute('aria-describedby');
    }
    active = null;
  };
  const show = (element: HTMLElement, instant = false, pointer = false) => {
    hide(); if (!element.isConnected || element.hidden || element.matches('.choice-trigger[aria-expanded=true]')) return;
    active = element; tip.dataset.instant = String(instant); lastShown = performance.now();
    const dock = element.closest('nav');
    if (pointer) hovering = element;
    const label = pointer && dock ? element.querySelector('span') : null;
    const caption = label && !label.getClientRects().length ? label.textContent : null;
    tip.textContent = caption ?? element.dataset.tooltip ?? '';
    if (dock?.ariaDescription && !pointer && element.matches(':focus-visible')) {
      const hint = document.createElement('span');
      hint.className = 'dock-keys';
      hint.textContent = dock.ariaDescription;
      hint.ariaHidden = 'true';
      tip.append(hint);
    }
    tip.classList.toggle('dock-caption', !!caption);
    tip.hidden = false;
    element.setAttribute('aria-describedby', [element.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '));
    const box = element.getBoundingClientRect();
    const center = box.left + box.width / 2;
    const left = Math.max(12, Math.min(innerWidth - tip.offsetWidth - 12, center - tip.offsetWidth / 2));
    tip.style.left = left + 'px';
    let top = dock?.getBoundingClientRect().top ?? box.top;
    if (dock) {
      // The guided action and test panel sit just above the dock on compact screens.
      const panel = document.querySelector<HTMLElement>('.instrument:not([hidden]), [data-view=overview] .overview-hint button');
      const obstacle = panel?.getBoundingClientRect();
      if (obstacle?.height && obstacle.bottom > top - tip.offsetHeight - 8 && obstacle.top < top) {
        top = obstacle.top;
      }
    }
    const above = top > tip.offsetHeight + 18;
    const y = above ? top - tip.offsetHeight - 8 : box.bottom + 8;
    tip.style.transformOrigin = `${center - left}px ${above ? 'bottom' : 'top'}`;
    tip.style.top = Math.max(12, Math.min(innerHeight - tip.offsetHeight - 12, y)) + 'px';
  };
  const dockDelay = (element: HTMLElement) => element.closest('nav') ? 120 : 280;
  const over = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const element = target(event.target); if (!element || element.contains(event.relatedTarget as Node | null) || element === active) return;
    const recent = performance.now() - lastShown < 700;
    hide(); hovering = element;
    if (recent) show(element, true, true); else timer = setTimeout(() => show(element, false, true), dockDelay(element));
  };
  const out = (event: PointerEvent) => {
    if (hovering && hovering === target(event.target) && !hovering.contains(event.relatedTarget as Node | null)) hide();
  };
  const focus = (event: FocusEvent) => { const element = target(event.target); if (element) show(element, true); else hide(); };
  const blur = (event: FocusEvent) => { if (target(event.target)) hide(); };
  const down = (event: PointerEvent) => {
    clearTimeout(hold); suppressed = null; hide();
    const element = target(event.target);
    if (event.pointerType === 'touch' && element) hold = setTimeout(() => { show(element); suppressed = element; }, 500);
  };
  const up = () => { clearTimeout(hold); };
  const interrupt = (event: Event) => {
    up(); hide();
    if (event.type === 'pointercancel') suppressed = null;
  };
  const click = (event: MouseEvent) => {
    if (suppressed && suppressed.contains(event.target as Node)) { event.preventDefault(); event.stopImmediatePropagation(); }
    else hide();
    suppressed = null;
  };
  const menu = (event: Event) => { if (suppressed && suppressed.contains(event.target as Node)) event.preventDefault(); };
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
  const fullscreen = () => {
    const container = document.fullscreenElement ?? document.body;
    const focused = target(document.activeElement);
    hide();
    container.append(tip);
    if (focused && container.contains(focused)) show(focused, true);
  };
  document.addEventListener('pointerover', over); document.addEventListener('pointerout', out);
  document.addEventListener('focusin', focus); document.addEventListener('focusout', blur);
  document.addEventListener('pointerdown', down); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', interrupt);
  document.addEventListener('click', click, true); document.addEventListener('contextmenu', menu);
  document.addEventListener('keydown', key); document.addEventListener('fullscreenchange', fullscreen); window.addEventListener('resize', interrupt);
  return () => {
    hide(); clearTimeout(hold); tip.remove();
    document.removeEventListener('pointerover', over); document.removeEventListener('pointerout', out);
    document.removeEventListener('focusin', focus); document.removeEventListener('focusout', blur);
    document.removeEventListener('pointerdown', down); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', interrupt);
    document.removeEventListener('click', click, true); document.removeEventListener('contextmenu', menu);
    document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fullscreen); window.removeEventListener('resize', interrupt);
  };
}
