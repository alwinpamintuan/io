export interface HeadphoneScene {
  name: string;
  url: string;
  hint: string;
  excerpt: number;
  cues: readonly (readonly [seconds: number, label: string])[];
}

// Full scenes contain the spatial mix. Each channel check starts at the same
// point in the mix, chosen for a clear sound throughout the three-second pass.
export const SCENES = [
  {
    name: 'Clockwork Bird', url: new URL('../../assets/sounds/clockwork-bird.mp3', import.meta.url).href,
    hint: 'Follow the wingbeats behind you and back to your right.', excerpt: 3.1,
    cues: [[0, 'Wind-up on the left'], [3.1, 'Takeoff → Right'], [5.1, 'Behind you → Left'], [7.9, 'Flyover → Right'], [9.45, 'Landing on the right']],
  },
  {
    name: 'Midnight Train', url: new URL('../../assets/sounds/midnight-train.mp3', import.meta.url).href,
    hint: 'Listen for the low rumble as the train passes.', excerpt: 4.9,
    cues: [[0, 'Whistle on the left'], [3.5, 'Approaching'], [5.4, 'Passing → Right'], [8, 'Receding on the right']],
  },
  {
    name: 'Whispering Librarian', url: new URL('../../assets/sounds/whispering-librarian.mp3', import.meta.url).href,
    hint: 'Can you hear the page number and the rustle of paper?', excerpt: 9.03,
    cues: [[0, 'Whisper on the left'], [3.6, 'Page number'], [6.25, 'Page turn on the left'], [7.3, 'Whisper on the right']],
  },
  {
    name: 'Submarine', url: new URL('../../assets/sounds/underwater-submarine.mp3', import.meta.url).href,
    hint: 'Listen for three sonar pings above the low hum.', excerpt: 3.35,
    cues: [[0, 'Sonar on the left'], [3.55, 'Sonar on the right'], [4.9, 'Bubbles rising'], [7.85, 'Sonar on the left']],
  },
  {
    name: 'Tiny Orchestra', url: new URL('../../assets/sounds/tiny-orchestra.mp3', import.meta.url).href,
    hint: 'Pick out the plucked strings as the ensemble joins in.', excerpt: 6.1,
    cues: [[0, 'Strings on the right'], [1.1, 'Reply on the left'], [2.2, 'Call and response'], [6.5, 'Full ensemble']],
  },
  {
    name: 'FPS Arena', url: new URL('../../assets/sounds/fps-arena.mp3', import.meta.url).href,
    hint: 'Track the runner through the crossfire with headphones.', excerpt: 1.1,
    cues: [[0, 'Steps behind you on the left'], [2.2, 'Shot from right to left'], [3, 'Runner on the right'], [4.1, 'Shots → Right'], [6.1, 'Reload'], [7.2, 'Shot from right to left']],
  },
] as const satisfies readonly HeadphoneScene[];

export const TONES = [220, 440, 880].map(frequency => ({ name: `${frequency} Hz`, frequency }));
export const REFERENCE_TONE = TONES.find(tone => tone.frequency === 440)!;
export type TestSound = HeadphoneScene | typeof TONES[number];

// Estimate the stereo balance of the playback buffer, never microphone input.
export function sceneBalance(buffer: AudioBuffer, elapsed: number): number {
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const from = Math.max(0, Math.floor((elapsed - .06) * buffer.sampleRate));
  const end = Math.min(left.length, from + Math.floor(.12 * buffer.sampleRate));
  let l = 0, r = 0;
  for (let i = from; i < end; i += 8) {
    l += left[i]! ** 2;
    r += right[i]! ** 2;
  }
  return l + r > 0 ? (r - l) / (l + r) : 0;
}
