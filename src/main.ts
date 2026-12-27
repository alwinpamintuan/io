import { installGuidedCheck } from './overlay/guidedCheck';
import { detectCapabilities, observeReducedMotion } from './app/capabilities';
import { RenderLoop } from './app/renderLoop';
import { AppRouter } from './app/router';
import { connectSeo } from './seo/client';
import { SceneStore } from './app/state';
import type { DeviceId, SceneAction } from './app/state';
import type { SceneController } from './scene/SceneController';
import { loadGeometry } from './scene/geometryAsset';
import { DeviceInputManager } from './input/DeviceInputManager';
import { OverlayManager } from './overlay/OverlayManager';
import { createMotionDebug } from './app/debugPanel';
import { startFallback } from './app/fallback';
import { installDeviceDock } from './overlay/deviceDock';
import { icon, explain } from './overlay/icons';
import { installTooltips } from './overlay/tooltips';

const router = new AppRouter(window);

const forceReducedMotion = import.meta.env.DEV && new URLSearchParams(location.search).has('debugReducedMotion');

// Acquire the actual drawing context once. API exposure alone does not guarantee a usable GPU.
async function loadScene(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<SceneController | null> {
  if (!detectCapabilities().webgl2Api || typeof DecompressionStream === 'undefined') return null;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('debugFallback')) return null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!context) return null;
    // A dynamic import cannot be cancelled. Only construct a renderer if both
    // assets arrive in time, even when the script finishes after the fallback.
    const loaded = await Promise.race([
      Promise.all([import('./scene/SceneController'), loadGeometry(signal)]),
      new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 10_000); }),
    ]);
    if (!loaded || signal.aborted || context.isContextLost()) return null;
    const [{ SceneController }] = loaded;
    const reducedMotion = forceReducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return new SceneController(canvas, reducedMotion, context);
  } catch (error) {
    if (!signal.aborted) console.warn('Using the accessible test surface because the workstation could not load.', error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function startWorkstation(
  canvas: HTMLCanvasElement, status: HTMLParagraphElement, scene: SceneController, restartIn2D: () => void,
): () => void {
  const store = new SceneStore();
  const dispatch = (action: SceneAction): void => store.dispatch(action);
  const overlay = new OverlayManager(document.querySelector<HTMLElement>('#app')!, scene);
  const inputs = new DeviceInputManager(canvas, scene, overlay);
  const removeGuide = installGuidedCheck(store, router, inputs);
  let focused: DeviceId | null = null;
  let dismissal: ReturnType<typeof setTimeout> | undefined;
  const reveal = (id: DeviceId | null, pointerX?: number): void => {
    clearTimeout(dismissal);
    dismissal = undefined;
    scene.setOverviewHover(id ?? focused, pointerX === undefined && focused !== null);
    overlay.overviewField?.hover(id ?? focused, pointerX);
  };
  const dismiss = (): void => { dismissal ??= setTimeout(() => reveal(null), 120); };
  overlay.overviewField?.setInteraction({ enter: reveal, leave: dismiss, activate: id => router.navigate(id) });
  const dock = installDeviceDock(canvas, router, id => {
    focused = id;
    if (id) reveal(id);
    else dismiss();
  });
  const pointerMove = (event: PointerEvent): void => {
    if (inputs.activeDevice === 'audio') {
      canvas.classList.toggle('device-hover', inputs.canPlaySpeaker && !!scene.speakerChannel(event.offsetX, event.offsetY));
      return;
    }
    if (store.getState().mode !== 'overview') return;
    const rect = canvas.getBoundingClientRect();
    const hit = scene.pick(event.clientX - rect.left, event.clientY - rect.top);
    if (event.pointerType !== 'touch') { if (hit) reveal(hit, event.clientX - rect.left); else dismiss(); }
    canvas.classList.toggle('device-hover', Boolean(hit));
  };
  let pendingChannel: 'left' | 'right' | null = null;
  const pointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') canvas.classList.add('pointer-pressed');
    pendingChannel = null;
    if (event.button !== 0) return;
    if (inputs.activeDevice === 'audio') {
      pendingChannel = inputs.canPlaySpeaker ? scene.speakerChannel(event.offsetX, event.offsetY) : null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const hit = scene.pick(event.clientX - rect.left, event.clientY - rect.top);
    if (hit) router.navigate(hit);
  };
  const playSpeaker = (event: MouseEvent): void => {
    const channel = scene.speakerChannel(event.offsetX, event.offsetY);
    if (channel && channel === pendingChannel) inputs.playChannel(channel);
    pendingChannel = null;
  };
  canvas.addEventListener('click', playSpeaker);
  const pointerUp = (): void => canvas.classList.remove('pointer-pressed');
  const pointerLeave = (): void => { dismiss(); canvas.classList.remove('device-hover', 'pointer-pressed'); };
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerleave', pointerLeave);
  canvas.addEventListener('pointercancel', pointerUp);
  window.addEventListener('pointerup', pointerUp);
  window.addEventListener('blur', pointerUp);
  const unsubscribeState = store.subscribe((state) => {
    clearTimeout(dismissal); focused = null; reveal(null);
    canvas.classList.remove('device-hover');
    inputs.setState(state);
    scene.applyState(state, dispatch);
    document.querySelector<HTMLElement>('#app')!.dataset.view = state.mode === 'overview' ? 'overview' : state.device;
    dock.select(state.mode === 'focus' ? state.device : null);
    status.textContent = state.mode === 'overview'
      ? 'Choose a device to test.'
      : `${state.device} ${state.phase === 'active' ? 'ready' : state.phase}.`;
  });
  scene.applyState(store.getState(), dispatch);
  status.textContent = 'Choose a device to test.';

  const resize = (): void => {
    scene.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio,
      Number.parseFloat(getComputedStyle(canvas).getPropertyValue('--footer-space')) || 0);
    dock.layout();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('resize', resize);
  resize();

  const stopMotionPreference = observeReducedMotion((reduced) => scene.setReducedMotion(forceReducedMotion || reduced, dispatch));
  const unsubscribeRoute = router.subscribe((device, page) => {
    inputs.setMonitorEntryMode(page.slug === 'refresh-rate-test' ? 'timing' : 'white');
    dispatch({ type: 'navigate', device });
  });
  const debugPanel = import.meta.env.DEV && new URLSearchParams(location.search).has('debugMotion') ? createMotionDebug(scene, inputs, store) : null;
  const loop = new RenderLoop(({ deltaSeconds, nowMs }) => {
    inputs.poll(nowMs);
    scene.update(deltaSeconds);
    const rendered = scene.render();
    if (rendered) overlay.update();
    debugPanel?.update(nowMs);
    return rendered || inputs.needsFrame || !!debugPanel;
  });
  inputs.onActivity = loop.wake;
  scene.onInvalidate = loop.wake;
  loop.start();
  const recovery = document.querySelector<HTMLDialogElement>('#graphics-recovery')!;
  const restart = recovery.querySelector('button')!;
  const preventDismiss = (event: Event) => event.preventDefault();
  recovery.addEventListener('cancel', preventDismiss);
  restart.addEventListener('click', restartIn2D);
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    loop.stop();
    inputs.suspend();
    recovery.showModal();
  };
  const onContextRestored = (): void => {
    recovery.close();
    resize();
    inputs.resume();
    loop.start();
  };
  canvas.addEventListener('webglcontextlost', onContextLost); canvas.addEventListener('webglcontextrestored', onContextRestored);

  // Keep BFCache restoration functional; background suspension belongs to RenderLoop.
  const onPageHide = (event: PageTransitionEvent): void => {
    inputs.suspend();
    if (!event.persisted) dispose();
  };
  window.addEventListener('pagehide', onPageHide);
  const onPageShow = (): void => { if (!recovery.open) inputs.resume(); };
  window.addEventListener('pageshow', onPageShow);

  function dispose(): void {
    recovery.removeEventListener('cancel', preventDismiss);
    restart.removeEventListener('click', restartIn2D);
    recovery.close();
    removeGuide();
    loop.stop();
    clearTimeout(dismissal);
    unsubscribeRoute();
    unsubscribeState();
    stopMotionPreference();
    observer.disconnect();
    window.removeEventListener('resize', resize);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    canvas.removeEventListener('click', playSpeaker);
    canvas.removeEventListener('pointermove', pointerMove); canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointerleave', pointerLeave); dock.dispose();
    canvas.removeEventListener('pointercancel', pointerUp);
    window.removeEventListener('pointerup', pointerUp); window.removeEventListener('blur', pointerUp);
    canvas.removeEventListener('webglcontextlost', onContextLost); canvas.removeEventListener('webglcontextrestored', onContextRestored);
    debugPanel?.dispose();
    inputs.dispose(); overlay.dispose(); scene.dispose();
  }
  return dispose;
}

const home = document.querySelector<HTMLAnchorElement>('.overview-link')!;
home.replaceChildren(icon('house')); explain(home, 'Return to the workbench');
const info = document.querySelector<HTMLElement>('.site-info summary')!;
info.ariaLabel = 'About this test'; info.replaceChildren(icon('info')); explain(info, 'Test instructions and privacy');
const disconnectTooltips = installTooltips();
const disconnectSeo = connectSeo(router);
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const startup = new AbortController();
const cancelStartup = (event: PageTransitionEvent) => {
  if (!event.persisted) startup.abort();
};
window.addEventListener('pagehide', cancelStartup, { signal: startup.signal });
let dispose: (() => void) | undefined;
function restartIn2D(): void {
  dispose?.();
  dispose = startFallback(canvas, status, router);
}
loadScene(canvas, startup.signal).then(scene => {
  if (startup.signal.aborted) return;
  startup.abort(); // Remove the startup listener and cancel any unfinished geometry download.
  if (scene) dispose = startWorkstation(canvas, status, scene, restartIn2D);
  else restartIn2D();
  document.getElementById('startup')?.remove();
});
if (import.meta.hot) import.meta.hot.dispose(() => {
  startup.abort();
  dispose?.();
  disconnectSeo();
  disconnectTooltips();
});
