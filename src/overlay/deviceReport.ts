import type { DeviceId } from '../app/devices';
import type { DeviceInputManager } from '../input/DeviceInputManager';
import type { CameraSnapshot } from '../input/CameraAdapter';
import { ERROR_TEXT, type CaptureState } from '../input/MediaCapture';
import type { MicrophoneComparison } from '../input/MicrophoneComparison';
import type { PreviewReading } from '../input/PreviewTiming';
import type { ControllerRun } from '../input/ControllerRun';
import { PRESS_TARGET, type PressReading } from '../input/KeyboardAdapter';
import { keyboardCoverage, type KeyProfile } from '../input/keyboardCoverage';
import type { ChannelReading } from '../input/ChannelCheck';
import type { Playback } from '../input/AudioAdapter';
import type { PixelReading } from '../input/PixelInspection';
import { CLICK_TARGET, type MouseDiagnostics } from '../input/PointerAdapter';
import { cameraObservation } from './cameraReadings';
import { levelReadout } from './microphoneReadings';
import { controllerSummary, TESTS } from './controllerReadings';
import { pressSummary } from './keyboardReadings';
import { pixelSummary } from './monitorReadings';
import { mouseSummary } from './mouseTest';
import { channelAdvice, channelSummary } from './speakerReadings';

export interface DeviceReport {
  observation: string;
  advice: string;
}

// API availability is knowable before Start. Permission and device presence are not.
export function mediaLimitation(id: DeviceId, inputs: DeviceInputManager): DeviceReport | undefined {
  if (id !== 'audio' && id !== 'camera' && id !== 'microphone') return;
  if (inputs[id].supported()) return;
  if (id !== 'audio' && !window.isSecureContext) {
    return { observation: 'Secure connection required', advice: ERROR_TEXT['secure-context-required'] };
  }
  const observation = id === 'audio' ? 'Playback unavailable' :
    id === 'camera' ? 'Camera access unavailable' : 'Microphone input unavailable';
  const advice = id !== 'camera' && !inputs.audio.supported()
    ? 'Open this test in a browser with Web Audio support.'
    : 'Open this test in a browser that allows media capture.';
  return { observation, advice };
}

export const initialReport: Record<DeviceId, DeviceReport> = {
  keyboard: {
    observation: 'No key presses detected.',
    advice: 'Select Coverage and press a letter. If a key stays blank, select it from the layout in Press count.',
  },
  mouse: {
    observation: 'No button presses or scrolling detected.',
    advice: 'Click and scroll on the desk above the controls. If nothing changes, check the connection and try another surface.',
  },
  monitor: {
    observation: 'No pattern displayed.',
    advice: 'Start Check pixels on the display you want to inspect. Look at the corners as well as the center.',
  },
  camera: {
    observation: 'Preview never started.',
    advice: 'Open the privacy shutter, close other camera apps and select Start. Check the browser’s camera permission if prompted.',
  },
  controller: {
    observation: 'No controller detected.',
    advice: 'Connect the controller and press a button with this tab active. If it stays hidden, try a USB data cable.',
  },
  audio: {
    observation: 'No playback started.',
    advice: 'Choose the intended system output, start at low volume and select Check channels.',
  },
  microphone: {
    observation: 'Microphone never started.',
    advice: 'Check the physical mute switch, select Start and speak. Choose the correct input if more than one is available.',
  },
};

export function keyboardReport(profile: KeyProfile, keys: ReadonlySet<string>, peak: number, presses: PressReading | null): DeviceReport {
  if (!keys.size && !presses) return initialReport.keyboard;
  const { count, total } = keyboardCoverage(profile, keys);
  const detected = `${keys.size} distinct key${keys.size === 1 ? '' : 's'} detected.`;
  const observation = [
    detected, `${profile} coverage ${count}/${total}.`,
    peak > 1 && `Peak ${peak} keys held together.`,
    presses && pressSummary(presses) + '.',
  ].filter(Boolean).join(' ');
  const advice = presses && presses.phase !== 'complete'
    ? 'Restart Press count and keep the test in focus until you select Finish.'
    : presses && presses.count !== PRESS_TARGET
      ? 'Repeat with slow, separate presses. Compare with another key to see if the difference follows the same switch.'
      : count < total ? 'Use Next key to review untested positions. Skip keys missing from your layout or reserved by the system.'
      : 'Try your usual shortcuts in Simultaneous. Test each key separately if a combination is missing.';
  return { observation, advice };
}

export function mouseReport(value: MouseDiagnostics | null, scrolled: boolean): DeviceReport {
  const summary = value && mouseSummary(value);
  if (!summary && !scrolled) return initialReport.mouse;
  const observation = [summary, scrolled && 'Scroll input detected.'].filter(Boolean).join(' ');
  const advice = value?.drag.state === 'interrupted'
    ? 'Repeat Drag test on a clear surface. Keep holding the left button until the target distance is reached.'
    : value?.clicks.state === 'finished' && value.clicks.count !== CLICK_TARGET
      ? 'Repeat Click test with slow, separate clicks. Compare the count on another mouse if the difference persists.'
      : 'Use Click test for missed or extra clicks. Use Drag test if a held button seems to release early.';
  return { observation, advice };
}

export function monitorReport(count: number, pixels: PixelReading | null, timing: string | null): DeviceReport {
  if (!count) return initialReport.monitor;
  const observation = [
    `${count} pattern${count === 1 ? '' : 's'} displayed.`, pixels && pixelSummary(pixels) + '.', timing,
  ].filter(Boolean).join('\n');
  const advice = pixels?.flagged.length
    ? 'Clean the display and inspect the flagged colors again. Check whether the spot stays in the same position.'
    : pixels && pixels.phase !== 'complete' ? 'Finish the remaining colors in Check pixels. Mark only what you can see.'
    : timing ? 'Repeat with this tab visible and compare with your display settings. Browser repaint timing can vary with workload.'
    : 'Compare solid colors in fullscreen. Screen scaling or browser zoom can change how fine patterns appear.';
  return { observation, advice };
}

export function controllerReport(run: ControllerRun, standard: boolean): DeviceReport {
  const incomplete = (['drift', 'return', 'circle'] as const).find(mode => {
    const result = run.result(mode);
    return result && result.status !== 'complete';
  });
  const advice = !standard ? 'Use the numbered buttons and axes to compare inputs. This controller has no standard button mapping.'
    : incomplete ? `Retry ${TESTS[incomplete]} with this tab active. Keep the controller connected until the check finishes.`
    : 'Try Stick drift with both sticks untouched, then Return to center. Repeat any unusual readings after reconnecting.';
  return { observation: controllerSummary(run), advice };
}

export function speakerReport(check: ChannelReading | null, playback: ReadonlySet<Playback>): DeviceReport {
  if (check) {
    const advice = check.outcome ? channelAdvice(check.outcome)
      : check.phase === 'muted' ? 'Raise the test volume slightly, then replay the tone.'
      : check.phase === 'error' ? 'Allow audio in your browser, check the selected system output and retry.'
      : 'Complete both tones in Check channels. Replay a tone if you are unsure where you heard it.';
    return { observation: channelSummary(check), advice };
  }
  if (!playback.size) return initialReport.audio;
  return {
    observation: 'Playback started for ' + [...playback].map(channel => ({
      left: 'left channel', right: 'right channel', both: 'both channels', pan: 'stereo pan', scene: 'headphone scene',
    })[channel]).join(', ') + '.',
    advice: 'Use Check channels to compare what you hear with the intended sides. Playback alone cannot confirm sound reached you.',
  };
}

export function cameraReport(
  snapshot: CameraSnapshot, result: PreviewReading, timingSupported: boolean,
): DeviceReport | undefined {
  const observation = cameraObservation(snapshot, result, timingSupported);
  if (!observation) return;
  const { state } = snapshot;
  let advice: string;
  if (state !== 'live' && state !== 'idle' && state !== 'requesting') {
    advice = ERROR_TEXT[state];
  } else if (!timingSupported) {
    advice = 'Check the preview visually. Try another browser for frame timing.';
  } else if (result.phase === 'interrupted' || result.phase === 'running') {
    advice = 'Retry Check motion with the preview visible for five seconds.';
  } else if (result.phase === 'complete' && result.frames === 0) {
    advice = 'Restart the camera and check that the preview moves before repeating Check motion.';
  } else {
    advice = 'If motion looks uneven, improve the lighting and close other video apps. Repeat Check motion to compare.';
  }
  return { observation, advice };
}

export function microphoneReport(
  state: CaptureState, result: MicrophoneComparison, signalDetected: boolean,
): DeviceReport | undefined {
  if (state === 'requesting') return;
  if (state !== 'idle' && state !== 'live') {
    return { observation: 'Microphone input unavailable.', advice: ERROR_TEXT[state] };
  }
  if ('summary' in result) {
    const detail = result.phase === 'complete' ? '\n' + levelReadout(result) : '';
    return { observation: result.summary + detail, advice: result.advice };
  }
  if ('secondsLeft' in result) {
    return { observation: 'Level check unfinished.', advice: 'Follow the quiet, normal and louder prompts with the tab in view.' };
  }
  if (state !== 'live') return;
  if (!signalDetected) return { observation: 'Input opened. No signal observed.', advice: initialReport.microphone.advice };
  return {
    observation: 'Audio signal detected.',
    advice: 'Run Check levels to compare speech with background noise. Keep the microphone at the same distance.',
  };
}
