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
      { heading: 'What the readings mean', text: 'I/O shows what reaches your browser. Mouse event rate and frame timing depend on browser delivery; microphone level measures digital amplitude. These readings can help you spot unexpected behavior, but cannot identify every hardware fault.' },
      { heading: 'Privacy and permissions', text: 'Results stay in memory while this page is open. There are no analytics, uploads, recordings or saved test histories. Camera and microphone access begins only when you select Start and ends on Stop, when you leave the test or when the page goes into the background. Tests require JavaScript; available features depend on your browser and devices.' },
    ],
  },
  {
    slug: 'keyboard-test', device: 'keyboard',
    title: 'I/O - Keyboard Tester', h1: 'Keyboard Tester',
    description: 'Check which keys register, hold combinations and inspect key repeat timing. Tested keys stay marked until you reset the test or reload the page.',
    intro: 'Press a key and check that the matching key lights up. The drawing uses a 104-key ANSI layout, so it may differ from your keyboard.',
    sections: [
      { heading: 'Keys and combinations', text: 'Held keys and previously tested keys have separate highlights. Hold several keys to check a combination, or hold one key to see its duration and repeat timing. Tested keys stay marked when you switch devices. Reset clears the marks.' },
      { heading: 'Missing keys', text: 'For ghosting or rollover checks, try the combinations you actually use. A missing key can result from the keyboard, operating system or browser. This test cannot certify an NKRO specification.' },
      { heading: 'Shortcuts and privacy', text: 'Some browser and system shortcuts never reach the page. Escape is testable; use the home button to leave. After using a control, click the test surface before typing. Key data stays in page memory and is never recorded or uploaded.' },
    ],
  },
  {
    slug: 'mouse-test', device: 'mouse',
    title: 'I/O - Mouse Tester', h1: 'Mouse Tester',
    description: 'Check mouse buttons, scrolling and movement. See the time between clicks and how often your browser receives pointer events.',
    intro: 'Move the pointer over the test surface, click each button and scroll the wheel. Compare the highlights and readings with your actions.',
    sections: [
      { heading: 'Buttons, scrolling and clicks', text: 'Check press and release states and wheel direction. To investigate an unexpected double click, make single clicks and watch for short intervals. I/O shows the timing; it does not decide whether a switch is faulty.' },
      { heading: 'Event rate', text: 'Move the mouse steadily to see how often pointer events reach the browser. Browser scheduling, combined events and page load affect this estimate. It is not a direct measurement of USB polling rate.' },
      { heading: 'Test area and privacy', text: 'Keep the pointer over the test surface. Browser controls or movement outside the surface may intercept input. Touchpad scrolling can differ from a mouse wheel. All readings stay in page memory, with no uploads or saved history.' },
    ],
  },
  {
    slug: 'controller-test', device: 'controller',
    title: 'I/O - Controller Tester', h1: 'Controller Tester',
    description: 'Check gamepad buttons, triggers and stick positions. Release the sticks to look for movement at rest, using values reported by your browser.',
    intro: 'Connect a controller and press a button to let the browser detect it. Choose your controller, then press buttons, squeeze triggers and move both sticks.',
    sections: [
      { heading: 'Buttons and labels', text: 'Check each button and the full range of both sticks. Trigger values depend on your controller and browser. Neutral, Xbox and PlayStation labels change the display, not the inputs. Unrecognized layouts use numbered buttons and axes. Vibration is available only when supported.' },
      { heading: 'Checking for stick drift', text: 'Release both sticks and watch for an off-center position or changing values. Repeat after moving them in several directions. The rings are visual references, not measured dead zones. Firmware, drivers and system processing can affect the values, so this check does not identify the cause of drift or calibrate the controller.' },
      { heading: 'Connection and privacy', text: 'If the controller is missing, check its connection and press a button again. Browser support varies. Readings stay in page memory; I/O does not upload them or save controller profiles.' },
    ],
  },
  {
    slug: 'webcam-test', device: 'camera',
    title: 'I/O - Webcam Tester', h1: 'Webcam Tester',
    description: 'Preview your webcam and check its reported resolution and frame rate. Camera access starts when you select Start. Video is never recorded or uploaded.',
    intro: 'Select Start and allow camera access to see your preview. Opening this page does not turn on the camera.',
    sections: [
      { heading: 'Picture and settings', text: 'Check the picture and choose whether to mirror it. The preview keeps the camera’s aspect ratio. Resolution and FPS come from the active video track’s reported settings; FPS is not a measured count of delivered frames.' },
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
      { heading: 'Reading the level', text: 'The waveform shows the incoming signal. RMS measures its digital amplitude, not sound pressure or microphone sensitivity. Input gain, device settings and browser audio processing can change the reading.' },
      { heading: 'If there is no response', text: 'Check the selected microphone, browser permission and system input settings. Access requires HTTPS or localhost; embedded pages may need permission from the host site. A moving waveform confirms that audio reaches the page, but does not measure recording quality.' },
      { heading: 'Stopping and privacy', text: 'Stop, leaving this test or moving the page into the background releases the microphone. Audio is never recorded, uploaded or sent to your speakers. Use the separate speaker test to check output.' },
    ],
  },
  {
    slug: 'speaker-test', device: 'audio',
    title: 'I/O - Speaker Tester', h1: 'Speaker Tester',
    description: 'Compare speaker channels with six immersive headphone scenes, a two-way stereo pan and three reference tones. Check movement, quiet speech, bass and musical detail.',
    intro: 'Start at low volume. The slider adjusts only this test. Pick a headphone scene and press Play 3D to hear the full stereo mix. Opening this page and choosing a sound are silent.',
    sections: [
      { heading: 'Track movement', text: 'Close your eyes and follow Clockwork Bird from the wind-up on your left to the landing on your right. Listen for Midnight Train crossing the platform. In FPS Arena, follow the footsteps behind you while shots pass in different directions. The sense of distance and height varies by listener and headphones.' },
      { heading: 'Listen for detail', text: 'Catch the page number in Whispering Librarian. Listen for the three sonar pings over the low hum in Submarine, or pick out the plucked strings as the other instruments join in Tiny Orchestra.' },
      { heading: 'Compare channels', text: 'Tap a speaker or choose Left, Right or Both to hear the same three-second mono excerpt. Pan moves the excerpt from left to right, then plays it back from right to left. The blue waves and highlighted L or R show the louder side during Pan. Both light up near the center. For a steady reference, choose a one-second tone at 220, 440 or 880 Hz.' },
      { heading: 'If a channel is missing', text: 'Check system output selection, volume and mono audio settings. Bluetooth devices and system audio processing can affect routing. This listening test cannot measure loudness, distortion or frequency response.' },
      { heading: 'Stopping and privacy', text: 'Loop repeats the whole test until you turn it off. The current cycle then finishes. Press Stop, leave the test or move the page into the background to end playback immediately. The microphone stays separate and is never played through the speakers. There are no recordings or uploads.' },
    ],
  },
  {
    slug: 'monitor-test', device: 'monitor',
    title: 'I/O - Monitor Tester', h1: 'Monitor Tester',
    description: 'Look for stuck pixels, uneven color and motion trails with 16 screen patterns. Switch patterns or use fullscreen for a closer look.',
    intro: 'Choose a pattern to inspect your screen. Use fullscreen for a larger view; the pattern controls remain available.',
    sections: [
      { heading: 'Pixels, color and geometry', text: 'Solid colors help reveal pixels that stand out. Gradients, color ramps and near-black or near-white steps show tonal separation. Grids, checkerboards and line patterns help you inspect geometry. You judge the screen yourself; I/O does not automatically detect dead pixels.' },
      { heading: 'Motion patterns', text: 'Adjust movement speed and direction, or pause the pattern. Zoom, display scaling and pattern size affect fine detail. Trails or softness may come from the browser, graphics pipeline or panel; this test does not measure panel response time.' },
      { heading: 'Timing and viewing conditions', text: 'Open the refresh-rate test to estimate browser frame timing. Lighting, display settings and viewing position affect visual checks, so keep conditions consistent when comparing patterns. No readings are uploaded or saved.' },
    ],
  },
  {
    slug: 'refresh-rate-test', device: 'monitor',
    title: 'I/O - Refresh Rate Tester', h1: 'Refresh Rate Tester',
    description: 'Estimate how often your browser draws a frame and the time between frames. Browser timing may differ from your monitor’s configured refresh rate.',
    intro: 'Keep this page visible and let the readings settle. This test shows browser frame timing, which may differ from the refresh rate set for your monitor.',
    sections: [
      { heading: 'Reading Hz and frame time', text: 'Hz estimates browser frames per second. Frame time is the interval between those frames. Use them to compare how the page runs on different displays or under different conditions. They are not direct measurements of panel refresh rate or response time.' },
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
