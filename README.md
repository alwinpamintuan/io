# I/O - Device Tester

[Open the workstation](https://alwinpamintuan.github.io/io/) to test seven peripherals in your browser. Choose a device on the desk or switch tests with the dock. Home returns to the workstation. Open **Info** for instructions and measurement limits.

## Using the workstation

- Hover over a device or focus its dock button to highlight it. Click the device or its name to start a test. Hover, focus or hold an icon for help. A long press shows help without activating the control.
- **Start guided check** walks through the devices. Choose **Checked** or **Skip** for each one. **End** shows your checklist, including unreviewed devices. Home exits the walkthrough. You can switch testers at any time.
- The selected device stays in focus as the rest of the desk fades. Reduced motion shortens camera travel and keeps hover feedback static. Without WebGL2, use the dock and test controls on the 2D surface.
- Each test has a shareable URL. Back and Forward work during transitions. Bookmarks using the original device hashes still open the corresponding tester.

## Tests

| Test | What to try |
| --- | --- |
| [Keyboard](https://alwinpamintuan.github.io/io/keyboard-test/) | Press keys and combinations. Charcoal shows held keys and green shows detected keys on the 104-key ANSI layout. **Next key** highlights an untested key. Progress lasts until Reset or reload. Some shortcuts are reserved by the browser or operating system. |
| [Mouse](https://alwinpamintuan.github.io/io/mouse-test/) | Click, scroll and move. Blue indicates a held button and green a released button you tested. Reset or leaving the test clears the indicators. Event frequency measures delivery to the browser. |
| [Monitor](https://alwinpamintuan.github.io/io/monitor-test/) | Pick one of 16 patterns to inspect pixels, color, geometry and motion. Use the arrow keys, Enter and Escape in the picker. Controls remain available in fullscreen. The [refresh rate test](https://alwinpamintuan.github.io/io/refresh-rate-test/) estimates browser repaint cadence. |
| [Webcam](https://alwinpamintuan.github.io/io/webcam-test/) | Select **Start camera** to preview video, toggle mirroring and inspect the track settings reported by the browser. |
| [Controller](https://alwinpamintuan.github.io/io/controller-test/) | Connect a gamepad and press a button. Select a controller if several are available. Check buttons, sticks and triggers together. Vibration is available on supported devices. |
| [Speakers](https://alwinpamintuan.github.io/io/speaker-test/) | Start at low volume. Pick a headphone scene and press **Play 3D** for the full stereo mix. Tap a speaker or use **Left**, **Right**, **Both** or **Pan** to compare the same three-second sample. The menu also has one-second reference tones. The slider adjusts only test volume. **Loop** repeats the selected test, including both directions of **Pan**. Turn Loop off to finish the current cycle or press **Stop** to end playback immediately. |
| [Microphone](https://alwinpamintuan.github.io/io/microphone-test/) | Select **Start microphone** to see the waveform and digital RMS level. The meter measures signal amplitude. Microphone input never plays through the speakers. |

### Listening with headphones

Follow the **Clockwork Bird** around your head, listen for the **Midnight Train** passing from left to right, or track the runner through the shots in **FPS Arena**. Try **Whispering Librarian** for quiet speech and paper sounds, **Submarine** for sonar echoes over a low hum and **Tiny Orchestra** for the separate instruments. Spatial cues vary by listener and headphones.

### Reading the controller

Preview labels before connecting. Neutral uses 0 through 3, Xbox uses A/B/X/Y and PlayStation uses symbols. The selection lasts until reload and leaves the browser's input mapping unchanged. Unrecognized layouts show indexed readings.

The shoulder diagram follows your left and right hands. Bumpers light on press. Trigger fill and percentages show travel, with a dash for unavailable values. Each stick moves with a blue outline and fills blue on click. The rings are visual guides. Use the raw axis values to check how a stick returns to center.

## Privacy

Observations and checklist choices stay in page memory. I/O has no analytics, recordings, uploads or persistent diagnostic storage. Only the camera and microphone Start buttons request media access. Stop, switching tests, leaving the page or moving it to the background releases active streams and audio.

## Development

Use Node.js 22.12 or newer. Run `npm ci` and `npm run dev`, then open the local URL. Camera and microphone access require localhost or HTTPS. Embedded deployments may also need iframe permissions.

```sh
npm test
npm run build
npm run verify
```

The build includes `npm run typecheck`. Use `npm run preview` to inspect the built site. Browser checks need Playwright and Chromium. Install them with `npm install --no-save playwright` and `npx playwright install chromium`, or set `IO_PLAYWRIGHT_PATH` and `IO_CHROMIUM_PATH` to the installed package and browser executable.

Run `npm run verify` after building. It starts local servers and simulates device input. Check physical hardware separately.

## Publishing

A push to `main` triggers the GitHub Pages workflow. For another static HTTPS host, update `SITE_URL` in `src/seo/pages.ts`, rebuild and publish all of `dist/`. The build generates the homepage, eight test routes, rich previews, sitemap and robots file. The routes work without server rewrites.

After changing the desk artwork, build, run `node scripts/create-social-preview.cjs`, then rebuild to include the new preview. See [engineering and design principles](docs/IO_Principles.md) for model authoring and guidance on adding a device.

Icons are bundled locally from Lucide 0.468.0. See the [icon licenses](assets/icons/LICENSE).
