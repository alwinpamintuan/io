import { DEVICES } from '../app/devices';
import type { CameraAdapter, CameraSnapshot } from '../input/CameraAdapter';
import { ERROR_TEXT, PAUSED_INPUT_HINT } from '../input/MediaCapture';
import type { OverlayManager } from './OverlayManager';
import { motionSummary, previewStatus, reportedSettings } from './cameraReadings';
import { designButton, textAction } from './controls';

export function installCameraTest(overlay: OverlayManager, camera: CameraAdapter) {
  const start = overlay.button('Start camera', () => void camera.start());
  const mirror = overlay.button('Mirror', () => {
    const enabled = mirror.ariaPressed !== 'true';
    mirror.ariaPressed = String(enabled);
    overlay.setMirror(enabled);
  });
  mirror.ariaPressed = 'false';
  const check = textAction('Check motion', () => {
    if (camera.comparison.phase === 'running') camera.cancelCheck();
    else camera.startCheck(performance.now());
  });
  overlay.controls.append(check);
  const stop = overlay.button('Stop', () => camera.stop(), 'Stop camera');
  function update({ state, settings }: CameraSnapshot) {
    const result = camera.comparison;
    const live = state === 'live';
    const pending = state === 'requesting';
    const failed = !live && !pending && state !== 'idle';
    const running = result.phase === 'running';
    const supported = camera.timingSupported && result.phase !== 'unsupported';

    const startLabel = failed ? 'Retry camera' : 'Start camera';
    if (start.ariaLabel !== startLabel) designButton(start, startLabel);
    start.hidden = live || pending;
    stop.hidden = !live && !pending;
    mirror.hidden = !live;
    check.hidden = !live || !camera.ready || !supported;
    const label = running ? 'Cancel check' : 'Check motion';
    if (check.textContent !== label) check.textContent = label;

    let title: string = DEVICES.camera.prompt;
    let detail = live ? reportedSettings(settings) : '';
    let message = 'Preview stays on this device. No recording or uploads.';
    if (pending) {
      title = 'Waiting for camera access';
      message = 'Allow camera access in your browser, or select Stop to cancel.';
    } else if (failed) {
      title = state === 'permission-denied' ? 'Allow camera access to continue' : previewStatus[state];
      message = ERROR_TEXT[state];
    } else if (live && !camera.ready) {
      title = 'Camera preview paused';
      message = PAUSED_INPUT_HINT;
    } else if (result.phase === 'complete') {
      title = motionSummary(result);
      if (!live) detail = 'Last check. Camera off.';
      message = result.frames === 0
        ? 'Check the preview for movement. Restart the camera and try again.'
        : 'If motion looked uneven, close busy apps and repeat the check.';
    } else if (result.phase === 'interrupted') {
      title = 'Motion check interrupted';
      message = live ? 'Keep this tab active and try again.' : 'Start the camera to try again.';
    } else if (running) {
      title = `Wave your hand slowly for ${result.secondsLeft} s`;
      message = 'Watch for pauses in the preview while the browser counts frames.';
    } else if (live) {
      title = 'Live preview';
      message = supported
        ? 'Select Check motion and wave your hand for five seconds.'
        : 'Frame timing is unavailable in this browser. Wave your hand and watch for pauses.';
    }

    const text = detail ? title + '\n' + detail : title;
    if (overlay.metrics.textContent !== text) overlay.metrics.textContent = text;
    overlay.setMessage(message, true);
    overlay.announce(running ? 'Wave your hand slowly for five seconds.' : title);
  }

  const initial = camera.snapshot();
  overlay.camera(initial);
  update(initial);
  return update;
}
