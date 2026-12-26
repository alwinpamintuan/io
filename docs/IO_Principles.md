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
- Group actions and measurements above the dock. Put longer explanations and privacy details in Info. Use an explicit selection for each guided step. Separate checked, skipped and unreviewed items. A checklist cannot establish hardware health.
- Provide usable controls on narrow screens and when WebGL2 or a browser API is unavailable. Hiding a model in the overview must leave its tester accessible.

## Scene and motion

- Use one persistent Three.js scene, perspective camera and render loop. Work in centimeters with X right, Y rearward and Z up. Ground devices at Z=0. Keep the studio outside device roots, hit targets and measurement bounds.
- Anchor the desk around the monitor with speakers on both sides, keyboard in front, controller on the left and mouse on the right. Parent the webcam to the monitor mount. During any test, fade surrounding hardware and its contact shadows while keeping the selected device and its feedback at full contrast. Restore the whole desk on return.
- Use warm matte clay housings, soft bevels, diffuse lighting and contact shadows. Reserve depth for hardware. Use flat light controls, graphite text, blue interaction cues and green for observed inputs. Pair color with shape or text. Keep legends, diagnostics and test patterns unlit.
- Highlight the hovered or focused device and show one clickable name beside it. Clear both during navigation. Project overlays from hardware anchors using full canvas coordinates. Keep controls and the inspection area clear.
- Move the camera between fixed devices. Reveal key legends, wheel tread, grilles and controller details on approach, including on small screens. Keep thumb caps distinct at rest. Bring out button contrast, inset rings and touchpad texture in focus.
- Interrupt motion from the current pose and detail level. Guard completion callbacks with the navigation revision. Preserve continuity on resize and restore the resting pose on return. Keep feedback immediate. Use brief transitions and static effects with reduced motion.

## Tester behavior

- Keep pressed and previously observed inputs distinct. Reset clears keyboard coverage. System shortcuts and missing keys can limit coverage.
- Use one gamepad snapshot for the face, shoulders and sticks. Preview labels before connection. Apply the browser's standard mapping independently of the label choice. Show indexed diagnostics for unknown layouts.
- Align the shoulder silhouette to the player's hands. Separate digital presses from trigger travel and stick clicks from movement. Preserve both axis values on diagonals. Reference rings do not establish dead zones.
- Keep the monitor dark outside display patterns. Preserve pattern aspect ratio and fullscreen controls.
- Keep both speakers in frame. Anchor channel labels and playback waves to the woofers. Use short, conservative sounds with a Stop control and independent test volume. Load stereo scenes on demand and preserve their spatial mix for full playback. Route the same mono excerpt to each side for comparisons and drive feedback from the audio clock.
- Fit webcam video beside the device on wide screens and below it on narrow screens. Preserve its aspect ratio and offer explicit mirroring.

## Performance, privacy and verification

- Bound pixel ratio and drawing-buffer area. Cache the shadow map for fixed housings, invalidate it on visibility or context changes and exclude individual keycaps. Reuse buffers, bound histories and sleep the settled overview until invalidated.
- Sample active devices on the shared clock. Keep measurements independent of decorative redraws. Release listeners, tracks, audio and GPU resources at the appropriate lifecycle boundary.
- Request camera or microphone access only from an explicit Start action. Stop capture and audio on Stop, focus exit, backgrounding and shutdown. Ignore stale asynchronous completions. Never route microphone input to speakers.
- Keep observations in page memory. Avoid analytics, uploads, recordings, persistent diagnostics and external runtime assets. Describe browser event delivery, repaint timing, reported track settings and digital RMS accurately. Never infer hardware availability from permission state alone.
- Run `npm test`, `npm run typecheck` and `npm run build` for application changes. Use `npm run verify` for browser behavior. Test observable behavior, lifecycle and geometry invariants. Keep generated review evidence out of the repository.
