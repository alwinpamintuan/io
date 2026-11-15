# I/O engineering and design principles

I/O is a static, client-side space for testing devices. The workstation is the interface: select a device in the scene or persistent icon dock, test it in focus, and return through the persistent home control. The I/O mark and current-view label provide orientation. Keep test actions together on a consistent control shelf and diagnostic information compact and legible.

## Product and interaction

- Support keyboard, mouse, monitor, webcam, controller, audio output, and microphone as distinct testers.
- Make the workstation expressive and immediately explorable. Focus reveals the selected device's controls and observations without replacing its scene object. Keep the icon dock visible in every view so switching testers never requires a trip home.
- Use one coherent icon family for navigation and actions. Explain controls before activation with tooltips on hover and keyboard focus, and touch-and-hold help that does not activate the action. Keep persistent text for useful values, orientation, and test status; reveal option names inside opened pickers. Use a named picker for monitor patterns.
- Preserve legacy hash deep links, real static tester entry routes, browser Back/Forward, interruption during transitions, and an exact return to the resting workstation. In-app route navigation retains one shared scene and session state; refresh-rate entry uses the existing monitor timing tester.
- Make selection and controls accessible through semantic HTML, visible focus, descriptive labels, and keyboard operation. Expose device navigation on narrow screens and in the WebGL fallback.
- Preserve the minimal workstation by keeping tester descriptions and privacy information in a collapsed Info disclosure. Generate each entry page's semantic guide, unique metadata, self-referencing canonical and ordinary related-test links from one shared SEO configuration. Keep the guide in the initial HTML and usable with keyboard navigation. Hashes are compatibility links, not canonical search pages. Keep capabilities and privacy claims aligned with actual behavior; do not add analytics or thin guide pages for search traffic.
- Escape remains testable keyboard input. Use explicit home navigation; native fullscreen exit retains its browser behavior.
- Keyboard tested-key progress lasts for the page session, across focus changes, until Reset. Reserved browser or operating-system shortcuts cannot be guaranteed.
- Controller display legends are presentation preferences. Standard mapping determines physical controls; unknown mappings use indexed diagnostics without implying a standard layout.
- Monitor patterns are inspection tools. Keep their controls usable in fullscreen and preserve the test surface's aspect ratio.
- Show webcam video in an adjacent viewing frame on wide screens and a separate frame below the camera on narrow screens, with contain-fit video and an explicit mirror preference. The camera remains mounted on the monitor. Keep preview placement separate from the common action shelf.

## Visual design and space

Prioritize coherent projection, silhouette, occlusion, grounding, line hierarchy, motion continuity, then fine detail.

- Write the public name as I/O and use consistent “I/O - Device Tester” page titles. Use a flat, filled graphite monogram with a negative-space slash and O counter; preserve its legibility at favicon size. Keep logo motion limited to brief, interruptible press feedback. Describe actions plainly and place measurement limits beside the relevant test in Info.

- Use a light pearl and graphite studio with a soft procedural WebGL light field, neutral hardware, and functional dark surfaces. Keep the workstation prominent. Keep the workstation comfortably below the header, with a clear lower area for navigation and test actions. Smooth authored forms, readable silhouettes, and subtle seams carry the design.
- Use frosted functional surfaces for the header, dock, and control shelf. Preserve readable graphite text and icons, use system sans-serif for interface chrome and monospace for measurements, and keep picker options on a heavier surface. Provide solid alternatives for unsupported backdrop filtering, reduced transparency, and increased contrast.
- Keep the monitor as the anchor, speakers balanced around it, keyboard in front, controller to the left, and mouse to the right. Give the cluster breathing room while keeping devices visually connected.
- Use a short, visibly connected monitor support, grounded speakers and microphone, an integrated mouse shell, and readable controller controls.
- Let matte diffuse shading define volume under one fixed upper-left directional light and ambient fill. Outer contours are stronger than seams; construction marks and small details remain subordinate. Keep ink, legends, diagnostic graphics, and monitor test surfaces unlit. Avoid dense blueprint grids, ornamental callouts, and photorealistic lighting.
- The monitor may show a sparse calibration motif at rest; inspection patterns replace it completely.
- All devices share one projection and world coordinate system. Units are centimeters: X right, Y rearward, Z up. Ground resting devices directly on a continuous shadow-receiving studio surface at Z=0. Keep the environment outside device roots, hit targets, and diagnostic bounds.
- Keep canonical device roots separate from focus transforms and diagnostic anchors. Parent the webcam to its monitor mount. Resting contact shadows stay on their supports when a device lifts.
- Anchor overlays and controller scopes to actual world geometry. Preserve clear silhouettes and avoid annotation overlap with controls.
- Keep overview free of permanent viewport frames and background drafting. Hover or keyboard focus reveals one device label and its sparse, low-contrast field anchored to hardware geometry. Labels activate the same tester as the device and remain reachable by pointer. Hide overview annotations during focus and transitions.
- Ground device bodies with a single bounded soft shadow map and restrained contact shadows on their supports. Keycaps do not cast individual shadows. Inspection modes isolate the hardware, and lighting never alters monitor patterns or diagnostic colors.
- Optional device visibility is a presentation policy, separate from availability evidence. Keep core workstation objects and accessible testers; reframe reduced overviews modestly without moving canonical roots. Do not infer precise hardware presence from browser support or permission state.
- Keep exact dimensions, camera poses, and line widths in the source, rather than duplicating tuning constants in documents.

## Motion

- Move one shared camera continuously between overview and focus. Keep hover cues brief and restrained; avoid bounce, idle floating, and decorative motion.
- The shader light field may shift with camera navigation; it is static at rest and under reduced motion. Keep it in the shared renderer and avoid separate clocks or continuous idle redraws.
- Let the dock selection move continuously between devices. Use short, interruptible press and picker feedback anchored to controls, with immediate keyboard help and reduced-motion alternatives. Keep blur bounded to functional UI layers.
- Keyboard navigation lets camera orientation lead the approach, then settles both together without a stop. Keep focused hardware close to its support.
- Interrupt transitions from the current pose, with explicit state and revision guards. Resizing must preserve continuity.
- Input feedback is immediate and restrained. Camera choreography must not delay testing or fabricate device activity.
- Reduced motion uses brief controlled transitions and static input feedback. Show focus diagnostics when placement is stable and restore exact resting transforms on return.

## Engineering

- Use one persistent Three.js scene, one shared world, one perspective camera, and one application render loop. Never recreate devices when entering focus.
- Frame hardware above the action shelf while rendering the studio continuously behind the interface. Keep screen projection, pointer picking, and video anchors in the full canvas coordinate system.
- Device adapters publish plain snapshots and never manipulate Three.js objects. Scene presentation consumes those snapshots.
- Use explicit application state and transition revisions. Poll active devices through the shared clock; bound histories and reuse geometry buffers.
- Retain TypeScript, Three.js, and small semantic DOM controls. Avoid large UI frameworks, dashboard/card layouts, unnecessary dependencies, and backend services.
- Cap pixel ratio and skip idle redraws. Keep scene resources reusable and cleanup symmetric, including listeners, tracks, audio, pending requests, and context recovery.
- Feature-detect browser APIs and provide usable fallback controls when rendering or a device capability is unavailable.
- Keep authored mesh source and baked assets together; regenerate assets with `node scripts/author-devices.mjs` when control points change. Run `npm test`, `npm run typecheck`, and `npm run build` for application changes. Tests protect behavior and geometry invariants, not incidental screenshots or implementation details.
- Keep automated coverage focused on app behavior: device lifecycles, navigation, session continuity, rendering invariants and fallback controls. Group related input cases into behavior scenarios. Do not add unit assertions for authored SEO copy, metadata formatting, sitemap entries or social-image dimensions.

## Privacy and measurement honesty

- Camera and microphone access starts only from explicit Start controls. Selection alone must never request permission.
- Stop, leaving focus, backgrounding, and shutdown release media and audio. Canceled asynchronous requests cannot reactivate a device.
- Keep observations in page memory. No analytics, uploads, recordings, persistent diagnostic storage, or external runtime assets.
- Never present browser-derived measurements as direct hardware telemetry. Mouse event frequency is browser delivery; repaint cadence is browser timing; track settings are reported settings; microphone RMS is digital amplitude, not calibrated sound pressure.
- Keep microphone input separate from output testing and never feed it into speakers. Use conservative, short output tones and an explicit Stop control.
