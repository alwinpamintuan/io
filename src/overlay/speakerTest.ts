import { DEVICES } from '../app/devices';
import type { AudioAdapter, AudioSnapshot, Playback } from '../input/AudioAdapter';
import { ERROR_TEXT } from '../input/MediaCapture';
import { REFERENCE_TONE, SCENES, TONES, type TestSound } from '../input/speakerSounds';
import type { OverlayManager } from './OverlayManager';
import { syncChoices, textAction } from './controls';
import { icon } from './icons';
import { channelReadout } from './speakerReadings';

function group(name: string, ...buttons: HTMLButtonElement[]): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'speaker-' + name;
  element.append(...buttons);
  return element;
}

function manualReadout(value: AudioSnapshot, sound: TestSound, headphones: boolean, interactive: boolean): [string, string] {
  const label = {
    left: 'Playing on the left', right: 'Playing on the right', both: 'Playing on both sides',
    pan: value.returning ? 'Right → Left' : 'Left → Right', scene: value.cue || 'Playing scene',
  };
  const status = value.loading ? 'Loading sound…' : value.output ? label[value.channel]
    : headphones ? 'Wear headphones' : interactive ? 'Tap a speaker' : DEVICES.audio.prompt;
  const hint = value.error === 'clip' ? 'Sound unavailable. Try another sound.'
    : value.error ? ERROR_TEXT[value.error]
    : headphones && 'hint' in sound ? sound.hint
    : value.output && value.channel === 'pan' && interactive ? 'The louder side lights up in blue.'
    : 'url' in sound ? 'Each side plays the same 3-second clip.'
    : 'Start low. Listen for two short tones in Check channels.';
  return [status, hint];
}

export function installSpeakerTest(overlay: OverlayManager, audio: AudioAdapter, interactive: boolean) {
  const { controls, metrics } = overlay;
  const { check } = audio;
  let headphones = false;
  let manualSound: TestSound = REFERENCE_TONE;
  let scene: TestSound = SCENES[0];
  const channels = textAction('Channels', () => setMode(false));
  const spatial = textAction('Headphones', () => setMode(true));
  const modes = group('modes', channels, spatial);
  const start = textAction('Check channels', () => void check.start());
  start.className = 'speaker-start';
  controls.append(modes, start);
  const play = overlay.button('Play 3D', () => playChannel('scene'), 'Play 3D scene with headphones');
  play.dataset.channel = 'scene';
  const sound = overlay.select('Test sound', [
    { label: 'Scene excerpts', options: SCENES.map(item => item.name) },
    { label: 'Reference tones', options: TONES.map(item => item.name) },
  ]);
  const tones = sound.lastElementChild!;
  const excerpts = sound.querySelector('optgroup')!;
  sound.addEventListener('change', () => {
    audio.stopOutput();
    if (headphones) scene = SCENES[sound.selectedIndex]!;
    else manualSound = [...SCENES, ...TONES][sound.selectedIndex]!;
    update();
  });

  function playChannel(channel: Playback): void {
    if (check.current.phase === 'idle') void audio.play(channel, headphones ? scene : manualSound);
  }
  const routes = group('routes');
  for (const channel of ['left', 'right', 'both', 'pan'] as const) {
    const name = channel === 'pan' ? 'Pan from left to right and back'
      : channel === 'both' ? 'Play both channels' : `Play ${channel} channel`;
    const button = overlay.button(channel, () => playChannel(channel), name);
    button.dataset.channel = channel;
    routes.append(button);
  }
  const answers = group('answers', ...(['left', 'right', 'both', 'neither'] as const).map(side =>
    textAction(side[0]!.toUpperCase() + side.slice(1), () => check.answer(side))));
  const replay = textAction('Replay', () => void check.replay());
  const next = textAction('Play next', () => void check.next());
  const again = textAction('Check again', () => void check.start());
  const end = textAction('End check', () => check.cancel());
  next.className = again.className = 'speaker-start';
  const actions = group('actions', replay, next, again, end);
  answers.tabIndex = -1;
  answers.setAttribute('role', 'group');
  answers.ariaLabel = 'Where did you hear the tone?';
  const answerButtons = answers.querySelectorAll('button');
  controls.append(routes, answers, actions);

  const volume = document.createElement('label');
  volume.className = 'speaker-volume';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.ariaLabel = 'Test volume';
  slider.value = String(audio.volume);
  const percent = document.createElement('span');
  volume.append(icon('volume-2'), slider, percent);
  slider.addEventListener('input', () => {
    audio.setVolume(slider.valueAsNumber);
    update();
  });
  const loop = overlay.button('Loop', () => {
    audio.looping = !audio.looping;
    loop.ariaPressed = String(audio.looping);
  }, 'Loop playback');
  loop.ariaPressed = String(audio.looping);
  const stop = overlay.button('Stop', () => {
    if (check.current.phase === 'playing') check.interrupt();
    else audio.stopOutput();
  }, 'Stop playback');
  const output = group('output', loop, stop);
  output.prepend(volume);
  controls.append(output);
  const buttons = controls.querySelectorAll<HTMLButtonElement>('[data-channel]');

  function setMode(spatialMode: boolean) {
    if (headphones !== spatialMode) audio.stopOutput();
    headphones = spatialMode;
    spatial.ariaPressed = String(headphones);
    channels.ariaPressed = String(!headphones);
    excerpts.label = headphones ? 'Headphone scenes' : 'Scene excerpts';
    if (headphones) tones.remove();
    else sound.append(tones);
    sound.value = (headphones ? scene : manualSound).name;
    syncChoices(controls);
    update();
  }

  function update(value = audio.snapshot()): void {
    const reading = check.current;
    const { phase } = reading;
    const checking = phase !== 'idle';
    const [status, hint] = checking ? channelReadout(reading, audio.volume)
      : manualReadout(value, headphones ? scene : manualSound, headphones, interactive);
    const message = !audio.volume && !checking ? 'Muted. Raise the test volume to hear playback.' : hint;
    showStatus(status);
    overlay.setMessage(message, true);
    const focused = document.activeElement;
    modes.hidden = loop.hidden = checking;
    routes.hidden = start.hidden = checking || headphones;
    play.hidden = checking || !headphones;
    if (sound.hidden !== checking) {
      sound.hidden = checking;
      syncChoices(controls);
    }
    answers.hidden = phase !== 'answer' && phase !== 'playing';
    for (const button of answerButtons) button.disabled = phase !== 'answer';
    actions.hidden = !checking;
    next.hidden = phase !== 'next';
    again.hidden = phase !== 'complete';
    replay.hidden = !checking || phase === 'next' || phase === 'complete';
    replay.disabled = phase === 'playing';
    percent.textContent = audio.volume + '%';
    slider.ariaValueText = percent.textContent;
    stop.disabled = !value.loading && !value.output && phase !== 'playing';
    for (const button of buttons) {
      button.classList.toggle('playing', !checking && value.output && button.dataset.channel === value.channel);
    }
    // Keep keyboard focus ahead of the answers without preselecting a side.
    if (focused instanceof HTMLElement && controls.contains(focused) && focused.matches(':disabled, [hidden], [hidden] *')) {
      const target = !checking ? start : phase === 'playing' ? answers
        : phase === 'next' ? next : phase === 'complete' ? again : replay;
      target.focus({ preventScroll: true });
    }
  }

  // Only the cue changes between playback events. Keep control updates off the clock.
  function showStatus(cue: string): void {
    if (metrics.textContent === cue) return;
    metrics.textContent = cue;
    overlay.announce(cue);
  }

  function updateCue(value: AudioSnapshot): void {
    showStatus(manualReadout(value, headphones ? scene : manualSound, headphones, interactive)[0]);
  }

  setMode(false);
  return { update, updateCue, playChannel, get interactive() { return !headphones && check.current.phase === 'idle'; } };
}
