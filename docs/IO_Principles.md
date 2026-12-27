# I/O engineering and design principles

I/O is a static, client-side peripheral tester. The workstation is the interface. A device stays in the same scene as the user moves between the desk and the test.

## Adding a device

1. Add a stable ID, name, icon, hint and prompt to `src/app/devices.ts`. Catalog order drives the dock, guided check and fallback navigation.
2. Define the primary route and guide in `src/seo/pages.ts`. Reuse the device ID for alternate entry modes. Keep the guide, measurement limits and related links in the initial HTML. Each route needs a self-referencing canonical URL.
3. Publish plain snapshots from an adapter. Connect it to focus, controls, measurements and cleanup in `DeviceInputManager`. Keep rendering code separate from capture and input sampling.
4. Add the model, anchors and hit targets in `src/scene/devices/workstation.ts`. Define framing in `src/scene/focus.ts`. Regenerate `assets/devices.gltf` with `node scripts/author-devices.mjs` after changing the mesh source. Ship indexed positions and triangles and keep authoring topology in the script.
5. Verify direct entry, history, interrupted navigation, input feedback, cleanup, compact dock overflow and fallback operation. Update the [usage guide](../README.md).

## Navigation and controls

- Keep the I/O mark, view name, Home and device dock available throughout a session. Support scene picking, direct tester switches, legacy hashes, Back and Forward. Preserve keyboard progress and controller label preferences across switches.
- Use semantic controls with accessible names, visible focus and keyboard operation. Explain icons on hover, focus and touch hold. Holding for help must suppress activation. Keep Escape available to the keyboard tester and preserve native fullscreen exit.
- Share one dock and one keyboard navigation model between rendering paths. Keep one Tab stop per dock or open picker. Move focus with the arrow keys and wait for activation before changing the test or selection. Keep navigation keys scoped to the focused controls. Match accessible names to visible labels.
- Group actions and measurements above the dock. Put longer explanations and privacy details in Info. Use an explicit selection for each guided step. Separate checked, skipped and unreviewed items. A checklist cannot establish hardware health.
- Provide usable controls on narrow screens and when WebGL2 or a browser API is unavailable. Hiding a model in the overview must leave its tester accessible.
- Load the main stylesheet from the HTML head and give inline branding intrinsic dimensions. Keep the header and guide usable while JavaScript loads.
- Determine browser support from exposed capabilities. Explain unavailable media features in the tester and results. Keep permission requests separate from capability checks. If fullscreen is blocked, keep the pixel check available and identify the limited inspection area.

## Scene and motion

- Use one persistent Three.js scene, perspective camera and render loop. Work in centimeters with X right, Y rearward and Z up. Ground devices at Z=0. Keep the studio outside device roots, hit targets and measurement bounds.
- Anchor the desk around the monitor with speakers on both sides, keyboard in front, controller on the left and mouse on the right. Parent the webcam to the monitor mount. During any test, fade surrounding hardware and its contact shadows while keeping the selected device and its feedback at full contrast. Restore the whole desk on return.
- Use warm matte clay housings, soft bevels, diffuse lighting and contact shadows. Reserve depth for hardware. Use flat light controls, graphite text, blue interaction cues and green for observed inputs. Pair color with shape or text. Keep legends, diagnostics and test patterns unlit.
- Highlight the hovered or focused device and show one clickable name beside it. Clear both during navigation. Project overlays from hardware anchors using full canvas coordinates. Keep controls and the inspection area clear.
- Move the camera between fixed devices. Reveal key legends, wheel tread, grilles and controller details on approach, including on small screens. Keep thumb caps distinct at rest. Bring out button contrast, inset rings and touchpad texture in focus.
- Interrupt motion from the current pose and detail level. Guard completion callbacks with the navigation revision. Preserve continuity on resize and restore the resting pose on return. Keep feedback immediate. Use brief transitions and static effects with reduced motion.

## Tester behavior

- Keep pressed and previously observed inputs distinct. Reset clears keyboard coverage. Derive layout targets from the illustrated key positions. Keep off-layout observations separate from the selected denominator. Advancing past a key gives no credit.
- Capture Tab only on the focused test surface when requested or when testing Tab in Press count. Escape must return focus to a visible control. Keep standalone progress separate from guided checks. The live keyboard and its summary share one set of observations for each run or retest.
- Measure simultaneous keys from distinct active codes. Count complete press and release cycles for a chosen key, excluding selection and auto-repeat. Support choosing a key without pressing it. Report differences from the planned count without diagnosing hardware. Browser shortcuts and missing keys can limit coverage.
- Share observation text and next steps between individual results and the guided checklist. Derive guidance from the measurement state. Use spacing for compact readings and sentences for explanations. Keep device access explicit and stop active playback and capture before reviewing results.
- Collect checklist observations only during a guided run. Keep decisions separate from measurements and distinguish unopened tests from missing input. Show partial results when returning to the workstation. Retest one device without losing other results. Summarize browser activity without retaining media, typed sequences or device identifiers.
- Count mouse button transitions on the test surface. Keep intervals local to one button and compare intended clicks with observed presses. Distinguish an early release from interrupted capture. Browser input cannot establish a defective switch.
- Compare sampled microphone levels against a quiet baseline on the shared frame clock. Treat sparse or interrupted sampling as incomplete. Report relative changes and peak warnings without inferring speech content, sound pressure or confirmed clipping.
- Use one gamepad snapshot for the face, shoulders and sticks. Preview labels before connection. Apply the browser's standard mapping independently of the label choice. Show indexed diagnostics for unknown layouts.
- Align the shoulder silhouette to the player's hands. Separate digital presses from trigger travel and stick clicks from movement. Preserve both axis values on diagonals. Reference rings do not establish dead zones.
- Scope controller evidence to the selected connection and layout. Sample unchanged axes on the shared clock. Keep bounded aggregates for each stick and distinguish partial, interrupted and complete checks. Use the same readings for the test panel and guided summary.
- Count trigger cycles only after release, full pull and return. Require full directional coverage before reporting circularity deviation. Treat thresholds as exercise instructions and avoid hardware verdicts.
- Keep the monitor dark outside display patterns. Preserve pattern aspect ratio and use a single controls panel across fullscreen transitions. Allow an unobstructed view and preserve progress on native fullscreen exit.
- Advance pixel checks only on an explicit visual observation. Keep user flags distinct from automatic readings. Label repaint estimates beside the frequency, retain ordinary slow intervals and discard interrupted sampling windows. Reuse the monitor texture while its dimensions stay fixed.
- Keep both speakers in frame. Anchor channel labels and playback waves to the woofers. Use short, conservative sounds with a Stop control and independent test volume. Load stereo scenes on demand and preserve their spatial mix for full playback. Route the same mono excerpt to each side for comparisons and drive feedback from the audio clock.
- Keep the listening check separate from manual playback. Play each reference once on request, withhold routing cues until both answers are in and require a replay after interruption or mute. Report the listener’s observations in the tester and guided summary without inferring a hardware fault.
- Fit webcam video beside the device on wide screens and below it on narrow screens. Preserve its aspect ratio and offer explicit mirroring.
- Distinguish reported camera settings from observed preview timing. Count video frame callbacks only during an explicit check. Use the shared clock to bound the sample and detect interruptions. Keep only timing aggregates. When callbacks are unavailable, offer visual inspection and avoid estimating frame delivery from repaint counts.

## Performance, privacy and verification

- Check the drawing context before requesting Three.js and device geometry. Keep shared controls and diagnostic data independent of the renderer. Load the scene and the compressed model in parallel. Fall back to the same tests on a 2D surface if either load fails.
- Bound startup time and decoded geometry size. Reject invalid mesh data before rendering. Late downloads must never replace an interactive fallback. Keep reload guidance independent of the application bundle.
- On graphics loss, suspend input and release media. Resume the current session on restoration without automatically requesting access. Explain the loss of results before restarting in 2D.
- Treat the authored glTF as the source of truth. Build the binary asset from it and verify exact positions and indices after decoding. Measure JavaScript, CSS and geometry together on a cold load. Check both rendering paths with `npm run verify:loading`.
- Bound pixel ratio and drawing-buffer area. Cache the shadow map for fixed housings, invalidate it on visibility or context changes and exclude individual keycaps. Reuse buffers, bound histories and sleep the settled overview until invalidated.
- Let idle testers sleep. Wake the shared clock on input and keep it running for continuous measurements, gamepad discovery, timed feedback and pending readings. Keep measurements independent of decorative redraws. Release listeners, tracks, audio and GPU resources at the appropriate lifecycle boundary.
- Request camera or microphone access only from an explicit Start action. Stop capture and audio on Stop, focus exit, backgrounding and shutdown. Ignore stale asynchronous completions. Never route microphone input to speakers.
- Interrupt active measurements when a source stops delivering data. Never count a frozen frame or a muted input as a fresh sample. Allow a recovered stream to resume preview or metering without restarting a timed check.
- Keep observations in page memory. Avoid analytics, uploads, recordings, persistent diagnostics and external runtime assets. Describe browser event delivery, repaint timing, reported track settings and digital RMS accurately. Never infer hardware availability from permission state alone.
- Run `npm test`, `npm run typecheck` and `npm run build` for application changes. Use `npm run verify` for browser behavior. Test observable behavior, lifecycle and geometry invariants. Keep generated review evidence out of the repository.
- Use `npm run verify:browsers` for compatibility changes. On physical devices, check touch controls in both orientations, source switching, interruption and recovery, background release and external input. Report browser emulation and physical checks separately.
- Validate the generated site against its published base path with case-sensitive filenames. Gate Pages uploads on unit tests, a typechecked build, static artifact validation and browser release checks. Deploy the verified files without rebuilding them.
