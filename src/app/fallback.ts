import { installGuidedCheck } from '../overlay/guidedCheck';
import { DEVICE_IDS, SceneStore } from './state';
import type { AppRouter } from './router';
import { RenderLoop } from './renderLoop';
import { DeviceInputManager } from '../input/DeviceInputManager';
import type { DeviceScene } from '../input/DeviceInputManager';
import { OverlayManager } from '../overlay/OverlayManager';
import { designDeviceButton, updateDockSelection } from '../overlay/controls';

/** Semantic tester fallback uses the same adapters, permissions, clock and routes. */
export function startFallback(original: HTMLCanvasElement, status: HTMLParagraphElement, router: AppRouter): () => void {
  const canvas = document.createElement('canvas'); canvas.id = 'scene'; canvas.setAttribute('role', 'img'); canvas.ariaLabel = 'Device test surface';
  original.replaceWith(canvas); const app = document.querySelector<HTMLElement>('#app')!;
  app.classList.add('fallback-mode');
  const ctx = canvas.getContext('2d');
  let video: HTMLVideoElement | null = null;
  let pattern: HTMLCanvasElement | null = null;
  const clear = (): void => { if (ctx) { ctx.fillStyle = '#e6e6eb'; ctx.fillRect(0, 0, canvas.width, canvas.height); } };
  const text = (value: string): void => { clear(); if (!ctx) return; ctx.fillStyle = '#202833'; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(value, canvas.width / 2, canvas.height / 2); };
  const scene: DeviceScene & { anchor(): { x: number; y: number; visible: boolean } } = {
    keyboard(value) { text([...value.held.keys()].join(' + ') || value.last || 'Press a key'); },
    pointer(value) { clear(); if (!ctx) return; ctx.strokeStyle = '#4778cd'; ctx.beginPath(); value.trail.forEach((point, i) => { if (i) ctx.lineTo(point.x, point.y); else ctx.moveTo(point.x, point.y); }); ctx.stroke(); },
    monitor(source) { pattern = source; clear(); ctx?.drawImage(source, canvas.width * 0.15, canvas.height * 0.2, canvas.width * 0.7, canvas.height * 0.5); },
    resetMonitor() { pattern = null; clear(); },
    camera() {}, controllerStyle() {},
    gamepad(value) { text(value ? value.id : 'Connect a controller and press a button'); },
    audio() {},
    microphone(value) {
      clear(); if (!ctx || value.state !== 'live') return;
      ctx.strokeStyle = '#202833'; ctx.beginPath();
      value.waveform.forEach((sample, i) => { const x = canvas.width * (0.2 + i / value.waveform.length * 0.6); const y = canvas.height / 2 + sample * 80; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke();
    },
    invalidate() {}, anchor() { return { x: canvas.width * 0.3, y: canvas.height * 0.65, visible: true }; },
  };
  const overlay = new OverlayManager(app, scene); const inputs = new DeviceInputManager(canvas, scene, overlay);
  const store = new SceneStore();
  const removeGuide = installGuidedCheck(store, router);
  const nav = document.createElement('nav'); nav.className = 'fallback-navigation'; nav.ariaLabel = 'Peripheral tests';
  DEVICE_IDS.forEach((id) => {
    const button = document.createElement('button'); button.type = 'button'; designDeviceButton(button, id);
    button.addEventListener('click', () => router.navigate(id)); nav.append(button);
  }); app.append(nav);
  status.classList.remove('sr-only'); status.classList.add('compatibility-message');
  status.textContent = 'The 3D workstation is unavailable. Choose a device to use its accessible test surface.';
  const loop = new RenderLoop(({ nowMs, deltaSeconds }) => {
    inputs.poll(nowMs, deltaSeconds);
    return store.getState().mode === 'focus';
  });
  const unsubscribeState = store.subscribe((state) => {
    if (state.mode === 'focus' && state.phase !== 'active') { store.dispatch({ type: 'transition-completed', revision: state.revision }); return; }
    inputs.setState(state); overlay.update(); loop.wake(); if (state.mode === 'overview') clear();
    app.dataset.view = state.mode === 'overview' ? 'overview' : state.device;
    updateDockSelection(nav, state.mode === 'focus' ? state.device : null);
  });
  const unsubscribeRoute = router.subscribe((device, page) => {
    inputs.setMonitorEntryMode(page.slug === 'refresh-rate-test' ? 'timing' : 'white');
    store.dispatch({ type: 'navigate', device });
  });
  const resize = (): void => {
    const state = store.getState(); updateDockSelection(nav, state.mode === 'focus' ? state.device : null);
    canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight;
    if (pattern) scene.monitor(pattern); else clear();
    overlay.update();
  }; window.addEventListener('resize', resize); resize();
  loop.start();
  const pageHide = (event: PageTransitionEvent): void => { inputs.suspend(); if (!event.persisted) dispose(); };
  const pageShow = (): void => inputs.resume();
  window.addEventListener('pagehide', pageHide); window.addEventListener('pageshow', pageShow);
  function dispose(): void {
    removeGuide();
    loop.stop(); inputs.dispose(); overlay.dispose(); nav.remove(); video?.remove(); unsubscribeRoute(); unsubscribeState();
    app.classList.remove('fallback-mode');
    window.removeEventListener('resize', resize); window.removeEventListener('pagehide', pageHide); window.removeEventListener('pageshow', pageShow);
  }
  return dispose;
}
