import type { DeviceId } from '../app/state.ts';

export const SITE_URL = 'https://alwinpamintuan.github.io/io/';
export const SOCIAL_IMAGE = `${SITE_URL}social-preview.png`;

export interface SeoPage {
  slug: string;
  device: DeviceId | null;
  title: string;
  h1: string;
  description: string;
  intro: string;
  sections: { heading: string; text: string }[];
}

export const SEO_PAGES: readonly SeoPage[] = [
  {
    slug: '', device: null,
    title: 'I/O - Device Tester', h1: 'Test your devices',
    description: 'Check your keyboard, mouse, controller, webcam, microphone, speakers and screen in your browser. No downloads, recordings or uploads.',
    intro: 'Choose a device on the desk or in the bottom dock to start testing. Use the home button to return to the workstation. You can also open a test from the links below.',
    sections: [
      { heading: 'What you can check', text: 'Press keys, click mouse buttons, move controller sticks, preview your camera or watch your microphone input. Play short sounds to check left and right channels. Use screen patterns to inspect pixels, color and motion, or the refresh-rate test to check browser frame timing.' },
      { heading: 'Using the keyboard', text: 'Tab to the dock and use the arrow keys to choose a device. Enter opens the test or returns focus to the active test. In a menu, type the start of a name to find it. Press Enter to select or Escape to cancel.' },
      { heading: 'Review results', text: 'In a single test, choose Results to see what registered and what to try next. This stops playback and releases the camera or microphone. In a guided check, choose End to review all devices. Open Troubleshoot for help or Retest to repeat one device.' },
      { heading: 'What the readings mean', text: 'I/O shows what reaches your browser. Mouse event rate and frame timing depend on browser delivery; microphone level measures digital amplitude. These readings can help you spot unexpected behavior, but cannot identify every hardware fault.' },
      { heading: 'Privacy and permissions', text: 'Results stay in memory while this page is open. There are no analytics, uploads, recordings or saved test histories. Camera and microphone access begins only when you select Start and ends on Stop, when you leave the test or when the page goes into the background. Tests require JavaScript; available features depend on your browser and devices.' },
    ],
  },
  {
    slug: 'keyboard-test', device: 'keyboard',
    title: 'I/O - Keyboard Tester', h1: 'Keyboard Tester',
    description: 'Test keyboard coverage, compare ten taps with the presses your browser receives and check how many keys register together. Supports full-size, tenkeyless and compact layouts.',
    intro: 'Choose a layout in Coverage. Held keys turn charcoal and observed keys turn green. Next key highlights a suggestion. Skip key moves it to the end without counting it.',
    sections: [
      { heading: 'Layout and progress', text: 'Choose all 104 ANSI positions, the 87 without the number pad, the 61 main typing keys or the 17 number pad keys. Other keys still register. Progress stays marked when you switch tests. Guided checks and retests start fresh. Closing the checklist restores your previous progress.' },
      { heading: 'Check for missed presses', text: 'In Press count, tap once to select a key or choose it from the layout if it won’t respond. Then press and release it ten times and choose Finish. Only complete presses count. Auto-repeat is ignored. Repeat the check if the count differs.' },
      { heading: 'Simultaneous keys', text: 'Hold a combination you use and check which keys appear. Peak shows the largest number held together since reset. Browser and system shortcuts can affect results. This test cannot certify rollover or diagnose a broken switch.' },
      { heading: 'Shortcuts and privacy', text: 'Choose Capture Tab to keep typing after Tab. Press count captures Tab automatically when you select it for testing. Escape releases Tab and can be tested when capture is off. Hold a key to inspect its duration and repeat timing. Key data stays in page memory. The guided summary omits key names.' },
    ],
  },
  {
    slug: 'mouse-test', device: 'mouse',
    title: 'I/O - Mouse Tester', h1: 'Mouse Tester',
    description: 'Check mouse buttons, scrolling and movement. See the time between clicks and how often your browser receives pointer events.',
    intro: 'Move the pointer over the test surface, click each button and scroll the wheel. Compare the highlights and readings with your actions.',
    sections: [
      { heading: 'Unexpected double clicks', text: 'Choose Click test and count 20 deliberate single left clicks on the desk. Select Finish and compare the number of presses with your own count. Review the shortest gap and up to five recent intervals. Repeat slowly if the counts differ. Short gaps alone cannot identify a faulty switch.' },
      { heading: 'Dropped drags', text: 'Choose Drag test and hold the left button while moving a total of 300 pixels on the desk. You can change direction. If the browser reports an early release while you are still holding the button, repeat the test. Losing focus or capture cancels the attempt.' },
      { heading: 'Event rate', text: 'Move the mouse steadily to see how often pointer events reach the browser. Browser scheduling, combined events and page load affect this estimate. It is not a direct measurement of USB polling rate.' },
      { heading: 'Test area and privacy', text: 'Keep the pointer over the test surface. Browser controls or movement outside the surface may intercept input. Touchpad scrolling can differ from a mouse wheel. All readings stay in page memory, with no uploads or saved history.' },
    ],
  },
  {
    slug: 'controller-test', device: 'controller',
    title: 'I/O - Controller Tester', h1: 'Controller Tester',
    description: 'Check controller stick drift, return to center, circularity, trigger travel and button coverage using gamepad readings from your browser.',
    intro: 'Connect a controller and press a button. If several controllers appear, select the one you want. Open Live input to choose a check.',
    sections: [
      { heading: 'Stick drift', text: 'Leave the sticks untouched for three seconds. Offset measures distance from zero. Jitter measures movement around the average position. Repeat after moving the sticks to see whether the offset persists.' },
      { heading: 'Return to center', text: 'Push each stick past 70% and release it. Once it returns within 35% of center, keep it still for half a second. Repeat three times from different directions. Spread shows the largest distance between settled positions.' },
      { heading: 'Circularity', text: 'Rotate slowly along the outer edge. Each of the 24 sectors records the farthest point at least halfway out. A full ring shows the average deviation from a circle of radius one. The shape of the physical gate can affect this number.' },
      { heading: 'Triggers and buttons', text: 'Release each trigger, squeeze fully and release again. Each cycle goes from 5% or less to at least 95% and back. Buttons tracks distinct presses separately. A system button may be reserved. Reset clears only the selected check.' },
      { heading: 'Mapping and privacy', text: 'Neutral, Xbox and PlayStation change the labels only. Unknown layouts show numbered inputs. Readings stay in page memory and may reflect driver or firmware processing. These checks cannot confirm a fault or calibrate a controller.' },
    ],
  },
  {
    slug: 'webcam-test', device: 'camera',
    title: 'I/O - Webcam Tester', h1: 'Webcam Tester',
    description: 'Preview your webcam, compare observed and reported frame rates, and check for pauses. Video stays on your device.',
    intro: 'Select Start and allow camera access to see your preview. Opening this page does not turn on the camera.',
    sections: [
      { heading: 'Picture and settings', text: 'Check the picture and choose whether to mirror it. Resolution and reported frames per second (fps) come from the video track settings. Mirroring only changes your view.' },
      { heading: 'Check motion', text: 'Wave your hand slowly for five seconds and look for pauses. Observed fps counts preview frame callbacks per second. Longest gap includes the waits at the start and end of the check. If timing is unavailable, inspect motion visually.' },
      { heading: 'Reading the result', text: 'Browser scheduling, display refresh and other apps can affect the timing. A gap alone cannot identify a camera fault. If you see pauses, try closing busy apps, improving the lighting and checking again.' },
      { heading: 'If the camera will not start', text: 'Check browser permission, the selected camera and whether another app is using it. Camera access requires HTTPS or localhost. Embedded pages may also need permission from the host site. Available camera choices depend on what the browser exposes.' },
      { heading: 'Stopping and privacy', text: 'Video stays in your browser without recording or uploading. Stop, leaving this test or moving the page into the background releases the camera. The webcam test does not turn on your microphone.' },
    ],
  },
  {
    slug: 'microphone-test', device: 'microphone',
    title: 'I/O - Microphone Tester', h1: 'Microphone Tester',
    description: 'Speak into your microphone and watch the waveform and input level. Audio stays in your browser and is never recorded, uploaded or played through speakers.',
    intro: 'Select Start, allow microphone access and speak at a normal volume. Watch the waveform and level for a response. Opening this page does not turn on the microphone.',
    sections: [
      { heading: 'Compare levels', text: 'Choose Check levels. Stay quiet for three seconds, speak normally for five and speak a little louder for four. Keep the same distance. Cancel check leaves the meter running. Stop releases the microphone and keeps a completed result on screen.' },
      { heading: 'Reading the result', text: 'RMS measures digital amplitude. A clear rise requires at least twice the quiet level overall during the normal step and a sustained increase. Repeated peaks at 98% of full scale or higher suggest lowering gain. The test samples the signal and cannot confirm clipping or speech quality. Background noise and browser processing affect the result.' },
      { heading: 'If there is no response', text: 'Check the selected microphone, browser permission and system input settings. Access requires HTTPS or localhost; embedded pages may need permission from the host site. A moving waveform confirms that audio reaches the page, but does not measure recording quality.' },
      { heading: 'Stopping and privacy', text: 'Stop, leaving this test or moving the page into the background releases the microphone. Audio is never recorded, uploaded or sent to your speakers. Use the separate speaker test to check output.' },
    ],
  },
  {
    slug: 'speaker-test', device: 'audio',
    title: 'I/O - Speaker Tester', h1: 'Speaker Tester',
    description: 'Check left and right speaker routing with two short tones. Compare what you heard, try a stereo pan or listen to six headphone scenes.',
    intro: 'Start at low volume. Select Check channels and choose where you heard each tone. Use Replay if unsure, then Play next for the second tone. The comparison uses your answers. The slider adjusts only this test.',
    sections: [
      { heading: 'Track movement', text: 'Select Headphones, choose a scene and press Play 3D. Follow Clockwork Bird from the wind-up on your left to the landing on your right. Listen for Midnight Train crossing the platform. In FPS Arena, follow the footsteps behind you while shots pass in different directions. The sense of distance and height varies by listener and headphones.' },
      { heading: 'Listen for detail', text: 'Catch the page number in Whispering Librarian. Listen for the three sonar pings over the low hum in Submarine, or pick out the plucked strings as the other instruments join in Tiny Orchestra.' },
      { heading: 'Compare channels', text: 'In Channels, choose a scene excerpt. Tap a speaker or choose Left, Right or Both to hear the same three-second mono excerpt. Pan moves the excerpt from left to right, then plays it back from right to left. The blue waves and highlighted L or R show the louder side during Pan. Both light up near the center. For a steady reference, choose a one-second tone at 220, 440 or 880 Hz.' },
      { heading: 'If a channel is missing', text: 'Check system output selection, volume and mono audio settings. Bluetooth devices and system audio processing can affect routing. This listening test cannot measure loudness, distortion or frequency response.' },
      { heading: 'Stopping and privacy', text: 'Loop repeats manual playback until you turn it off. The channel check plays each tone once. The current cycle then finishes. Press Stop, leave the test or move the page into the background to end playback immediately. The microphone stays separate and is never played through the speakers. There are no recordings or uploads.' },
    ],
  },
  {
    slug: 'monitor-test', device: 'monitor',
    title: 'I/O - Monitor Tester', h1: 'Monitor Tester',
    description: 'Look for stuck pixels, uneven color and motion trails with 16 screen patterns. Switch patterns or use fullscreen for a closer look.',
    intro: 'Choose Check pixels for a guided inspection or select one of 16 patterns. The check opens in fullscreen when available. Otherwise, you can inspect the preview area.',
    sections: [
      { heading: 'Check pixels', text: 'Inspect white, black, red, green and blue. Choose Looks clear or Spot seen for each color. Back lets you correct an answer. End check keeps a partial summary. The results describe your observations. I/O cannot detect dead pixels automatically.' },
      { heading: 'View the whole screen', text: 'Select Hide controls to inspect the edges. Move the pointer, tap or press a key to bring the controls back. Exiting fullscreen preserves your place. Clean the screen and recheck any marks that stay in the same location.' },
      { heading: 'Color and geometry', text: 'Gradients, color ramps and near-black or near-white steps show tonal separation. Grids, checkerboards and lines help you inspect geometry.' },
      { heading: 'Motion patterns', text: 'Adjust movement speed and direction, or pause the pattern. Zoom, display scaling and pattern size affect fine detail. Trails or softness may come from the browser, graphics pipeline or panel. This test cannot measure panel response time.' },
      { heading: 'Timing and viewing conditions', text: 'Choose Refresh rate (Hz) to estimate browser frame timing. Lighting, display settings and viewing position affect visual checks, so keep conditions consistent when comparing patterns. No readings are uploaded or saved.' },
    ],
  },
  {
    slug: 'refresh-rate-test', device: 'monitor',
    title: 'I/O - Refresh Rate Tester', h1: 'Refresh Rate Tester',
    description: 'Estimate how often your browser draws a frame and the time between frames. Browser timing may differ from your monitor’s configured refresh rate.',
    intro: 'Keep this page visible and let the readings settle. This test shows browser frame timing, which may differ from the refresh rate set for your monitor.',
    sections: [
      { heading: 'Reading Hz and frame time', text: 'Browser repaint estimates use the median interval between animation frames over the last three seconds. Sampling needs at least one second and ten intervals. The reading can differ from the configured refresh rate.' },
      { heading: 'Uneven timing', text: 'A long interval lasts at least 1.5 times the median. Compare the count and longest interval while keeping the page active. Resizing, losing focus or a pause over half a second restarts the sample.' },
      { heading: 'What affects the result', text: 'Display settings, variable refresh, browser scheduling, graphics load, power saving and multiple monitors can change timing. Background tabs may slow down. Compare readings with the page active and under similar conditions.' },
      { heading: 'Other screen checks', text: 'Open the monitor test for colors, gradients, grids and adjustable motion patterns. Timing readings stay in page memory and are never uploaded or saved.' },
    ],
  },
];

export const HOME_PAGE = SEO_PAGES[0]!;
export function pageForDevice(device: DeviceId | null): SeoPage {
  return SEO_PAGES.find(page => page.device === device) ?? HOME_PAGE;
}
export function canonicalUrl(page: SeoPage): string {
  return `${SITE_URL}${page.slug ? `${page.slug}/` : ''}`;
}
