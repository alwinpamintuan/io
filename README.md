# I/O - Device Tester

[Open the workstation](https://alwinpamintuan.github.io/io/) to test seven peripherals in your browser. Choose a device on the desk or switch tests with the dock. Home returns to the workstation. Open **Info** for instructions and measurement limits.

## Using the workstation

- Hover over a device or focus its dock button to highlight it. Click the device or its name to start a test. Hover, focus or hold an icon for help. A long press shows help without activating the control.
- **Keyboard navigation** — Tab to the dock, then use the arrow keys to preview a device. Home and End jump to the first and last devices. Enter or Space opens the test. Select the active device again to return to its test surface. On the keyboard test, Tab normally registers and moves focus to the controls.
- Type the first letters of an option in a picker, then press Enter to select it. Escape cancels. Tab and Shift+Tab leave the picker. With **Info** open, Tab into the instructions to scroll them with the keyboard. Escape closes the guide and returns focus to Info.
- In any individual tester, open **Results** to review observations and a suggested next step. This stops active playback, camera or microphone capture. Choose **Back to test** to continue. The keyboard keeps its coverage across visits. Other individual results apply to the current visit.
- **Start guided check** walks through the devices. Choose **Checked**, **Problem** or **Skip** for each one. Switch testers at any time. **End**, Home or navigating back to the workstation opens a partial checklist. Tests you never opened are marked separately from tests that received no input.
- The checklist totals your choices and shows what the browser observed. **Troubleshoot** opens automatically for each problem and is available for any device. **Retest** reopens one device and replaces only its result. Closing the checklist with **Done** or Escape clears it. A checked item is your decision and cannot certify hardware health.
- The selected device stays in focus as the rest of the desk fades. Reduced motion shortens camera travel and keeps hover feedback static. The 3D view needs WebGL2 and native gzip decompression. If the workstation cannot load, the same tests remain available through the dock on a 2D surface.
- Each test has a shareable URL. Back and Forward work during transitions. Bookmarks using the original device hashes still open the corresponding tester.

## Tests

| Test | What to try |
| --- | --- |
| [Keyboard](https://alwinpamintuan.github.io/io/keyboard-test/) | Choose a layout in **Coverage**, compare ten deliberate taps in **Press count**, or hold a combination in **Simultaneous**. Progress stays in this tab until Reset or reload. |
| [Mouse](https://alwinpamintuan.github.io/io/mouse-test/) | Move, click and scroll above the controls with a mouse or trackpad. Each button shows its press count. Blue means held and green means released after testing. Try **Click test** or **Drag test** below. **Reset** clears the live readings. Event frequency measures delivery to the browser. |
| [Monitor](https://alwinpamintuan.github.io/io/monitor-test/) | Select **Check pixels** for a guided visual inspection, or choose from 16 patterns for color, geometry and motion. Use the arrow keys, Enter and Escape in the picker. The [refresh rate test](https://alwinpamintuan.github.io/io/refresh-rate-test/) estimates browser repaint cadence. |
| [Webcam](https://alwinpamintuan.github.io/io/webcam-test/) | Select **Start** and allow camera access. Check the picture, toggle mirroring or choose **Check motion** to measure preview timing where supported. |
| [Controller](https://alwinpamintuan.github.io/io/controller-test/) | Connect a gamepad and press a button. Select a controller if several are available. Check buttons, sticks and triggers together. Vibration is available on supported devices. |
| [Speakers](https://alwinpamintuan.github.io/io/speaker-test/) | Start at low volume. Select **Check channels**, report where you hear each tone, then compare your answers with the intended sides. Use **Channels** for manual tests and **Headphones** for full stereo scenes. |
| [Microphone](https://alwinpamintuan.github.io/io/microphone-test/) | Select **Start** to see the waveform and digital RMS level. Select **Check levels** for a 12-second comparison. Microphone input never plays through the speakers. |

### If the workstation stops loading

If the 3D assets take longer than ten seconds, the app opens the same test in 2D. If the app itself cannot start, check your connection and choose **Reload page**. You can read **Info** and follow links to other guides with JavaScript disabled.

If the graphics connection drops during a test, I/O pauses input and releases audio and video. Wait to resume in 3D, or choose **Restart in 2D** to start a fresh session on the current page. Restarting clears the session’s results. After recovery, select **Start** to reopen the camera or microphone.

### Phones, tablets and browser access

Tap the dock to switch devices. For keyboard and mouse coverage, connect the physical device. Touching the screen does not count as a mouse click. If the browser omits physical key codes, I/O can match some key labels to the illustrated layout. Those matches may differ from the physical positions on other layouts.

Use HTTPS or localhost for camera and microphone access. A phone visiting a computer's local IP address over plain HTTP may block capture. If a call or another app interrupts the input, wait for the preview or meter to return and restart the check. If it stays paused, select **Stop**, then **Start**. Speakers and microphone levels require Web Audio.

When the browser lists multiple cameras or microphones, open **Input** to choose a source or follow **System default**. Selecting a source while idle leaves capture off. Switching during capture releases the previous source and starts a new preview or meter.

### Investigating extra clicks and dropped drags

- Choose **Click test**, make 20 deliberate single left clicks on the desk and select **Finish**. Count your physical clicks independently. Compare the browser count, shortest gap and five most recent intervals. Repeat unexpected results slowly. Short intervals alone cannot identify a faulty switch.
- Choose **Drag test**, hold the left button on the desk and move a total of 300 CSS pixels. You can change direction. An early release means the browser saw the button come up before the target. Losing focus or pointer capture cancels the attempt. Repeat if the reported release surprised you.
- After a trial, choose **Live input** to see wheel and movement readings again. **Results** keeps the trial measurements until you repeat the trial, reset the mouse test or leave the tester.

### Comparing microphone levels

Stay quiet for three seconds, speak normally for five, then speak a little louder for four. Keep the microphone at the same distance. **Cancel check** returns to the live meter. **Stop** releases the input and preserves a completed comparison until you restart, switch inputs or leave. A guided checklist retains the observation for that run.

The comparison looks for a sustained rise above the quiet baseline and repeated peaks near the digital limit. Background sound, gain and browser processing can affect the result. These cues cannot establish speech clarity or prove distortion.

### Checking keys

- **Coverage** counts positions on the illustrated ANSI keyboard. Choose Full size (104), Tenkeyless (87), Compact (61 main typing positions), or Numpad (17). Other keys still register. Charcoal marks held keys, green marks observed keys, and **Next key** highlights a suggestion in amber. **Skip key** moves it to the end without adding credit.
- **Press count** lets you select a key by tapping it once or choosing it from the layout, even if it never registers. Then press and release it ten times and choose **Finish**. The selection tap and held-key auto-repeat are excluded. Selecting Tab captures it automatically. Press Escape to reach **Finish**. If the window loses focus, start a new count.
- **Simultaneous** shows the current combination and peak number held together. **Reset peak** starts a fresh trial. Release any held keys before trying again.

Choose **Capture Tab** in Coverage or Simultaneous to keep testing after a Tab press. Press Escape or choose **Release Tab** to restore navigation. Some shortcuts never reach the browser. These readings cannot confirm a faulty switch or certify rollover.

Guided checks and keyboard retests start fresh. The summary uses the same counts as the test and omits key names. Closing the checklist restores your standalone progress.

### Checking speakers and headphones

**Check channels** plays one short 440 Hz tone at a time. Choose **Left**, **Right**, **Both** or **Neither** after each tone. Use **Replay** if unsure and **Play next** when ready. Stopped or muted tones need a replay. The comparison reflects your answers. It cannot confirm the physical output or measure sound quality.

In **Channels**, tap a speaker or use **Left**, **Right**, **Both** or **Pan** to compare a one-second tone or the same three-second scene excerpt. In **Headphones**, choose a scene and press **Play 3D**. The slider adjusts only test volume. **Loop** repeats manual playback, including both directions of **Pan**. Press **Stop** to end playback immediately.

Follow the **Clockwork Bird** around your head, listen for the **Midnight Train** passing from left to right, or track the runner through the shots in **FPS Arena**. Try **Whispering Librarian** for quiet speech and paper sounds, **Submarine** for sonar echoes over a low hum and **Tiny Orchestra** for the separate instruments. Spatial cues vary by listener and headphones.

### Inspecting your display

- Select **Check pixels** to open fullscreen where available. Inspect white, black, red, green and blue at your own pace. Look for a dot that stands out in the same place across colors. Choose **Looks clear** or **Spot seen** for each field. **Back** lets you replace a choice. **End check** keeps a partial result. The summary lists the colors you flagged. Only you can judge what you see.
- **Hide controls** gives you a clear view. Move the pointer, tap the screen or press a key to bring them back. Exit fullscreen at any point without losing your place. If fullscreen is unavailable, the preview covers only part of the display. Repeat the check in fullscreen to inspect the entire panel.
- Outside a check, use the pattern menu or the previous and next arrows. On the test surface, Left and Right switch patterns and Space pauses or resumes motion. Zoom and scaling affect fine lines.
- Select **Refresh rate (Hz)** in Monitor or open **Refresh Rate Tester** and keep the tab active. The browser repaint estimate uses the median interval between animation frames over the most recent three seconds. Readings start after at least one second and ten intervals. A long interval is at least 1.5 times the median. The longest interval and count help you spot uneven timing. A gap over half a second, changing focus or resizing restarts sampling. Browser scheduling and system load can change the reading independently of the panel refresh setting.

### Checking webcam motion

Choose **Check motion** and wave slowly for five seconds. Compare visible pauses with the longest wait between preview frames, including the beginning and end of the check. Observed fps counts browser callbacks per second. Reported fps comes from the camera track settings. A busy browser or display refresh limit can affect frame delivery. If timing is unavailable, check motion visually.

**Cancel check** keeps the preview open. **Stop** releases the camera and leaves a completed reading visible. Starting again, switching sources or leaving the tester clears the local reading. The guided checklist keeps a text summary for that run. If access is blocked, allow camera access in browser settings and choose **Retry**.

### Reading the controller

Preview labels before connecting. Neutral uses 0 through 3, Xbox uses A/B/X/Y and PlayStation uses symbols. The selection lasts until reload and leaves the browser's input mapping unchanged. Unrecognized layouts show indexed readings.

Open **Live input** to choose a test. The shoulder diagram shows bumpers and trigger travel. Each stick moves with a blue outline and fills blue on click. A dash means a reading is unavailable.

- **Stick drift** — Start with both sticks untouched. After three seconds, compare the average and range of distances from zero. Jitter measures movement around each stick’s average position. Repeat after moving the sticks.
- **Return to center** — Push each stick out and let go three times, waiting for the prompt between releases. Compare the last offset with the spread, the largest distance between settled positions.
- **Circularity** — Slowly trace each outer edge. Each ring records the farthest point in each of 24 sectors. After a full turn, the percentage shows the average absolute deviation from a circle of radius one. Gate shapes vary.
- **Triggers** — Check each range. A cycle starts at 5% or less, reaches at least 95% and returns to 5% or less.
- **Buttons** — Press the remaining buttons. A browser-reported press counts even if you release it quickly. Some system buttons may be reserved. After Reset, release held buttons before pressing them again.

Buttons and triggers update throughout the controller visit. Reset clears only the selected check. Finish stops a stick check early and marks it partial. Retry replaces that attempt. Switching controllers or leaving the tester starts a fresh session. Unknown mappings support Live input and Buttons with numbered channels.

These readings reflect browser input after any firmware or driver processing. They cannot establish hardware faults, measure dead zones or calibrate your controller.

## Privacy

Observations and checklist choices stay in page memory. I/O has no analytics, recordings, uploads or persistent diagnostic storage. Only the camera and microphone Start buttons request media access. Stop, switching tests, leaving the page or moving it to the background releases active streams and audio.

## Development

Use Node.js 22.12 or newer. Run `npm ci` and `npm run dev`, then open the local URL. Camera and microphone access require localhost or HTTPS. Embedded deployments may also need iframe permissions.

```sh
npm test
npm run build
npx playwright install chromium
npm run verify
```

The build includes `npm run typecheck`. Use `npm run preview` to inspect the built site. The lockfile pins Playwright. To use an existing installation, set `IO_PLAYWRIGHT_PATH` to its package and `IO_CHROMIUM_PATH` to the browser executable.

Run `npm run verify` after building. It starts local servers and simulates device input. Check physical hardware separately. Use `npm run verify:loading` for the production asset budgets, idle frame checks and 2D fallback scenarios. Use `npm run verify:accessibility` for keyboard navigation and focus in both views.

For the browser matrix, install the matching engines with `npx playwright install chromium firefox webkit` and run `npm run verify:browsers`. The same compatibility checks run in Chromium as part of `npm run verify`. Set `IO_BASE_URL` to the local development URL to check startup before JavaScript runs, touch navigation, orientation changes, permission errors and fallback behavior against the live app.

## Publishing

Pull requests and pushes to `main` run unit tests, build the site and verify the generated files and browser behavior. Only successful runs on `main` can deploy to GitHub Pages. To check a local build, run `npm run verify:deployment` for routes, metadata, links and assets, then `npm run verify:release` for the Chromium checks. Both are included in `npm run verify`. Use `npm run verify:recovery` to exercise download failures and graphics recovery separately.

For another static HTTPS host, update `SITE_URL` in `src/seo/pages.ts`, rebuild and publish all of `dist/`. The build generates the homepage, eight test routes, rich previews, sitemap and robots file. The routes work without server rewrites.

After changing the desk artwork, build, run `node scripts/create-social-preview.cjs`, then rebuild to include the new preview. See [engineering and design principles](docs/IO_Principles.md) for model authoring and guidance on adding a device.

Icons are bundled locally from Lucide 0.468.0. See the [icon licenses](assets/icons/LICENSE).
