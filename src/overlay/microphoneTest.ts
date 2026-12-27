import { levelReadout } from './microphoneReadings';
import type { MicrophoneAdapter } from '../input/MicrophoneAdapter';
import { DEVICES } from '../app/devices';
import type { OverlayManager } from './OverlayManager';
import { textAction } from './controls';
import { ERROR_TEXT, PAUSED_INPUT_HINT } from '../input/MediaCapture';

const prompts = {
  quiet: 'Stay quiet',
  normal: 'Speak normally',
  louder: 'Speak a little louder',
};

export function installMicrophoneTest(overlay: OverlayManager, microphone: MicrophoneAdapter) {
  const start = overlay.button('Start microphone', () => void microphone.start());
  const compare = textAction('Check levels', () => {
    if ('secondsLeft' in microphone.comparison) microphone.cancelComparison();
    else microphone.startComparison();
    update();
  });
  overlay.controls.append(compare);
  const stop = overlay.button('Stop', () => {
    microphone.stop();
    update();
  }, 'Stop microphone');

  let lastState: string | undefined;
  let wasSampling: boolean | undefined;
  function update() {
    const { state, amplitude } = microphone.snapshot();
    const result = microphone.comparison;
    const live = state === 'live';
    const running = 'secondsLeft' in result;
    const sampling = microphone.sampling;
    if (lastState !== state || wasSampling !== sampling) {
      lastState = state;
      wasSampling = sampling;
      start.disabled = live || state === 'requesting';
      start.hidden = live;
      stop.disabled = !start.disabled;
      compare.hidden = !sampling;
    }
    const label = running ? 'Cancel check' : result.phase === 'idle' ? 'Check levels' : 'Retry';
    if (compare.textContent !== label) compare.textContent = label;
    overlay.microphoneLevel(live ? amplitude : 0);

    let title: string = DEVICES.microphone.prompt;
    let detail = '';
    let message = 'Audio stays on this device. No recording or playback.';
    if (state === 'requesting') {
      title = 'Waiting for permission…';
    } else if (!live && state !== 'idle') {
      title = state === 'device-disconnected' ? 'Microphone input stopped' : 'Microphone could not start';
      message = ERROR_TEXT[state];
    } else if (live && !sampling) {
      title = 'Microphone input paused';
      message = PAUSED_INPUT_HINT;
    } else if (result.phase === 'complete' || result.phase === 'interrupted') {
      title = result.summary;
      message = result.advice;
      if (result.phase === 'complete') {
        detail = levelReadout(result);
      }
    } else if (live) {
      detail = `Digital amplitude ${amplitude.toFixed(3)} RMS`;
      if (running) {
        title = `${prompts[result.phase]} for ${result.secondsLeft} s`;
        message = 'Follow each prompt and keep the microphone at the same distance.';
      } else {
        title = 'Speak to watch the level change';
        message = 'Select Check levels for a 12-second comparison of quiet, normal and louder speech.';
      }
    }
    const readings = detail ? title + '\n' + detail : title;
    if (overlay.metrics.textContent !== readings) overlay.metrics.textContent = readings;
    overlay.setMessage(message, true);
    overlay.announce(running ? prompts[result.phase] : title);
  }
  update();
  return update;
}
