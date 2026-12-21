# Lessons Learned

---

## Lesson: Per-frame Zustand Updates Cause Continuous Re-renders

**Problem:**
`Planet.useFrame` called `setPlanetPosition` (a Zustand setter) 60 times/second per planet.
With 5 planets that is 300 Zustand state updates per second, causing every subscribed component to re-render on every frame.

**Root Cause:**
Putting mutable, high-frequency data (world positions) into reactive state (Zustand) is the wrong tool.
Zustand state is for data that should trigger UI re-renders when it changes.
Planet positions in a `useFrame` loop do not need to trigger re-renders.

**Correct Pattern:**
Use a module-level mutable object (`planetRegistry.js`) as a plain JS reference store.
Planet components write to it directly in `useFrame`.
Camera handlers read from it synchronously when needed.
No React subscriptions, no re-renders.

**Rule:**
Never put per-frame 3D data into Zustand. Use a module-level ref or plain object for anything that changes every animation frame.

---

## Lesson: pendingNavTarget Must Be Cleared After Consumption

**Problem:**
After: surface menu → liftoff → orbit → star core → back to orbit,
`pendingNavTarget` was still `'star'`. The `useEffect` in `SceneManager` re-fired
when stage returned to ORBIT, immediately sending the camera back to star core in a loop.

**Root Cause:**
The value was set once (on surface menu click) but never cleared.
The `useEffect` had no guard against re-consumption on subsequent stage changes.

**Correct Pattern:**
Call `setPendingNavTarget(null)` immediately before starting the animation it triggers.
This ensures the value is consumed exactly once regardless of how many times
the stage transitions through ORBIT.

**Rule:**
Any "intent" value set before a multi-step async sequence must be cleared
at the moment it is consumed, not at the end of the sequence.

---

## Lesson: Remove Stale Imports After Refactoring

**Problem:**
`OrbitScene.jsx` imported `STAGE` from the store but did not use it after
`useFlightMode` was extracted to its own hook. Linter flagged it.
`StarCorePanel.jsx` imported `THREE` and `flyCamera` that were never used.

**Root Cause:**
Stale named imports left over after moving logic out of the component.

**Rule:**
After any refactor, scan imports for names no longer referenced in the file and remove them.

---

## Lesson: Stage Transitions Require Explicit Camera Return Animation

**Problem:**
When exiting STAR_CORE or PLANET back to ORBIT, the camera remained at the close-up
position (near the star or planet). The OrbitScene's `useEffect([camera])` only fires on
mount — since OrbitScene never unmounts between ORBIT/STAR_CORE/PLANET transitions,
the camera was never returned to the orbit overview position.

**Root Cause:**
Assuming the scene lifecycle (mount/unmount) would handle camera state. It doesn't —
OrbitScene stays mounted for all three stages so its camera setup effect never re-fires.

**Correct Pattern:**
In `SceneManager`, track `prevStageRef`. When stage transitions to ORBIT from
STAR_CORE or PLANET, explicitly call `flyCamera` back to the orbit position `(0, 55, 20)`.

**Rule:**
Never rely on component mount/unmount to drive camera transitions if the component
remains mounted across multiple stages. Always drive camera explicitly from the stage manager.

---

## Lesson: Easter Egg Key Sequences Should Stop Accumulating After Unlock

**Problem:**
The flight mode key sequence buffer kept accumulating arrow key presses even after
flight mode was already unlocked. Arrow keys used for flight movement would keep
triggering sequence checks unnecessarily.

**Root Cause:**
No guard on the sequence check — it ran on every keydown regardless of state.

**Correct Pattern:**
Wrap the flight sequence logic in `if (!flightModeUnlocked)` so it only runs before the mode is active.

**Rule:**
One-time unlock sequences must be disabled after they fire.

---

## Lesson: Full Store Subscription in useStore() Without Selector

**Problem:**
`StarField.jsx` used `const { visualMode } = useStore()` — destructuring from the full store.
Every Zustand state change (HUD prompts, stage changes, admin open/close) caused StarField to re-render,
even though it only depends on `visualMode`.

**Root Cause:**
Calling `useStore()` without a selector function subscribes to the entire store.
Zustand's selector pattern `useStore((s) => s.visualMode)` only triggers re-renders when that specific slice changes.

**Rule:**
Always use selector functions with Zustand: `useStore((s) => s.field)`, never `useStore()` or `const { field } = useStore()`.

---

## Lesson: Animation Spec Requires Explicit Motion on Static Elements

**Problem:**
The animation spec required distant planets to slowly orbit, distant orbit rings to rotate,
menu items to fade in sequentially, and a camera idle drift on the surface. All of these
were implemented as static renders with no animation.

**Root Cause:**
Static meshes were placed correctly but never given `useFrame` loops for motion.
HTML menu items rendered instantly without staggered CSS transitions.

**Correct Pattern:**
Every visible element in a cinematic scene should have intentional motion, even if minimal.
Wrap groups in `useRef` + `useFrame` with very slow rotation. Use CSS transition-delay for staggered UI reveals.

**Rule:**
When a spec says "slowly orbit" or "subtle drift", always add explicit per-frame animation — never leave 3D elements static.

---

## Lesson: Cockpit Transitions Must Stay In-World

**Problem:**
The About cockpit flow was split between scene-mounted geometry and overlay-style UI/fade behavior, which made the transition feel like a popup instead of entering the rocket interior.

**Root Cause:**
Transition ownership was spread across multiple layers (global scene mounts and UI overlays), so camera choreography and interior reveal were not fully world-space.

**Correct Pattern:**
Keep cockpit transition choreography in one world-space scene controller (`CockpitScene`): animate hatch, move camera through the hatch, power up interior lighting, then reveal a single in-cabin console surface.

**Rule:**
For narrative 3D transitions, avoid fullscreen overlay teleport/fade UX and keep motion/UI integrated with scene meshes and camera paths.

---

## Lesson: Point Light Intensities Must Account for Physical Falloff

**Problem:**
The cockpit interior rendered as a giant blown-out cyan slab. Every surface near a
point light was overexposed into unrecognizability, destroying the entire scene.

**Root Cause:**
three.js r155+ uses physically-correct lighting: point light contribution is
`intensity / distance²`. Interior lights sat 0.2–1 m from surfaces with intensities
of 0.6–2.0, giving effective multipliers of 5–45×. Values that look fine at
room-scale distances (3–10 m) nuke close-quarters interiors.

**Correct Pattern:**
For small interiors, keep point lights ≥0.4 m from the nearest surface and use
intensities in the 0.1–0.5 range (ramped by a power factor). Use material
`emissive` for glow accents instead of cranking light intensity.

**Rule:**
When lighting a scene, estimate `intensity / nearestDistance²` for every point
light — if it is much greater than ~2, the surface will blow out.

---

## Lesson: Nested Interiors Must Hide the Exterior Shell

**Problem:**
Even after fixing lighting, the cockpit view was filled by a huge pale surface:
the rocket's own exterior hull. The interior set (2.8 m wide) is far larger than
the rocket model (~1 m diameter) it is nominally "inside", so the camera inside
the interior was simultaneously inside/behind the hull meshes.

**Root Cause:**
Two mutually-exclusive representations (small exterior prop, large interior set)
were rendered at the same time at the same origin.

**Correct Pattern:**
Treat exterior and interior as swappable stage props: hide the exterior
(`showCraft={!cockpitVisible}`) at the moment the entry animation reveals the
interior, and restore it on exit.

**Rule:**
When an interior set is larger than its exterior prop, never render both at once —
swap them at the camera-crossing moment of the transition.

---

## Lesson: Scene Swaps Must Not Leave Stale Duplicate Props

**Problem:**
During liftoff, two rockets were visible: the animated `RisingRocket` ascending and
the static `Spacecraft` still parked on the ground. The `showCraft={!altMode}` flag
was inverted — it kept the static craft in normal mode, exactly when the animated
replacement was also rendered.

**Root Cause:**
A replacement prop (animated rocket) was added without removing the original in the
same code path, and the hide flag was reasoned about backwards.

**Rule:**
When one scene renders another scene with a "replacement" prop (animated stand-in),
the original must be hidden in *all* modes where the stand-in exists — write the
flag from the stand-in's perspective (`showCraft={false}` because RisingRocket
always renders), not from the mode's.

---

## Lesson: drei Html Defaults Render Above All Fixed UI

**Problem:**
Planet name labels floated on top of the Star Core and Project panels
(e.g. "AUTO TURRET SENTRY" overlapping the About panel).

**Root Cause:**
drei's `<Html>` assigns z-index from its default `zIndexRange` `[16777271, 0]` —
astronomically higher than the app's fixed-position UI (zIndex 20–100).

**Rule:**
Always pass an explicit `zIndexRange` to drei `<Html>` (e.g. `[20, 0]`) so
in-world labels sit *below* HUD/panel chrome.

---

## Lesson: Backlit Terrain Needs a Fill Light or It Reads as Holes

**Problem:**
A dune hemisphere placed between the camera and the horizon star rendered as a
pitch-black blob "hole" in front of the sun; crater rings read as floating black
arcs.

**Root Cause:**
The only strong light came from behind the terrain (the star), so camera-facing
faces received no light, and dark matte materials went fully black against a
bright background.

**Correct Pattern:**
Move set-dressing out of the star's sightline, add a faint warm "bounce" fill from
the camera side, and lighten materials that will only ever be seen in silhouette.
For glow shells, use `AdditiveBlending` + `depthWrite={false}` and stacked
decreasing-opacity shells so glows brighten rather than gray-out the sky.

**Rule:**
Any object between the camera and the key light needs either a fill light,
an emissive tint, or relocation — verify silhouettes with a screenshot.

---

# Rebuild lessons (2026-11)

## Lesson: three.js light intensities are physical — "2" is dim
**Problem:** Rim/kicker lights at intensity 1–3 produced no visible rim on props; scenes looked flat and cool.
**Root cause:** Since r155 Lambert output is `albedo × intensity × N·L / π`. Intuition from legacy lighting is ~3× too low.
**Correct pattern:** Budget lights in π-units (a white surface reaches 1.0 at intensity ≈ π) and judge by screenshot, not by number.
**Rule:** When a light "does nothing", compute `albedo × I × N·L / π` before touching anything else.

## Lesson: fill/kicker lights without shadows erase ground shadows
**Problem:** Long dramatic shadows vanished after adding rim kickers.
**Root cause:** Unshadowed lights at ~20° elevation lit the ground more than the shadow-casting key did.
**Correct pattern:** Keep unshadowed accent lights nearly horizontal (≈3°) so they catch vertical faces and edges but contribute almost nothing to flat ground.
**Rule:** Any light that cannot cast shadows must be aimed so it barely touches the main shadow-receiving surface.

## Lesson: refs for DOM anchored to 3D must be callback refs when the element mounts late
**Problem:** The cockpit console never appeared on the physical screen.
**Root cause:** `useEffect(() => bind(ref.current), [])` ran while the component still returned `null` (content not loaded), so nothing was ever registered.
**Rule:** If a component can return `null` on first render, register its elements with a callback ref, never a mount effect.

## Lesson: screen-space derivative bump must be scaled by pixel footprint
**Problem:** Planets rendered as blocky, sparkling mosaics.
**Root cause:** `dFdx/dFdy` bump on high-frequency procedural height is evaluated per 2×2 quad; when one pixel spans a lot of surface the gradient is noise.
**Correct pattern:** Fade relief by `length(dFdx(worldPos)) / radius`, and give smooth bodies (gas giants) zero relief.
**Rule:** Never ship derivative-based bump without a footprint fade.

## Lesson: a bake blocker can be an innocent "glass" mesh
**Problem:** The star-light bake of the cockpit was completely black.
**Root cause:** The window glass box had an opaque glossy material and sat in the opening.
**Rule:** Set `hide_render = True` on glazing/helper meshes before baking; verify with a lights-off preview render first.

## Lesson: gate the load screen on rendered frames, not on mount
**Problem:** Labels and camera were wrong for the first seconds in fresh sessions.
**Root cause:** `sceneReady` fired on mount; the first real frames then stalled on shader compilation with stale camera matrices.
**Rule:** Lift the loader only after N frames have actually been drawn.

## Lesson: long heredocs through the Bash tool break on apostrophes
**Problem:** Multi-line `python - <<'EOF'` / `cat > file <<'EOF'` commands failed with "unexpected EOF".
**Rule:** Write scripts and source files with the Write tool; keep shell heredocs short and apostrophe-free.

## Lesson: verify which CLI binary a tool resolves to
**Problem:** Codex rejected every model.
**Root cause:** The `codex` on PATH was an old CLI; the desktop app bundles a newer one.
**Rule:** When a delegated tool fails on capability, check for a newer bundled binary before giving up on the tool.

## Lesson: never read a baseline back from objects a frame loop also writes
**Problem:** The sun (and all surface lights) randomly went dark between runs; the ground rendered almost black.
**Root cause:** Baseline intensities were captured in a passive `useEffect`; the R3F frame loop sometimes ran first, wrote `0` (baseline not yet known), and the effect then recorded zero as the baseline.
**Correct pattern:** Keep baselines as constants (or `userData` set at creation) and derive per-frame values from them.
**Rule:** A value that a frame loop overwrites must never be the source of truth for its own baseline. Measure pixels when a regression looks "random": numbers exposed that the same URL gave different brightness.

## Lesson: clamp before pow() in shaders
**Problem:** Large black rectangles appeared in launch frames.
**Root cause:** Simplex noise can overshoot [-1, 1]; `pow(negative, x)` is NaN, and the bloom mip chain smears one NaN pixel into a rectangle.
**Rule:** Every `pow()` whose base comes from noise or interpolation gets `clamp(..., 0.0, 1.0)` / `max(..., 0.0)` first.

## Lesson: shader helpers must be inserted into the right stage, and captures must fail on console errors
**Problem:** Planets silently failed to compile (helper pasted into the vertex shader; later `modelMatrix` used in the fragment stage), and my grep filter hid the errors.
**Rule:** After any shader edit run the capture harness and read its error count; it now exits non-zero on real console errors and ignores only the known benign HLSL warnings.

## Lesson: offset a look-at point along the camera, not along a world axis
**Problem:** Raising the phone system map by moving the look-at point along the system Z axis also pushed the map sideways and off the right edge.
**Root cause:** The overview is turned 24 degrees in azimuth, so a world-axis offset is not vertical on screen.
**Correct pattern:** Offset along the camera's own ground-projected direction (`sin(az), 0, cos(az)`), scaled by camera distance so zoom keeps the framing.
**Rule:** Any framing offset is expressed in the camera's basis, never in world axes.

## Lesson: a phone view needs its own layout, not the desktop one made smaller
**Problem:** The phone system view was a small diagram floating between empty bands, with a two-column list whose colour swatches did not identify planets.
**Correct pattern:** Split the screen on purpose: map in the upper part, a one-column numbered list below, and the same numbers as badges on the map.
**Rule:** For every portrait shot decide what fills each third of the screen before tuning the camera.

## Lesson: point sprites without a texture are squares
**Problem:** The departing lander showed as a white square once the point size went above a few pixels.
**Rule:** Any `Points` larger than about 3 px gets a round, soft `map`.

## Lesson: label slots need sides as well as corners
**Problem:** With 12 planets one ringed planet near the star had no label.
**Root cause:** Every candidate position was a corner; a planet boxed in above and below had no free corner.
**Rule:** Keep left/right slots in the candidate list and re-check the 12-project stress capture after any label change.

## Lesson: a capture can look right by coincidence
**Problem:** The flight start looked good beside a big planet, then showed a dark limb after another planet's phase was edited.
**Root cause:** The ship spawned on the night side of the first planet; an unrelated neighbour happened to fill the frame.
**Correct pattern:** Spawn on the sunward side, heading past the lit face, computed from the planet's own position.
**Rule:** After changing content, re-capture every view that depends on body positions.

## Lesson: an emission strength of zero exports as a black emissive colour
**Problem:** The lander's open hatch stayed a black rectangle although the code drove `emissiveIntensity` up.
**Root cause:** The Blender material was authored with emission strength 0 (driven at runtime). glTF stores colour times strength, so the exported emissive colour was black and no intensity could light it.
**Correct pattern:** Set the emissive colour at runtime for any material whose strength is animated, or export it with a non-zero strength.
**Rule:** After wiring a runtime-driven glow, look at it lit at least once in a capture.

## Lesson: do not capture while a GPU bake is running
**Problem:** Screenshot runs timed out and reported a loader error during the cockpit light bake.
**Root cause:** Cycles on the GPU starves the browser's WebGL context on a single integrated GPU.
**Rule:** Queue captures and frame-rate measurements after bakes; use bake time for work that needs no rendering.

## Lesson: on a narrow screen, narrow the hardware instead of cropping it
**Problem:** On phones the cockpit display was pushed in until its bezels left the frame, so the content read as a web panel.
**Correct pattern:** Export the display housing as its own node and scale it in width for portrait; the DOM panel follows the scaled screen mesh, so real bezels stay in view at the same reading size.
**Rule:** When a physical screen cannot fit a viewport, change the prop for that viewport rather than the framing.

## Lesson: lettering in a baked scene should be geometry
**Problem:** Key legends and stencils would be a blur at light-map texel density.
**Correct pattern:** Convert text to thin meshes with their own flat material; each letter bakes to a flat colour and stays crisp at any distance.

## Lesson: to split one part out of a baked mesh, join it last and cut by face index
**Correct pattern:** Join the room first, append the part, remember the face count before the append; after unwrapping and baking, select faces with index >= that count and separate. UVs and baked texels are untouched.

## Lesson: shader compile time is part of the performance budget
**Problem:** After the planet shader was enriched, the page froze for about 35 seconds shortly after the menu appeared (98% of main-thread time inside `getProgramInfoLog`); the phone click-through timed out on the first tap.
**Root cause:** One fragment shader carried every planet type behind `if (uType == ...)` on a uniform, with 27-iteration loops called from nine places. The Windows shader compiler unrolls and inlines all of it, and three.js blocks on the link the first time a program is drawn, which for off-screen bodies is whenever they first come into view.
**Correct pattern:** (1) make the type a compile-time constant (`defines`), so each type is its own small program; (2) keep loop bodies small (8 cells instead of 27); (3) compile every program behind the loading screen with `compileAsync`, including stand-ins for hidden objects, against a render target of the same kind the scene is really drawn into; (4) lift the loader only when that has finished.
**Rule:** After any shader change, run `node tools/qa/shader-links.mjs` and confirm nothing links slowly after the loader lifts.

## Lesson: frame rates are only comparable when the machine is in the same state
**Problem:** Home appeared to drop from 60 to about 44 fps after the art pass; an hour went into profiling content that was not the cause.
**Root cause:** Two things outside the build: the desktop app's own preview pane was rendering the same 3D site and using about half the GPU, and later the laptop went onto battery, which paces every view at about 46 fps whatever is drawn.
**Correct pattern:** Before measuring, check that no other process is using the GPU and that the machine is on mains power; record both next to the number. Park any live preview of the site on a static page.
**Rule:** A frame-rate claim without the power state and GPU idle check written beside it is not evidence.

## Lesson: adaptive resolution must judge against the device's own pace
**Problem:** With fixed bounds (below 50 fps = struggling), a browser capped at about 46 fps would be stepped down to the lowest resolution for no gain.
**Correct pattern:** Bounds relative to the fastest pace the device has shown (`rate * 0.82 .. rate * 0.96`, capped at 50..58), and a defined fallback (lowest size) when the monitor keeps flipping.

## Lesson: a cue that appears on overflow must not change the size of the thing that overflows
**Problem:** On the small phone display a short status always showed "Scroll for more": the cue's own row shrank the reading area, which created the overflow that kept the cue visible.
**Correct pattern:** When the footer holds only the cue, float it over the corner instead of giving it a layout row.
**Rule:** Check both stable states of any "show X when Y overflows" rule.

## Lesson: an outside reviewer's scores have a noise floor
**Problem:** Seven rounds of independent screenshot review moved between 3.3 and 4.0 and stayed there while visible defects were being fixed; consecutive rounds asked for opposite things (finer star detail, then "too hairlike").
**Rule:** Use each round for its concrete, checkable findings; do not chase the number or a note that reverses the previous one, and report the plateau as it is.

## Lesson: read what a library counts before building on its fallback
**Problem:** After adding "on fallback, use the lowest resolution", cheap views ran at 1344x756 on a fast machine.
**Root cause:** drei's `PerformanceMonitor` increments its flip counter on every incline as well as every decline, even when the factor is already at the top, so a steady 60 fps reaches the flip limit and fires the fallback.
**Correct pattern:** A purpose-built scaler in a few lines: start at the top, step down on missed refreshes, remember the failed size as a ceiling, never go back above it.
**Rule:** Read the source of any counter or threshold you hang behaviour on; and check the settled canvas size, not only the fps, when testing a scaler.

## Lesson: "even frame times" does not mean "paced by the system"
**Problem:** The scaler treated low but even frame times as a battery-saver cap and did nothing; home was actually locked at half the refresh rate (even 33 ms frames) by GPU load.
**Correct pattern:** Take the device's pace from the fastest interval it has shown: 16.7 ms seen anywhere means 60 Hz is available and 33 ms is a miss; a paced browser never shows the short interval.


## Lesson: centred content in a scroll box loses its top when it overflows
**Problem:** With the real project text, the probe display opened mid-paragraph on desktop and laptop: the title and first lines sat above the scroll origin and could not be scrolled to.
**Root cause:** `.project__inner` scrolls and centred its grid tracks (`align-content: center`). Overflow then spills equally above and below, and a scroll container cannot reach the part above. The placeholder entries were short enough never to overflow, so every earlier capture looked fine.
**Correct pattern:** `align-content: safe center` (with plain `center` declared first as the fallback), and for long entries anchor the image column to the top beside the title instead of centring it against the text.
**Rule:** Test every content screen with the longest real entry, not the sample one: run `node tools/qa/panels.mjs` after any content or panel CSS change.

## Lesson: QA checks should read their expectations from the content they test
**Problem:** After the real content landed, the journey and admin checks failed although the site behaved correctly: they expected exactly six projects and one exact URL string.
**Correct pattern:** Derive counts from the published `portfolio.json`; compare URLs without a trailing slash.
**Rule:** A test that breaks when the owner edits content is testing the content, not the code.

## Lesson: a light inside a group that hides recompiles every shader in the scene
**Problem:** Transitions froze: about 0.6 s in Chrome and 1 to 1.7 s in Firefox in the middle of the launch, when entering the cockpit, when opening the first project and on the way back to the home planet.
**Root cause:** The engine's point light was a child of the lander, and the lander (and the whole surface set) is hidden in several states. three.js includes the number of lights in every material's program key, so each time that light came or went, every material in the scene, lit or not, was given a new program and compiled again. A second point light with intensity 0 sat inside the probe group and did the same on project focus.
**Correct pattern:** Lights live at the top level and are never hidden; switch them with intensity. Position a "local" light from the frame loop instead of parenting it.
**Rule:** After adding or moving any light, run `node tools/qa/pace.mjs "view=home" launch` and the other transitions: the output must say "no shader program linked during the transition".

## Lesson: a camera move between two orbiting views must travel in the orbit's own coordinates
**Problem:** "Home planet" swung the camera under and around the planet, and through the star's glow, whenever the system view had been turned first.
**Root cause:** The path was a spline in world space from wherever the camera was to a fixed point behind the landing site. From the default view that is a short, clean line. From a turned view the start can be below the home planet's horizon or on the far side of the star, and the same spline cuts under the planet or over the star and ends in a 180 degree whip. Every test started from the default view.
**Correct pattern:** Interpolate the view's own parameters (azimuth, tilt, zoom) back to the composed overview while blending towards the destination, so the camera stays on its orbit until it is on the right side.
**Rule:** Test every transition that starts from a user-controlled camera from several user-chosen states (`tools/qa/return-trace.mjs --az --el --zoom`, `tools/qa/strip.mjs --drag`), not only the default.

## Lesson: measure a transition's pacing, not just its end state
**Problem:** The journeys passed 20/20 while the launch ran at 30 fps with 100 ms frames and a 0.6 s freeze.
**Root cause:** The journey checks the state after each step. Nothing looked at frames during a cinematic. The soft shadow map (4096 squared, 12-tap blur) was being re-rendered every frame while the lander climbed.
**Correct pattern:** `tools/qa/pace.mjs` reports frames per half second, the longest frames and any shader link during a transition; `tools/qa/strip.mjs --scrub` renders exact frames of it. Shadow map is now 4096 x 1024 (the frustum is 4:1), 8 taps, and refreshed only while its change is in view.
**Rule:** Every cinematic gets a pace run in Chrome and Firefox before it is called done.

## Lesson: test in the second browser with a tool, not by assumption
**Problem:** "Visuals are glitched on Firefox" arrived from the owner; verification.md had listed Firefox as untested.
**Correct pattern:** playwright-core can drive the installed Firefox over WebDriver BiDi (`firefox.launch({ channel: 'moz-firefox' })`); the QA scripts take `--firefox`. Differences that matter: Firefox has no parallel shader compile, rejects pointer moves outside the window and non-integer wheel deltas, and has no touch emulation.
**Rule:** Run `journey.mjs --firefox`, `reading.mjs --firefox` and the pace runs with `--firefox` before a release.

## Lesson: a display that zooms must ignore the scroll events its own resize causes
**Problem:** On phones, pressing Escape to zoom out of a display sometimes zoomed straight back in.
**Root cause:** "Any scroll zooms in." While the panel shrank, the browser re-clamped its scroll position and fired scroll events, which counted as the visitor scrolling.
**Rule:** Gestures inferred from scroll events need a quiet period after any programmatic layout change of the scroller.

## Lesson: bake noise into a texture when a shader covers the screen
**Problem:** The star was the most expensive thing on the home view and one of the slowest shaders to compile, and its look came from stacking analytic noise.
**Correct pattern:** One 512 squared tiling texture generated on the CPU at start-up (cells, soft noise, coarse cells in three channels), sampled three-planar on the sphere. Lookups compile instantly, cost little per pixel, and cellular patterns that are impractical per pixel become free. Home went from needing a reduced canvas to holding 60 fps at full 1080p.


## Lesson: one button per destination
**Problem:** The owner disliked the home menu: four of its five buttons (About, Skills, Resume, Contact) all went to the same cockpit.
**Root cause:** The menu mirrored the content sections instead of the places a visitor can go. Sections inside one place are that place's own navigation (the computer's tabs).
**Rule:** A top-level menu lists destinations, never sections of the same destination. If two buttons end in the same view, merge them and say what is inside in the hint line.

## Lesson: a scroll that triggers something must not also scroll
**Problem:** Scrolling a display zoomed the camera in and moved the page at the same time, so the visitor arrived part-way down the text.
**Correct pattern:** The preview state does not scroll at all (`overflow: hidden`, `touch-action: none`). The wheel listener is non-passive and swallows events until the camera has arrived and that same gesture has ended (a gap in the wheel stream, or a short time limit so a hand that never pauses is not locked out). Touch moves are cancelled until arrival.
**Rule:** When one gesture has two meanings, give the first meaning the whole gesture.

## Lesson: scrollIntoView also scrolls layers that never scroll by hand
**Problem:** In the simple view, a section link shifted the whole fixed interface up: the sticky bar was cut off and the 3D canvas showed in a strip at the bottom.
**Root cause:** `scrollIntoView` scrolls every scrollable ancestor, and an `overflow: hidden` box is still scrollable by script.
**Rule:** Inside a fixed overlay, scroll the overlay itself (`el.scrollTo`) to a computed offset; never call `scrollIntoView` there.

## Lesson: a synthetic touch gesture is not a touch
**Problem:** The first phone run reported that swipes scrolled nothing, anywhere.
**Root cause:** Under mobile emulation Chrome's `Input.synthesizeScrollGesture` sent pointer moves but no `touchmove`, so nothing scrolled. The site was fine.
**Correct pattern:** Drive swipes with `Input.dispatchTouchEvent` (touchStart, a touchMove per frame, touchEnd): those produce real touch scrolling, `pointercancel` and scroll events. `tools/qa/phone.mjs` does this.
**Rule:** When every instance of one kind of input fails at once, test the input tool against a plain scrolling page before touching the product.

## Lesson: collisions for a ship that is steered, not simulated
**Correct pattern:** The ship keeps its simple model (a speed along the nose) plus a knock vector that dies away. On contact the position is put back on the surface and the part of the velocity pointing into the body is reflected with most of it lost, then split again into "along the nose" and "knock". A glancing touch slides past, a head-on one stops the ship and pushes it back, and the nose never snaps round. Bodies off the plane (the home planet, the station, moons) are tested as the circle where their sphere cuts the plane.
**Rule:** Add physics as a correction on top of the existing control model; do not replace the model to get one effect.

## Lesson: a ribbon that widens along its length shows its triangles
**Problem:** The freighter's wide boost trail had regular stripes across it.
**Root cause:** Each segment was a trapezoid (the trail fanned out in proportion to the nozzle width), and a value interpolated across the two triangles of a trapezoid kinks along the diagonal.
**Rule:** Spread a ribbon by a fixed amount, not by a multiple of its width, so wide ribbons stay close to rectangles.

## Lesson: a fixed viewport tests at 1x, not at the owner's screen
**Problem:** The owner reported a black block over the lower two thirds of the home screen in Firefox. Every Firefox check I had run passed, and none of them was on the path a real window takes on this laptop.
**Root cause:** Giving the test driver a viewport makes it force a pixel ratio of 1. On a 2880x1800 screen at 200% a real window starts with a 1.6x canvas and no MSAA; in Firefox, resolution scaling then steps it down and switches MSAA on (rebuilding the post-processing chain) while the page runs. None of that happens at 1x. An earlier attempt to set the ratio through a browser preference had not taken effect, and I had noted that and moved on.
**Correct pattern:** `tools/qa/native.mjs` opens a visible window with `viewport: null`, which keeps the screen's own ratio. `?debug=title` puts the render size in the window title, and `?dpr=2` puts any browser on the high-density path. A browser's own screenshot is not the screen: when the report is about what is displayed, capture the screen too.
**Rule:** Before calling a browser tested, print `devicePixelRatio` and the canvas size from inside the page and compare them with the owner's screen.

## Lesson: do not ship a guess for a fault that will not reproduce
**Problem:** The black block above did not appear in a hidden or a visible Firefox, at 1x or at the screen's density, over eight reloads, every navigation path, tab switches, minimising and resizing, with the real screen captured each time.
**Correct pattern:** Measure the report itself and say what it rules out: the block was pure black (a colour the page never uses), no page element has that box, and the scene's values were all finite (`?debug=hdrscan`). Leave switches that split what remains (`?debug=nofx` draws without post-processing, `msaa0` without MSAA, `pcf` with the other shadow type) and ask for the facts that are missing: which screen, whether a reload clears it, whether it is there every time.
**Rule:** "Not reproduced, here is what I ruled out and what would settle it" is a result. A renderer change made on a hunch is not.

## Lesson: "overflow: hidden" can still be scrolled
**Problem:** In Firefox, pointing at a menu button through the test driver moved the whole menu 80 px left and 24 px up. A keyboard focus can do the same for a visitor. The simple view's section links had shifted the interface in the same way a round earlier, and I had fixed the caller.
**Root cause:** The fixed interface layer was `overflow: hidden`, which hides what overflows but still scrolls by script, and a browser scrolls it to bring a focused control fully into view. The menu's soft backing reaches past the window's edge, so there was somewhere to scroll to.
**Correct pattern:** `overflow: clip` on the layer (after `overflow: hidden` as a fallback). It cannot be scrolled at all.
**Rule:** A layer that must never move is clipped, not hidden. When the same fault shows up through a second caller, fix the container.

## Lesson: one invalid layer drops the whole background
**Problem:** Three of the seven flat planets in the simple view did not draw.
**Root cause:** `radial-gradient(circle 11% at ...)`: a circle's radius cannot be a percentage. The value sat inside a custom property used in a `background` list, so the whole declaration was dropped for those planet types, with no error anywhere.
**Rule:** When a style has variants, look at every variant on screen. For a dot sized in percent use `ellipse 11% 11%`.

## Lesson: a rigid figure's feet need levelling when a leg leans
**Problem:** The astronaut's stance was widened by leaning each leg outward about 8 degrees. The boot is one piece with the shin, so each boot would have stood on the outer edge of its sole.
**Correct pattern:** The boot's geometry is turned back about the ankle, in the shin's own frame, by a rotation computed from the leg's pose (`sole_fix` in `tools/blender/build_astronaut.py`). The pose lives in one table (`LEG_POSE`) that both the correction and the posing read, so they cannot drift apart.
**Rule:** In a figure posed by rigid parts, whatever must stay in contact with the ground gets its correction computed from the pose, not set by eye.

## Lesson: a hint shown on hover needs a place that is already there
**Correct pattern:** The home menu's hints sit out of the layout, in the gap under their label; the gap is sized for one line, and each button is as wide as the longest hint so a hint cannot run off a narrow window. `tools/qa/menu.mjs` checks that no label moves when a hint appears.
**Rule:** Nothing in a menu moves when the pointer does.

## Lesson: the preview pane goes back to the site by itself
**Problem:** After this round's changes the launch measured 48 frames a second instead of 60, and the canvas was being scaled down.
**Root cause:** Not the changes. The desktop app's Browser pane had returned from the static page I parked it on to the live 3D site (it follows file edits) and was using a third of the GPU.
**Rule:** Park the pane on a static page immediately before every frame-rate run, and confirm it with the GPU counter: a number taken without that check is not a measurement.

## Lesson: do not open a fresh browser profile on the owner's desktop
**Problem:** To see Firefox at the screen's density I started it with a new, empty profile. Firefox put its first-run "Welcome" dialog over the page, which changes how the page is composited and made the run worthless, and Windows asked the owner whether to pin Firefox to the taskbar.
**Correct pattern:** The test driver's own profile with `viewport: null` gives the screen's density with no first-run screens.
**Rule:** Never start a browser on a profile I made up. Use the driver's.

## Lesson: choose a typeface by setting it in the scene
**Problem:** The owner asked for "a more fitting font" for the two menu labels. My first instinct was to reuse the display face the name is set in, because it cost nothing.
**Correct pattern:** I set the real menu in fourteen faces on the real home screen (`@fontsource` packages installed with `--no-save`, linked into the running page by a test script) and looked at them side by side, then asked for an independent ranking without saying which I preferred. The independent read and the side-by-side both put a different face first (Aldrich): the same squared forms as the name, but narrower and sturdier, so "Launch" can be large without being as wide as the name. The reused face came second: at headline size it competes with the name instead of leading.
**Rule:** A typeface is judged on the screen it will live on, next to what is already there, against alternatives. "Already installed" is a tie-breaker, not a reason.

## Lesson: two lines of small capitals on one row read as one line
**Problem:** With the menu in tracked capitals, "ENTER THE COCKPIT" and the "SIMPLE VIEW" text beside it on a phone read as a single row of two menu items, and at 360 px they touched.
**Correct pattern:** On a phone the menu has the whole foot of the screen; the view switch went up under the name, on the far side. `tools/qa/phone.mjs` measures the words themselves (not the tap area) against the name and the role line.
**Rule:** When a control loses its border it also loses its separation. Re-check what sits beside it at every width, down to 320 px.

## Lesson: estimate a label at its largest, and measure what was drawn
**Problem:** The flat chart of the star system places each planet's label on the side where it keeps clear of the others. With 8 to 12 projects, labels overlapped although the placement said they would not.
**Root cause:** The placement works from estimated label sizes. The estimate assumed type that scales with the chart, but the type is held at 11 px on the narrowest chart, so labels came out about a tenth larger than planned; the line heights were also underestimated.
**Correct pattern:** The estimate uses the largest the type can be relative to the chart. Each label chooses again twice after the first pass, knowing where the others ended up. `tools/qa/simple.mjs` measures the drawn boxes (label against label, planet, star and the chart's edge), and the chart was run with 1 to 12 synthetic projects (`?n=`).
**Rule:** A layout computed from estimates is checked against the boxes the browser drew, at the smallest size it supports and with more content than there is today.

## Lesson: an overlay sized to its neighbour breaks when the parent gains padding
**Problem:** On phones the name ran over the bright foot of the header still, and a dark strip appeared above the still.
**Root cause:** The fade over the still is a pseudo-element placed at the top of the header and given the still's height. I had added padding to the header for the wide layout; on phones the still moved down by that padding and the fade did not.
**Rule:** When one box is positioned to cover another, every breakpoint that changes the parent's padding resets it or moves both. Look at the narrow layout after any change made for the wide one.

## Lesson: a "which section am I in" marker needs an end-of-page rule
**Problem:** With About and Experience side by side, the bar marked only one of them, and on a tall window Skills and Contact were never marked because the page ends before they reach the marker line.
**Correct pattern:** The marker is computed from positions on scroll (one frame at most): every section that crosses a line a quarter of the way down is marked, so two sections sharing a row are both marked, and once the page has reached its end the last section is.
**Rule:** Test a scroll marker at the very end of the page and on the tallest window, not only after a jump.

## Lesson: brief an image generator for structure, with placeholders for the person
**Correct pattern:** For the 2D view I asked Codex for five concepts that differ in structure (rail, orbit map, console, flight path, table), gave it the palette, the rules ("cheap to draw", "essentials never behind a click") and three reference images, and had it write four lines per concept including the main risk. The owner's name, email and links were replaced by placeholders, and the reference images were cropped so none showed them. I then judged the images against the owner's own words, and did not simply take the generator's pick (it preferred the table; the owner had said "2d view doesnt have to mean plain").
**Rule:** Concepts are options to judge against the request, not answers. Say which was chosen, which the generator preferred, and why they differ.

## Lesson: a wider typeface moves everything that is sized by its text
**Problem:** After the menu's typeface changed, the menu stood 35 px further left at 1366 px and its mark crossed the lander. Every menu check passed: they compared the menu with other interface elements, and the lander is in the 3D picture, not in the page.
**Correct pattern:** The size of "LAUNCH" grows with the window at the rate the free sky beside the lander does. `tools/qa/menu.mjs` hides the menu, captures what is under its marks and labels and counts bright pixels (the hull is bright, the sky is not). The same check then showed that a phone held sideways had had the menu on the lander since before this round.
**Rule:** When interface text sits beside something in the 3D picture, test against the picture's pixels, at every window shape, after any change to type.

## Lesson: a loose descendant selector reaches into whatever is nested later
**Problem:** `.plist li` styled the project rows, and also every tool chip inside an open row (chips are list items too): their borders changed and the first chip lost its top edge. My test used the same loose selector and pressed a chip where it meant the fourth project, then reported a fault in code that was working.
**Rule:** Style and select list rows as direct children (`.plist > li`). When a test fails on working code, check what the selector actually matched before changing the code.

## Lesson: hiding something for a measurement can be delayed by its own transition
**Problem:** A new check hid the "Simple view" text, captured what was behind it and found it 15% bright on every window, including ones where it stands on black sky.
**Root cause:** The text's own style delays a change of `visibility` by 0.7 s, so the capture still contained the text.
**Rule:** When a test hides an element to look behind it, it switches the element's transition off first, and the result is sanity-checked on a case with a known answer.

## Lesson: one row open at a time must not move the row that was pressed
**Problem:** In the project list, opening a row while a row above it was open closed that one, and the pressed row jumped up by its height, sometimes off the screen. Leaving every row open avoided the jump but buried the new one under the old (the independent review caught that).
**Correct pattern:** The pressed row's position is recorded before the change and compared in a layout effect after it; the page is scrolled by the difference in the same frame (`ProjectsList` in `src/ui/SimpleView.tsx`). `tools/qa/simple.mjs` checks that the row has not moved by more than a pixel.
**Rule:** Whatever the visitor has just pressed stays under the finger.

## Lesson: a fault that follows the device, not the browser, is in the shader arithmetic
**Problem:** The owner reported a black block over the lower two thirds of the home screen, first in Firefox, then "on my other device ... also happening on edge and probably chrome". For two rounds I had filed it under Firefox and tested Firefox.
**Root cause:** The ground material took screen-space derivatives (`dFdx`, `dFdy`) inside `if (fade > 0.001)`. GLSL leaves a derivative undefined where a neighbouring pixel skipped the branch. Direct3D's compiler flattens such a branch, so every browser on this Windows laptop computed it for every pixel and was fine. Other graphics back ends keep the branch: along the 30 m line where the relief fades out the derivative is arbitrary, the bent normal becomes `normalize(vec3(0))`, which is "not a number", and the glow pass smears that line of pixels into a block.
**Evidence:** Not reproduced on any back end this laptop has (Direct3D, Vulkan, two software renderers; OpenGL would not start hidden). Forcing the failure (zero derivatives in the last band before the cut-off) reproduced both of the owner's screenshots: the block's top edge on the same row (y = 323) and its left edge at the same place (x = 323).
**Correct pattern:** Derivatives are taken outside every conditional and the effect fades by its strength, not by a branch. A normal is only replaced when the new vector has a length (`src/world/materials.ts`).
**Rule:** When a fault appears on one machine in every browser, stop testing browsers and read the shaders for anything the standard leaves undefined: derivatives inside conditionals, `pow` of a negative base, `normalize` of a zero vector, a division whose divisor can be zero.

## Lesson: when a fault will not reproduce, force the suspected failure and compare it with the report
**Problem:** The earlier lesson ("do not ship a guess for a fault that will not reproduce") left the fault open for two rounds. It was right about not guessing and gave no way forward.
**Correct pattern:** Make the suspected failure happen on purpose and lay the result over the report. A forced failure that puts the block's edges on the same pixels as the owner's screenshots is evidence; one that does not rules the suspect out. Then leave a test that can fail: `?debug=badpx` puts broken pixels in the view, `tools/qa/badpixel.mjs` checks they are really there and that the picture round them is unchanged.
**Rule:** "Not reproduced" is where the work changes method, not where it stops: measure the report, simulate the cause, compare.

## Lesson: one broken pixel must not be able to take out the frame
**Problem:** Thirty pixels that were not a finite number, in the middle of the view, came out as a 700 by 650 pixel black block: the glow's blur spreads "not a number" at every level of its pyramid.
**Correct pattern:** The post-processing chain mends such a pixel from its sound neighbours before anything else reads it, and the glow's first pass drops it (`MendEffect` and `keepGlowFinite` in `src/world/World.tsx`). The test is on the bits (all exponent bits set), because a compiler may fold `x != x` away. The mend uses the "source" blend: the default blend is a mix, and a mix with a broken pixel is broken again.
**Rule:** A blur over high-range colour needs a guard in front of it. Which shader breaks depends on the graphics chip, so the frame has to survive a broken pixel wherever it comes from.

## Lesson: a compiler may fold the fault you wrote on purpose
**Problem:** The first test pixel was written as `uZero / uZero` in the shader. It came out as plain white: the compiler had simplified `x / x` to 1.
**Correct pattern:** The value is handed over from JavaScript as a uniform set to `NaN`; the scan then counted 30 broken pixels.
**Rule:** Check that a deliberate fault really is one (count it) before trusting a test built on it.

## Lesson: `pow(x, 2.0)` is not a square
**Problem:** Eight shaders squared a signed value with `pow(x, 2.0)` (the dust band in the sky, crater rims, storm collars, the flight flash).
**Root cause:** GLSL leaves `pow` undefined for a negative base, whatever the exponent. Direct3D compiles a constant exponent of 2 into a multiplication; other back ends may return "not a number".
**Correct pattern:** `bell(x)` in `src/world/glsl.ts` writes the square out. Bases that are a dot product of two unit vectors are clamped to 1 first (rounding can put them a hair above).
**Rule:** `pow` is for a base that cannot be negative. A square is `x * x`.

## Lesson: compare two captures of the 3D layer alone
**Problem:** The new test compared a clean frame with one holding broken pixels and found up to 0.7% of the frame different. The differences were the name and the menu fading in at slightly different moments.
**Correct pattern:** `?bare=1` hides the page's text and `?t=` freezes the scene clock; then the two frames differ by 0.001% at most.
**Rule:** Before comparing pictures, switch off everything that runs on its own clock.

## Lesson: a value returned from a test script is copied out of the page
**Problem:** A capture script crashed the page. It called `timeline().time(t)` inside the driver's `evaluate`, and that call returns the timeline, which the driver then tried to copy out of the page.
**Rule:** In a page script, return plain numbers and strings, or nothing.

## Lesson: a lit panel is a placeholder for a room
**Problem:** The owner on the open hatch: "I dont want to just see a yellow filler wall". Behind the sliding door there was one flat panel with a warm colour on it.
**Correct pattern:** A doorway was cut through the hull (underlayer, the plates across it, the frame built as four members) and a room was modelled behind it: 2.4 m deep, wider than the doorway, with an inner pressure door, lamps, ribs, lockers, air bottles, a helmet and a grating. Its own lamps are baked into one small texture and it is drawn unlit, so it costs one draw call and no light (`tools/blender/build_rocket.py`, `src/world/HomeSet.tsx`).
**What made the difference:** Depth. The first version had the inner door 1.2 m behind the opening and the same size as it: it filled the doorway and read as another flat wall. With the back wall 2.5 m in, the walls, floor and ceiling show in perspective round a door that looks smaller.
**Rule:** What is seen through an opening needs a far wall well behind it and smaller than it on screen. Look at it from where the visitor stands before adding detail.

## Lesson: a Blender export is not the file the site ships
**Problem:** After rebuilding the lander, `rocket.glb` was 2.8 MB instead of 0.5 MB.
**Root cause:** The build script writes a plain GLB; `tools/assets/compress.mjs` (Draco) is a separate step.
**Rule:** After any `tools/blender/build_*.py`, run `npm run assets:compress` and look at the file size.

## Lesson: a site built on 3D needs a way to exist without it
**Problem:** While trying other graphics back ends I found that a browser which will not create a 3D context gets an empty dark page: the scene threw while starting and took the whole page with it. The site already had a page for a visitor on a weak device, and nothing led them to it.
**Correct pattern:** Two layers. The site asks once, before loading anything, whether WebGL 2 exists, and if not opens the simple view and never starts the scene. A guard round the scene catches a failure while it starts and does the same. With no 3D to go back to, the simple view hides its ways back and Escape does not close it. `tools/qa/no3d.mjs` takes 3D away in both ways.
**Rule:** Every optional layer (3D, a font, a picture) gets a test in which it is missing. A check for a capability is not enough on its own: a browser can say yes and still refuse.

## Lesson: a search result is not the page
**Problem:** The owner asked to drop "Engineering Portfolio" from the Google title and to replace the bare domain shown above it. The live page's title had read "Abdulrahman Bahjat — Portfolio" for weeks.
**Root cause:** Google was still showing the site as it was before the rebuild. And the line above the address is not the title at all: it is the site's name, which Google takes from `WebSite` structured data (or `og:site_name`) and otherwise fills with the domain. The page had neither.
**Correct pattern:** `index.html` carries `WebSite` structured data with the name, `og:site_name` and a canonical address.
**Rule:** When someone reports what a search engine shows, read the live HTML first, then say which part is stale and which part is missing. Nothing on the page can make the listing change on a date.

## Lesson: take the pictures of someone's app from the app
**Problem:** MyRoom's entry showed a drawing of an interface that no longer exists, and PrayerLock had no picture, no link and a description written before it shipped.
**Correct pattern:** Go to the source for each fact. MyRoom: its README for what it is now, its own built app driven by a script for the screenshots (three 3D rooms), its repository for the counts (lines, tests, versions) instead of repeating old ones. PrayerLock: its store listing text and store graphics, and a request to both public addresses to see that they answer.
**Rule:** A portfolio entry is a claim about a product. Each sentence and each number comes from the product as it is today, or it is not written.

## Lesson: advice about a resume is not advice about a web page, and some of it is not mine to apply
**Problem:** The owner forwarded suggestions ("fix the skills mismatch", "trim coursework", "put SHIELDS on the portfolio") and asked me to think before applying them.
**Correct pattern:** Sort them. Applied: what only reorders or rewords facts already on the site (the shipped store first with what was specified and tested, robotics above the earlier jobs). Not applied, with the reason: trimming coursework (that makes room on a one-page resume; a web page is not short of room). Asked, not guessed: which tools the owner can explain and debug in an interview, and everything about a game I have no link, picture or account of.
**Rule:** Never add a skill, a role or a project to someone's portfolio on inference. Rewording is mine; claims about the person are theirs.

## Lesson: build the replacement beside the thing it replaces
**Problem:** The simple view had to be rebuilt while another piece of work (the planets) was being captured and timed on the same running page. Any edit to a file the app imports would have re-rendered that page mid-measurement.
**Correct pattern:** The new view was written as new modules that nothing imported (`src/ui/simple/`), type-checked on their own, with its stylesheet carrying a marker where the kept rules would go. One script then made the switch in a single step: moved the kept rules, cut the old block out of `ui.css`, changed one import, deleted the old file.
**Rule:** When two pieces of work share one dev server, keep one of them outside the module graph until the other has finished measuring.

## Lesson: bold is one decision, made large
**Problem:** The owner wanted the simple view "bold", like a concept with the name set very large beside a drawn sun.
**Correct pattern:** One face for the very large setting, chosen by setting the name in eight candidates on the site's own ground (Saira: squared like the site's other faces, heavy, and with a width axis so a long name stays tall on a phone). The name is measured and fitted to its column whatever it is. The star is drawn, not photographed: contour lines taken from a noise field, breaking into dots, generated by a script so it can be remade. The astronaut is the site's own model, posed and rendered once. One orbit rings the last word of the name. Everything else on the page got quieter: no cards, rules instead of boxes, skills as plain rows.
**Rule:** Decide what the one loud thing is, make it from the project's own material, and turn the rest down.

## Lesson: tie motion to the scroll, and keep the numbers off the page
**Problem:** "Unique scroll effects" on a page that must stay cheap on a low-end device.
**Correct pattern:** One scroll listener, throttled to a frame. It writes a number as a CSS variable on each marked element that is in view; the stylesheet turns the number into a transform. The variable is set on the element itself, never on the page: a variable on the scroller would restyle every node under it sixty times a second. Nothing loops, and under reduced motion nothing is written at all.
**Rule:** A scroll effect is a function of position: no timers, no state, transform and opacity only, and one write per moving thing.

## Lesson: a planet that is detailed on one side only
**Problem:** The owner: "Some of the planets look low quality from one side, then detailed from the other."
**Root cause:** Three things, found by photographing every planet from seven sides before touching the shader. Relief only fed the daylight curve, which is flat over most of the sunlit face, so craters showed beside the terminator and nowhere else. The unlit side was the ground colour times a constant: no relief, nearly black, the ocean lost its clouds. And the dust disc, an additive plane, was drawn after the planets, so the half of it in front of a body tinted the lower half of its dark side up to a hard line.
**Correct pattern:** The relief sample steps towards whichever light shows (the star by day, a dim cool fill from above the orbital plane at night) and shades both; the fill falls on a lifted version of the ground colour and on the clouds; the dust disc is drawn before the bodies (`planetMaterial.ts`, `SystemSet.tsx`). The home planet's globe gets the same fill once it is a body in the system view (`materials.ts`).
**Rule:** A body is seen from every side. Light it for the side turned away as deliberately as for the side turned to the star, and look at it from behind before calling a material done.

## Lesson: what must keep clear of the text is placed from the text
**Problem:** In the new header an orbit ran from the star across the name and ended on a small body under it. It sat well at 1920 px. At 1366 it touched the line under the name, at 1440 it was at the left margin, at 1180 it was off the screen; a second body landed between two words of the pitch.
**Root cause:** The drawing is placed from the header's right edge and height, the text from the left margin and the page's width. Anything in one that has to meet something in the other only meets it at the size I happened to look at.
**Correct pattern:** The orbit that belongs to the name is a child of the name's last word, sized in its em and percent, drawn behind the letters. The star's own orbits pass behind the text block on clear ground, and carry a body only where the drawing stands alone. A test measures the ring against the word and the line under it at seven sizes.
**Rule:** Two things that must line up need one parent. Before placing a detail, ask what it is measured from, then look at the narrowest and the squarest window, not only the one on the desk.

## Lesson: a drawing sized by the window's height can land behind the text
**Problem:** At 1180 x 820 the star was behind the name: cream letters on orange.
**Root cause:** The star was 116% of the header's height wide and placed half the height in from the right. On a 16:9 window that is beside the name. On a squarer one it is the middle of the window.
**Correct pattern:** The tighter of two measures wins, one from the header's height and one from the window's width, for the star's size and for its place. (This first fix was not enough: see "a number in a test that was never measured" below.)
**Rule:** Anything sized from one side of a box needs a limit from the other, and a capture at a 4:3 window before it is called done.

## Lesson: dark artwork on a see-through ground
**Problem:** MyKitchen's picture is a dark wordmark with no background. On the dark page it was a black rectangle.
**Correct pattern:** When a picture has loaded, a dozen of its pixels say whether a good part of it is see-through and what is drawn is dark; if so its frame gets light ground and a margin (`Work.tsx`, `data-ground`). A picture that fills its frame is untouched. First tries that lit every frame from behind were wrong for every other picture: letterboxed ones showed grey bands.
**Rule:** Fix the case, not the frame: find the pictures that need different ground and change only those.

## Lesson: a link that answers is not a page that works
**Problem:** MyKitchen's "Open the app" address returns 200 and an empty page: its script is missing on the server.
**Rule:** When checking someone's links, open each in a browser and read what the page says. A status code proves the address exists, nothing more. Report a dead one to its owner; it is their site.

## Lesson: finish changing before the long test run
**Problem:** I started the full regression (about half an hour, two browsers, eight phone sizes) twice while I still had changes in mind, and stopped it twice.
**Rule:** The full run is the last step. Before starting it, list what is still open; if the list is not empty, run only the one test that covers the change in hand.

## Lesson: a number in a test that was never measured
**Problem:** The last letters of the name sat on the star at every wide size (cream on orange), and the test that was written to prevent exactly that passed. I had looked at those captures and called them fine.
**Root cause:** The test said "the star's centre is at least 0.21 of the star's width right of the name", from a comment that the disc was 0.43 of its picture wide. That was its radius: the picture is lit out to 0.424 of its width from the centre. The number was a guess written down as a fact, and once the test passed I stopped looking. The outside reader did not catch it either: its screenshots used a stand-in name that happens to be narrower.
**Correct pattern:** Measured the picture (`sharp`, where its brightness begins on each row). The star's size, place and lit edge are now worked out once (`--sun`, `--sun-in`, `--sun-lit` on `.mast`), and the name's column ends where the light begins, so the two cannot drift apart. `simple.mjs` checks the light against the name with the measured figure, and also looks: with the letters made see-through, the strip behind each line has to be plain dark ground.
**Rule:** A figure about artwork goes into a test only after it has been measured from the artwork. Where the rule is "nothing shows behind the text", test the pixels behind the text, not a formula for where things ought to be. And an anonymised stand-in must be the same width as what it replaces, or the capture proves nothing about fit.

## Lesson: ground behind text that thins where the lines end
**Problem:** The star's orbit lines showed through the right-hand ends of the role line and the pitch at every wide size, faintly, and at 1024 px the end of the role line sat on the star's dots. By eye at normal brightness I had missed all of it; an outside reader saw it at two sizes.
**Root cause:** One dark ellipse behind the whole block, centred on it. An ellipse is narrowest at its top and bottom rows and fades towards its ends, and the longest line of the block was its top row.
**Correct pattern:** Each line that can be long brings its own ground, as wide as itself, with a soft edge, and has a width limit short of the star's light. The ellipse stays for the space between the lines.
**Rule:** Cover text by its own box, never by a shape fitted round the group. To see what lies behind text, hide the text and raise the brightness; do not judge a faint fault at normal brightness.

## Lesson: an `em` in a custom property is measured where it is used
**Problem:** A sliver of the stroke showed at the start of every line of skills.
**Root cause:** `--stroke: 1.36em` was set on the column and used twice: as the list's negative margin (16 px type) and as the stroke's width inside an entry (20 to 32 px type). A custom property is text until it is used, so the two lengths differed.
**Correct pattern:** The type size is set on the list, so both uses see the same `em`. A check compares the stroke's width with how far the entry starts outside the column.
**Rule:** A length kept in a custom property in `em` is only one length if every place that uses it has the same font size. Otherwise store it where the size is known, or in `px`.

## Lesson: a check has to say what it protects
**Problem:** The phone test failed at all eight sizes: "nothing in the simple view runs off the right edge", for the outline word behind each heading, which is cut by the window's edge on purpose.
**Root cause:** The check was written for the old page, where nothing crossed the edge. It tested "no element past the edge" when what it protects is "nothing a visitor reads is cut off".
**Correct pattern:** The check now leaves out drawing (hidden from assistive technology and not clickable) and a second check makes sure that drawing is cut at the edge and cannot be scrolled to.
**Rule:** When a design change breaks a check, ask what the check was protecting and rewrite it to say that. Do not exempt the one element by name, and do not bend the design to an accidental rule.

## Lesson: no edge smoothing on the screens that need it least, and so none at all
**Problem:** The owner sent a crop of the home scene's ground with stair-stepped edges ("a weird kind of pixelated look").
**Root cause:** Multisampling was switched off above a pixel ratio of 1.4 (and on phones) to save fill, on the idea that dense screens hide the steps. They do not at the contrast of a lit rock against black sky, and with the drawing size capped below the screen's own density each step is then enlarged.
**Correct pattern:** One cheap smoothing pass (FXAA) over the finished picture at every density, with its blending of single pixels kept low (0.3) so the faint stars stay. Measured before and after on enlarged crops, and the star count compared.
**Rule:** Every quality tier needs some path that smooths edges. When a saving removes one, look at an enlarged crop of the hardest edge in the scene at that tier before keeping it.

## Lesson: an effect that reads the pass's input cannot share a pass with the tone curve
**Problem:** With FXAA added, the star's cells posterised and the sand went blotchy; the picture's mean brightness rose by 6%.
**Root cause:** react-postprocessing merges neighbouring effects into one pass. FXAA samples the pass's input buffer itself, so merged after tone mapping it put back neighbouring pixels that had had no tone curve.
**Correct pattern:** Two `<EffectGroup>`s: bloom, tone mapping and vignette in the first, FXAA and grain in the second. Means then matched the picture without FXAA to within noise.
**Rule:** Before adding an effect to a merged chain, check whether it samples its input at other pixels. If it does, give it a pass of its own after everything that changes tone.

## Lesson: a title that travels when a transition ends reads as the page still loading
**Problem:** The owner: "I don't want the header on the normal home screen to come up from the bottom."
**Root cause:** During the approach the name was parked at the foot of the window and slid to the top-left when the approach ended. It was meant as a flourish; it looked like layout settling late.
**Correct pattern:** The name fades in where it stays. `journey.mjs` records its place during the approach and after it and fails if they differ.
**Rule:** Identity text appears in its final place. Move the scene, not the name.

## Lesson: do not paint the page's colour into a lossy picture
**Problem:** The foot of the rock was one shade off the page behind it, with faint vertical bands, visible as a box at the header's lower edge.
**Root cause:** The picture was faded to the page's colour in its own pixels. WebP moved (5, 6, 10) to (4, 5, 8) and banded the gradient.
**Correct pattern:** The picture fades in alpha only; the page's real colour is a CSS layer behind it (`.mast__foot`), which also keeps the sinking star from showing through.
**Rule:** Where artwork must meet a flat page colour, let alpha do the meeting and let the page supply the colour. Check the join by reading pixel values across it.

## Lesson: light a rendered figure from where the drawn light is
**Problem:** The astronaut and rock, rendered to sit in front of the drawn star, were lit on the wrong facets, and the rock's far end was a black wall.
**Root cause:** A directional sun. The drawn star is large and close in the composition, so its light fans out across the frame; parallel rays cannot do that.
**Correct pattern:** A point lamp at the star's apparent place with constant falloff, deep orange so highlights stay orange after the view transform (strength found by looking: 320 burnt to white, 66 is right).
**Rule:** When a render must match a drawing, put the lamp where the drawing's light is and compare facets, not overall brightness.

## Lesson: a child joint adds to its parent's turn
**Problem:** The seated astronaut's arms were raised like a diver's in the first pose.
**Root cause:** I set arm angles as if from rest; the arms are children of the torso, which leans 24 degrees.
**Rule:** Pose from the root outwards and render a draft after each level.

## Lesson: the figure in a picture is a drawing too
**Problem:** At 1024 x 768 the astronaut's antenna crossed the "See the projects" button.
**Root cause:** The rock-and-astronaut picture was placed from the window's right edge; only the star had been placed from the text.
**Correct pattern:** The astronaut's place is a variable worked out from the text column (`--astro-x`), the lines under the name end before it (`--clear`), and `simple.mjs` checks the figure's box against every line of text at eight sizes.
**Rule:** The rule "placed from the text, not from the window" covers every part of a picture that can reach the text, not the picture's box.

## Lesson: a new check is not trusted until it has run at every size
**Problem:** Two checks I wrote this round failed on first run for layouts they had not considered (text under the art on a phone; a window much taller than the footer).
**Rule:** Write the check for the rule, run it across the whole size list at once, and read each failure as either a fault in the page or a fault in the check before touching either.

## Lesson: contours of a stored field need more than eight bits and enough texels
**Problem:** The 3D star's flowing lines had small kinks, and a first idea (reuse the 8-bit noise texture) would have made them wobble.
**Root cause:** A contour line is where a smooth field crosses a level. With 256 levels the crossing jumps from texel to texel; with too few texels the bilinear patches show as corners.
**Correct pattern:** A half-float field (every WebGL 2 device filters those) at 512 px, eased with a quintic so its contours have no corners; line width from `fwidth`, so it is steady at any distance, and lines are let go where they would touch.
**Rule:** Draw lines from a field only if the field is smoother than the line is thin: more bits before more texels.

## Lesson: what comes in with the scroll must rest in view by default
**Problem:** (Avoided, by design.) A row that fades in as it is scrolled to is invisible if the script that drives it never runs: reduced motion, a failed observer.
**Correct pattern:** Every scroll-tied element's default (`--p` in the stylesheet) is its resting, readable state. The script only ever writes while the element is on screen. `simple.mjs` runs the page under reduced motion and checks that nothing is written and nothing is hidden.
**Rule:** The stylesheet's default is the finished state; motion is something the script adds, never something it has to remove.

## Lesson: move the box that cuts, not what it cuts
**Problem:** While a skills row slid in, a tick showed at the start of each line; and a heading's stroke, turned to lie flat, reached into the first letter.
**Root cause:** The list hides its leading stroke by hanging outside a clipping column; sliding the list moved the stroke into view. A turned glyph sweeps outside its own box.
**Correct pattern:** The clipping column itself slides. The stroke is squashed (`scaleY`) about its baseline instead of turned, so it never leaves its box.
**Rule:** Before animating an element, ask what clips it and what it can sweep through. Prefer a transform that stays inside the element's own box.

## Lesson: planet maps (from the planets work)
**Problem and rules, each found by a fault on screen:**
- Channels packed into one RGB picture leak into each other through WebP's colour subsampling. Store data maps one channel per grey picture.
- Heights that are lit by their slope show compression that colour hides (streaks at the terminator at quality 80). Use a higher quality and gentler relief for anything that is differentiated.
- A texture read inside a branch has no defined level of detail. Read first, use conditionally.
- Thin features vanish when a map is minified (lava seams became blotches in the overview). Widen the threshold by `fwidth`.
- Upload maps from a canvas and never read the pixels back: privacy protection can alter canvas readback.
- three uploads again from `texture.image` after a lost graphics context, so faces can only be released after upload if `onUpdate` rebuilds them.
- Writing under `public/` reloads the dev page for every test that is running. Generate to scratch and copy once; never pass a generator a flag it does not know.

## Lesson: a scroll number is inherited by everything under it
**Problem:** On a processor slowed six times, scrolling the simple view's wide layout missed about every other frame through the projects (170 of 388 frames over 25 ms); with the effects off it missed 9. This had been there since round 6 and "cheap to draw" had been claimed from what the page is made of, not from a measurement.
**Root cause:** The scroll number (`--p`) was written on `.pchart`, the block that holds the chart and every project panel, so that the chart's lanes could read it. A custom property is inherited: each frame the browser restyled every element in the block. Neither the lanes' repaint nor the new letters cost anything measurable (switched off one at a time, nothing changed); registering `--p` as not inherited made the slow frames vanish, which is what named the cause.
**Correct pattern:** The number is written on the smallest element that uses it (the lanes' own `<svg>`, the timeline's own strip). Where that is not the element whose passage is measured, `data-fx-box` names the ancestor that is. `simple.mjs` fails if any marked element has more than 80 elements inside it. After: 12 of 388, the same as with the effects off.
**Rule:** Before calling a page cheap, scroll it on a slowed processor with the effects on and off and compare. When a per-frame number lives in a custom property, count what is inside the element it is written on.

## Lesson: a browser may ignore the test's own settings
**Problem:** The new reduced-motion checks failed in Firefox: the effects ran.
**Root cause:** Driven this way, the installed Firefox does not take "reduced motion" from the page context; the media query stayed false (measured with a two-line probe). The page was right, the test was not asking. The reduced-motion journey in Firefox had the same blind spot and had been passing without testing anything.
**Correct pattern:** Firefox gets the setting as a user preference at launch (`ui.prefersReducedMotion`), and the test first checks that the page itself reports the setting.
**Rule:** A test that depends on an emulated setting asserts, as its first check, that the page sees that setting.

## Lesson: a drawing made pixel by pixel needs a far form
**Problem:** The new 3D star looked right on the home screen and broke up in the system view, where it is 140 px across: its lines became short bright fragments and blots. In a round that was asked to remove a pixelated look, this added one, in the view visitors spend most time in.
**Root cause:** The lines are contours, and the shader dropped a line wherever the contours came closer than a few pixels. Far off that is most of the star, so a line survived only along the stretches where the field happened to be flat: fragments. In the tightest folds the field changes faster than the pixels sample it, and what was drawn there was noise.
**Correct pattern:** The lines are in nested families (all, every fourth, every sixteenth). Each family is let go as a whole when it would touch, and the next one carries on, so a line is drawn whole or not at all. Where the folds are tighter than the screen can hold (measured from how fast the lookup position moves per pixel), no line is drawn, only a share of the lines' average light.
**Rule:** Anything drawn by a formula per pixel is looked at, at full size, at the smallest size it ever appears, before it is called done. A contact sheet hides exactly this fault.

## Lesson: the fault I could not see was found by a reader who had not made it
**Problem:** I had looked at the system view many times this round and passed it. A fresh reader given only the pictures named the star there "the most pixelated thing on the site" in one pass, and a straight double groove on the rock planet that read as a seam.
**Root cause:** I looked at overviews shrunk to fit a sheet, and I knew what the lines were meant to be. The grooves were a deliberate feature (scarps), so I read them as one.
**Correct pattern:** Before the wrap-up, a reader with no part in the work gets the final pictures and is asked for faults, not for a verdict. Each claim is then checked against an enlarged crop before anything is changed (two of its claims were about captures at a density no phone has, and were not acted on).
**Rule:** An outside read is part of the checks, not an extra, and it is asked for before the notes are written, while there is still time to act on it.

## Lesson: hills give rings, a slope gives lines
**Problem:** The concept's star is crossed by long filaments in sweeping curves. Mine, drawn as the contours of a noise field warped twice, read as "a contour map or a fingerprint": closed loops everywhere. More warping, and stretching the field along a diagonal, did not change its character.
**Root cause:** Every hill and hollow of a field is ringed by its own contours, and noise is all hills and hollows. No amount of warping removes them; it only bends the rings.
**Correct pattern:** The field is a slope (one coordinate), carried along by a slow wide swirl and a finer one, plus a little noise. A slope has no hills, so its contours run on across the whole disc; the swirls fold them into bundles with an eddy only where they fold hard. The same recipe draws the picture (`tools/art/hero.mjs`) and the 3D star (`src/world/StarBody.tsx`), so the two are one star.
**Rule:** When a generated pattern has the wrong character, change what the field is, not how hard it is stirred. Name the topology wanted (open lines, rings, cells) before picking the formula.

## Lesson: a size that is animated is laid out on every frame
**Problem:** With the inherited scroll number fixed, scrolling the wide layout still cost a layout on most frames through the projects, and the page's styles were worked out twice a frame.
**Root cause:** The chart's hand (round 6) changed its length with `transition: width`. The page moves from project to project faster than the 0.7 s the swing takes, so the hand was in mid-swing almost all the time, and a width in transit is a new layout each frame. A trace named it at once (`LayoutInvalidationTracking: SPAN class='chart__hand' Style changed`, 238 of 388 frames); I had spent an hour before that switching effects off one at a time and reading numbers that drifted more between runs than the effects differed.
**Correct pattern:** The hand is as long as the chart is wide and is scaled to its reach: `transform: rotate() scaleX()`, one transition on `transform`. Layouts fell from one every other frame to one in eleven.
**Rule:** Nothing in the simple view animates a width, a height or a position, by transition as much as by scroll. When a cost will not show itself, ask the browser what it laid out and restyled (a trace with invalidation tracking) before guessing.

## Lesson: measure the difference, in one sitting, in the browser's own units
**Problem:** The scroll-cost check counted frames over 25 ms on a processor slowed six times. On an idle laptop on mains the baseline alone went from 9 to 37 missed frames between runs, and the same code passed four times and failed twice.
**Root cause:** A count of missed frames is a threshold on a noisy number: a frame at 24 ms and one at 26 ms are the same frame. The laptop's own speed also drifted over the hour (the same pass cost 2.7 ms a frame, later 2.0), so two runs made at different times could not be compared at all.
**Correct pattern:** `scrollcost.mjs` reads the browser's own counters before and after the scroll, with the effects on and then off within the same minute. It judges only what is exact: layouts a frame (0.09 in every run; 0.5 with an effect that animated a width). The time the effects add is printed beside it. I first made that time the verdict, with a limit set from three runs; the next runs of the same code gave 0.9 to 2.4 ms and "failed" twice, so it is information, not a gate. The rule "no number on a large element" is checked exactly too, in `simple.mjs`.
**Rule:** A check judges something that repeats: a count of layouts, of elements, of requests. A time is reported with its spread and never given a limit drawn from a handful of runs.

## Lesson: tell the browser how wide a picture is really drawn
**Problem:** On a phone the header's star was soft: a 560 px file stretched to about 1000 device pixels.
**Root cause:** `sizes` said the star is 45% of the window below 900 px. It is drawn from the art's height there, about 85% of a phone's width, so the browser chose the smallest file. Nothing failed; it was found by working out which file a phone would fetch.
**Correct pattern:** `sizes` states the drawn width in each layout, in the same terms the stylesheet uses (`clamp(224px, 40vh, 426px)` below 900 px).
**Rule:** When a picture's size rule changes in the stylesheet, its `sizes` changes with it; check which file each window size actually fetches.

## Lesson: measure the concept before building to it
**Problem:** Round 7's header was built "like the concept" by eye: the star's middle half-way up the header and its top cut by the window. The owner's verdict was "What you made is not enough." In the concept the star's middle is down at the ridge's foot and its whole top limb stands under the bar; I only saw that after a circle was fitted to the concept's limb (centre 1398, 495, radius 440 in a picture 1672 wide).
**Root cause:** I compared pictures side by side and judged likeness. A likeness judged by eye forgives exactly the things that make a composition: where a circle's centre is, what cuts it, how tall one block is against another.
**Correct pattern:** Before any layout is written, the reference is measured: the centre and radius of every circle, the edges of every block, the height of the header against the window, each as a share of the picture. The stylesheet's numbers come from those, and the result is laid over the reference at the reference's own size (`tasks/captures/round8/header_concept_before_after.jpg`).
**Rule:** "Replicate this picture" starts with a table of its measurements. What cannot be matched (the owner's pitch runs two lines where the concept's runs one) is written down as a difference, not left to be found.

## Lesson: a planner must plan with the sizes the page really draws
**Problem:** The chart's labels covered each other and their neighbours' planets at several rests of the turning system, on a laptop and at 1920 px, though the planner reported a clean chart.
**Root cause:** Three wrong sizes. The planner took a label's type as 16 units of the drawing; the stylesheet never sets it under 11 px, which on a 540 px chart is 20 units. It took a letter as 0.61 em; "MyRoom" in Poppins semi-bold is 0.75 em a letter. And it knew nothing of the second line's own floor (10 px).
**Correct pattern:** The label sizes were measured on the page (`offsetWidth` over the type's size, for every label, on a narrow and a wide chart) and the planner's figures set from them, each rounded up. The chart's width is measured where it is drawn and the planner is given it (`labelType(width)`). A label with no clear place first asks one neighbour to step aside, then gives up its second line, and only then is not shown until its planet is pointed at; a chart under 640 px leaves the second line out for all.
**Rule:** Wherever script mirrors the stylesheet (a label's box, a picture's width), the mirrored figures are measured on the page at the smallest and the largest size, not derived from the stylesheet's nominal values. The check then tests the pixels, and counts only what a reader can see.

## Lesson: a guard against a picture reads the picture
**Problem:** The redrawn ridge runs out to the left in a longer, lower tail than the rock it replaced, and on a laptop the tail's tip lay under the corner of the "Explore projects" button.
**Root cause:** The header kept the text clear of the astronaut by a figure taken from the old picture (where the pack begins). Nothing said how far the ground itself reached. The old check tested fixed points of the old picture.
**Correct pattern:** The check draws the ground picture to a canvas and counts its solid pixels behind every line of text, so it holds for any picture. The header measures how far the buttons reach (`--reach`, Hero.tsx) and stands them above whatever part of the tail they reach over (`--under`, mast.css).
**Rule:** When artwork is replaced, every number that was read off the old artwork is found and re-read. A check that guards text against a picture samples that picture, never a list of places copied from it.

## Lesson: a scene that holds still needs a rest at its last state
**Problem:** In the flight path the last job reached the craft on the very pixel where the scene let go and scrolled away: the reader got no moment with it, and the check saw the scene one pixel off its place.
**Root cause:** The track was exactly as long as the flight. The turning system did not have the fault only because its clock dwells at every project.
**Correct pattern:** The track runs a third of a leg past the last station, and the distance flown is counted in pixels from the start (a pixel of scroll is a pixel flown) and stops at the last station.
**Rule:** A scroll-driven scene is given a held beat at its first and last state, and its progress is counted from the start in the scroll's own units, not as a share of a track whose length may change.

## Lesson: a line that may not wrap is measured at the narrowest window
**Problem:** The new strip under the header ("// Portfolio", a rule, the coordinates) ran past the right edge on phones 390 px wide and under: the short rule at its end was off the page at 390, the coordinates themselves at 320. The simple view's own check passed at every size; the phone suite's general check ("nothing that is read runs off the right edge") caught it.
**Root cause:** The strip is one line that never wraps, set with wide letter-spacing, and it was only ever looked at on a laptop. The check I wrote for it tested its words, not its width.
**Correct pattern:** Under 480 px the strip is set closer (0.14 em for 0.3 em) and its end rule is left out; 34 px of rule remain at 320 px. `simple.mjs` now measures at every size how far the strip's widest part reaches past its own right edge.
**Rule:** Anything given `white-space: nowrap` gets a check of its width at the smallest size the same day it is written. A suite that fails only at some sizes is read size by size before its neighbours are called passing.

## Lesson: a search asks a cheap question many times and the dear one once
**Problem:** Choosing the lanes' speeds for the turning system took about 120 ms on this laptop (300 to 500 ms in Node), on the main thread, every time the chart's width changed by 20 px: a visible stall on a slow device and on every step of a window being resized.
**Root cause:** For each of a few hundred candidate speeds the search planned every label at every rest (three passes of placement, pruning and rescue) only to add up a score.
**Correct pattern:** The search scores a candidate by what the speeds themselves decide: planets that cover each other, and whatever stands where the reading line's own label goes. Labels are planned once, for the speeds that win. 2 to 6 ms, and the same charts: no more labels hidden at any width than before.
**Rule:** Before a planner is put inside a loop, ask what the loop actually varies and score only that. Time anything that runs on mount or on resize, in the browser, before it is called cheap.


## Lesson: a scene driven by the scroll shows something wherever the scroll stops
**Problem:** In the turning projects scene, a reader who stopped half-way between two projects saw half a window of nothing: both panels were at opacity 0 and the chart's labels were off. An outside reader found it; my checks had only looked at the rests and at "the system is turning".
**Root cause:** Each panel's opacity was written from the scroll position (`1 - 2 * distance`), so two panels crossing met at zero. A cross-fade tied to position has an empty middle, and a scroll can stop anywhere.
**Correct pattern:** The scroll decides only which project is nearest; that project's panel is the one up, and the change-over is a short transition in the stylesheet (out in 0.14 s, in after it). `simple.mjs` now stops half-way and requires exactly one panel at full opacity, the one the chart marks.
**Rule:** For every scroll-driven scene, capture and check the half-way state between two rests, not only the rests. Position may drive motion; whether content is shown is a state.

## Lesson: where the thing being read rests is chosen from the smallest window that holds the scene
**Problem:** The picked planet rested down and to the right of the star. At 1366x768 and at the concept's own size its boxed label was under the fold on arriving at the section, and the concept has it up and to the right.
**Root cause:** I chose the near side of the lane because a nearer planet is drawn larger, and looked at the scene held in the middle of the window, never at the first screen.
**Correct pattern:** The planet rests on the far side of its lane, level with the head of its panel (`dock` in `turningSystem`); it is still drawn largest, because the growth at the reading line no longer depends on depth. The planner was asked again at every chart width: on charts under 640 px one label goes unnamed at three of the seven rests (one before), none from 660 px.
**Rule:** Decide where a held scene's subject rests by looking at the first screen at the smallest window that gets the scene, beside the concept. When a layout choice changes, rerun the planner's own report before the pictures.

## Lesson: one mark to a tile is a lattice
**Problem:** The page's few stars stood in visible rows and columns wherever a stretch of page was empty.
**Root cause:** Three background tiles with one star each. However the tile sizes differ, each layer is a regular grid, and three grids read as a grid.
**Correct pattern:** Two large tiles (847x613 and 1153x787 px) with six and seven stars each at uneven places and three strengths. Still one paint, no element, no animation.
**Rule:** A repeating texture needs several marks to a tile, unevenly placed, and a tile larger than the eye's span on the smallest screen. Look for the lattice in an empty stretch, not in a busy one.

## Lesson: a point between two pieces belongs to the second piece
**Problem:** The line "E-COMMERCE · 2024 · WEB DEVELOPER" broke after a point, leaving one hanging at the end of the first line.
**Root cause:** Each piece carried its separator after it (`::after`), so wherever the line broke, the separator stayed behind.
**Correct pattern:** Each piece carries the point before it, in its own left padding, and the line is drawn back by that padding and cut there (`clip-path`), so the first piece of every line shows none.
**Rule:** Separators in text that may wrap are drawn before an item and hidden at the start of a line, never after an item.

## Lesson: even light reads as sand
**Problem:** An outside reader called the header's ground "a dark 3D render beside a drawn star": a smooth brown band with a near-white patch under the astronaut's knee. My own comparison (positions within 10 to 50 px, mean tones matching) had passed it.
**Root cause:** The finishing step lit every face that looked towards the star with the same wash, so most of the ridge was mid-brown; and it kept the render's full range, so the one face square to the light blew out. I compared where things were and how bright on average, not how much of the ridge was dark.
**Correct pattern:** `makeGround()` now lights only what faces the star strongly and breaks that light up with a coarse grain, so most of the ridge is left near black with orange on its crests; the figure's brightest tones are held back and tinted orange. Judged on the same crop of the concept and the page, enlarged, side by side.
**Rule:** Compare artwork to a concept by character as well as by measurement: the share that is dark, the brightest patch, the size of the grain. And get the outside read before the numbers are called a match.

## Lesson: a small change to a heading is rerun at the narrowest window
**Problem:** At 320x568 the phone suite failed "nothing runs off the right edge" on the rule beside the section heading, after six other sizes passed.
**Root cause:** The longest heading ("Selected work", 19 px, wide capitals, 0.14 em spacing) had filled its column to within a few pixels. Widening the gap after its stroke pushed it 7 px past, and the zero-width rule after it landed outside the window.
**Correct pattern:** The heading's smallest size is `min(19px, 5.5vw)`, so it follows the window under 345 px.
**Rule:** A size given in pixels with a floor is a `nowrap` in disguise: after any change to a heading's spacing, run the narrowest size first.

## Lesson: new artwork is fitted to the frame the layout was measured from
**Problem:** The header's astronaut and ridge were replaced with drawings (2026-12-11). All 380 checks passed on the first fit, yet at 1536 and 1672 px wide the ridge's left tail had come level with the foot of the second button; with the picture it replaced there had been 9 and 10 px of air.
**Root cause:** `mast.css` states that picture in numbers (the astronaut's middle, where its pack begins, the tail's tip, height and slope), and they were read off the old picture. The first drawn ridge followed the old skyline within a few pixels from the astronaut rightwards, which I had checked, but ended 20 to 30 px higher (of 653) at its far left, which I had not. The suite asks only whether the picture is behind a line of text or a button, so anything short of touching passes.
**Correct pattern:** The drawings are fitted to the frame, not the frame to them. The ridge was drawn again to an outline that carries the frame's own tail and seat line (`tools/art/drawn/ridge.png`), and `drawnGround()` in `tools/art/hero.mjs` places the astronaut in the old one's box. The gap under the buttons was then measured on the page with the old and the new picture in turn, at eleven window sizes.
**Rule:** When a picture that a layout's numbers describe is replaced, measure every one of those numbers on the new picture beside the old before trusting a passing suite. A check that only says "not touching" cannot say "as clear as before".

## Lesson: the brief for a drawing carries the concept's outline, not mine
**Problem:** The first generated ridge was a good drawing of the wrong ridge: its peak stood in front of the star's middle and fell away to the right. An outside reader named the outline as the largest remaining difference from the concept, where the ridge climbs to its highest point at the right edge and runs off it.
**Root cause:** To keep the header's geometry, I gave the image tool my own render as the layout to follow. That render's outline had been my invention in the first place; I had never measured the concept's.
**Correct pattern:** Read the concept's skyline off the concept (a gridded crop, then points along the picture), combine it with what the layout fixes (the tail, the level seat), and hand the tool that outline as a black-on-white guide picture. Both results followed it within two pixels.
**Rule:** Before briefing anyone to draw a part of a concept, measure that part of the concept. What the layout needs goes into the same guide; an earlier attempt is not a reference for shape.

## Lesson: a blurred one-channel picture comes back from sharp in three channels
**Problem:** Small dark upright marks stood low on the drawn rock, and the astronaut had no shadow where it sat. Later, a step that thins the rock's lit faces did nothing at all.
**Root cause:** `sharp(grey, { raw: { channels: 1 } }).blur(n).raw().toBuffer()` returns three bytes a pixel. Read as one byte a pixel, the buffer is the picture squeezed into its top third, three times across: the shadow fell in the wrong place as three small copies of the helmet's top. The same call had been in the older finishing of the render since round 7 (the glow of the pack's bars).
**Correct pattern:** One helper, `blurred()`, that ends in `.extractChannel(0)`; all three calls go through one-channel output now.
**Rule:** After any sharp operation on a raw one-channel buffer, take the channel explicitly (or check `info.channels`). And when a mask "does nothing", print its size before tuning its numbers.

## Lesson: a cover sized for the old picture dims what the new one shows
**Problem:** A pale soft patch stood where the star's limb met the ground, and the star's foot was dimmed in a soft strip above the ridge. The concept's star meets its rock at a hard edge.
**Root cause:** `.mast__foot`, the page's dark behind the ridge's thinning foot, reached 26% of the picture's height: fine behind the render, whose ground stood that high in front of the star, but the drawn ridge is lower there (12.7% at its dip), so the band showed above it. Shown by adding a style in the browser that lowered the band: the strip went and the star met the rock.
**Correct pattern:** The band ends under the lowest point of the skyline that stands in front of the star (12.5% of the height; solid below 10%, where the picture begins to thin).
**Rule:** Anything layered between two pictures is sized from both. When either picture changes, look at the seam enlarged, with the layer on and off.

## Lesson: match how tones are spread, not the average of bands I picked
**Problem:** Told the drawn astronaut was too orange, I set its tones to the concept's and reported matching numbers (dark, middle, light and brightest colours within a few levels). The next outside reader called it dull and olive, with none of the concept's gold-cream light. A third of the figure had gone from middle tones to dark.
**Root cause:** I compared the mean colour of four brightness bands that I had cut by eye, differently in each picture, and never asked how much of the figure was in each band. The means agreed while the picture did not: the concept is 61% dark and 28% mid-brown, my retoned figure 71% and 14%, and the drawing's own brown (68,42,28) had been the concept's (67,44,28) all along. Desaturating it made the olive.
**Correct pattern:** Same boxes and the same fixed bands in both pictures; compare the share and mean colour of each band and the tones at fixed percentiles (scratch `figdist.mjs`, `rockdist.mjs`). The tone table in `tools/art/hero.mjs` (`SUIT_TONES`) is those percentiles of the drawing set to the concept's.
**Rule:** A tone match is a match of distributions. Before changing a colour that "measures wrong", check whether it is the colour or the amount of it that differs.

## Lesson: readers disagreed on the rock; the concept settled how much, they were right about where
**Problem:** The first outside reader said the rock was too lit and read as sand. After I thinned its light to the crests, the second and the third both said the concept's rock had broad lit brown planes and mine thin pale streaks, "combed dunes".
**Root cause:** Two different things were being judged. How much is lit: measured in three boxes, the concept's rock is 70 to 81% black, 8 to 12% lit and 2 to 7% bright, so the first reader was right and the drawing (40 to 60% lit) had to lose light. Where it is: the concept keeps what light it has in a few broad grainy planes with a bright line on the crests; I had thinned every face alike, by its depth under its crest, which turns every face into the same streak. My count of pixels matched the concept and could not see that.
**Correct pattern:** Settle amounts by measuring the concept, in the same boxes and bands of both pictures. Then look at where the amount sits, enlarged, beside the concept: a share of pixels says nothing about their arrangement. The light now stays broad on some planes and thins to the crest on the rest (`litOnItsCrests` in `tools/art/hero.mjs`).
**Rule:** Do not swing a design between opinions, and do not dismiss the second opinion because a number agrees with the first. When readers repeat a remark that the numbers contradict, the numbers are measuring something else.

## Lesson: a slowed-processor count is only as good as the idle machine under it
**Problem:** After a change that touched one picture and one static style, `scrollcost.mjs` printed 164 and then 147 missed frames of 693 on the slowed processor, where the morning's run had 32.
**Root cause:** Not the page. The Vite dev server had been running for hours through hundreds of file changes and was using about 2.6 of 8 processors while idle (10.6 s of processor time in 4 s). Found by looking at what the machine was doing before believing the number: no page part the change could reach had slowed, and every part had.
**Correct pattern:** Before a timing run, read the machine's load and the dev server's own processor use; restart the server (`preview_stop`, `preview_start`) if it is not idle. Restarted: 2% load, 23 missed of 693.
**Rule:** A timing that moves everywhere at once is the machine. Check the machine first, then the code.

## Lesson: one style sentence for a whole picture hides that its parts are drawn differently
**Problem:** The first drawn astronaut came back flat, heavily outlined and hatched, and stayed "close, not matching" through three reads, however its tones were set. The concept's astronaut is painted: every form turns from shadow to light in a soft gradation.
**Root cause:** My brief, not the tool. I described the concept's style once, from its rock and its star ("inked, flat-shaded, hard-edged shadow shapes, stipple in the lit areas"), and asked for the astronaut in that style. The concept draws its rock that way and paints its figure. A tone table moves tones; it cannot turn an outline into a gradation.
**Correct pattern:** Before briefing a drawing, enlarge each subject of the reference alone and describe how that subject is rendered. The second brief said so of the figure (soft gradations, few thin lines, no hatching, a neutral grey suit with small cream lights), and gave the page's figure as "the pose is right, the rendering is what must change". The first picture of that run was the one kept.
**Rule:** Describe each part's rendering from that part. When no amount of adjusting brings a drawing closer, the brief was wrong: go back to it.

## Lesson: a box round a cut-out figure holds what is behind the figure too
**Problem:** Setting the new astronaut's tones, the whole-figure measure said a tenth of the concept's figure is lighter than 0.32 where a tenth of mine was lighter than 0.55, and I was about to darken its lights by a third.
**Root cause:** The concept's figure sits in a brown haze that passes the "not sky" threshold, so the box round it counts haze as dark and shaded figure and its bright share comes out thin. My cut-out has nothing behind it. In the arm and body, which lie inside the figure in both, the two already agreed (bright 10% against 11%, every band's colour within about ten levels).
**Correct pattern:** Compare a cut-out with a figure in a scene only in regions that lie wholly inside both figures. Read the whole-box number as a check, not as the target.
**Rule:** Before matching a spread, ask what else is in the box.


## Lesson: the 3D star was a different recipe from its drawing, so its pattern was "off"
**Problem:** The owner, round 9: "im not satisfied with the look of the sun in 3d. The pattern is off". The 2D picture and the concept are bundles of fine marbled lines with dotted runs between them; the 3D star was about thirty-five thick, evenly spaced cream lines, like a contour map or wood grain.
**Root cause:** In round 7 the shader was written "after" the drawing instead of from it: a slope pushed about by adding two noise fields (which stretches and squeezes, so the lines never fold), every level drawn, lines 1.7 to 2.9 px wide. I had described the difference in the guide ("fewer, longer lines") instead of removing it.
**Correct pattern:** Port the drawing's recipe line by line (`tools/art/hero.mjs` into `StarBody.tsx`): three swirls that carry the surface along the contours of a stream function (the texture holds the function and its slope, `starNoise.ts`), bundles with open runs, dots along the open levels, tones that step at the lines, light from the upper left. Then judge it beside the concept at the size it is seen.
**Rule:** When one thing is drawn in two places, both are the same recipe. A sentence in the docs that explains why they differ is a defect report.

## Lesson: motion that is in the code but not on the screen is not motion
**Problem:** The owner asked that the star "move around slowly". It already turned and drifted: once round in 95 minutes, and a drift of about one pixel a second.
**Root cause:** The rates were chosen as small numbers in shader units and never turned into pixels a second on the screen.
**Correct pattern:** Decide motion in what the eye sees. The star now turns once in six and a half minutes (about 6 px a second at the middle of the disc from the surface) and its swirls drift 3 to 5 px a second, each its own way. Checked by stepping the clock (scratch `motion.mjs`): the change from frame to frame is steady, 3.65 to 3.73 of 255 over 80 frames (2.9 of it film grain), so nothing pops.
**Rule:** State a slow motion as pixels a second and time to cross the thing. Under a pixel or two a second it does not exist.

## Lesson: `fwidth` is not a slope
**Problem:** The star's lines were thinner on a diagonal than across or down.
**Root cause:** Distance to a contour was the level difference over `fwidth(level)`. `fwidth` is the sum of the two screen slopes, up to 1.41 times the true slope on a diagonal, so the line came out up to 0.71 as wide.
**Correct pattern:** `length(vec2(dFdx(v), dFdy(v)))` for anything that must be a steady width or a round dot.
**Rule:** `fwidth` is for anti-aliasing a step. For a distance in pixels, take the length of the gradient.

## Lesson: rows that close one another need the scroll held; rows that do not, need nothing
**Problem:** The owner on the narrow project list: "it feels awkward opening them". One row was open at a time, so opening a row closed another above it and the page had to be scrolled back by hand to hold the row still; the links were only inside an open row; and an open row had a second thing to open ("Details").
**Root cause:** An accordion was chosen to keep the list short, and everything after followed from that: the compensation, the row that is open first, the nested fold.
**Correct pattern:** Every row says what the project is and where to see it, closed. A row opens on its picture, tools and story in one piece, closes no other, so nothing above the finger moves. The one place the page must be moved is closing a long row from its foot: its head is brought back under the bar in the same frame.
**Rule:** If opening one thing has to move another, the design is wrong before the code is. What a hurried reader needs (the links) is never inside a fold.

## Lesson: a dialog over the page is "outside" to every click-outside handler under it
**Problem:** Found by reading, before anyone saw it: in the cockpit, a click beside the resume's page (which closes the preview) was also a click beside the mission computer, so a zoomed-in display would have zoomed out behind it.
**Root cause:** `useReading` listens on the document and asks only whether the click was inside the display. The dialog is not.
**Correct pattern:** The handler leaves clicks inside a `dialog` alone. `journey.mjs` zooms the display in, opens the preview, clicks beside the page and checks the display is still zoomed in.
**Rule:** When adding anything that sits over the page, list the document-level listeners under it and decide for each what a click on the new thing means.

## Lesson: three small traps from the round's two new tools
**Problem:** (1) `planeticons.mjs` reported that the planets' maps did not arrive. (2) `resume.mjs` crashed on a note it had written itself an hour earlier. (3) The resume's page picture was larger as a lossy WebP than as a lossless one.
**Root cause:** (1) Its page lives in `tools/art/` and the site's media paths are relative, so they resolved beside the tool; a second 404 was only the page's missing favicon. (2) The note's shape had changed between two versions of the tool and the up-to-date test read a field that was not there. (3) A page of black text on white is flat colour and sharp edges: what lossless coding is for (1700 px wide: 190 KB lossless, 221 KB at quality 80, and the lossy one has halos).
**Correct pattern:** (1) `<base href="/">` in a tool page; fail on responses of 400 and over rather than on console text, with the favicon left out. (2) Anything a tool reads back is checked field by field, and a note it cannot read is a stale note. (3) Try lossless first for text and line art.
**Rule:** A tool is run again later, by someone else, from another folder, on its own old output. Write it for that.

## Lesson: read the state before calling a missing thing a regression
**Problem:** After wiring the planet pictures, two captures of the turning chart showed no planet labels. I took it for something I had broken.
**Root cause:** The capture stopped the scroll between two projects. The chart hides its labels while the system turns (`is-turning`), by design; at a rest they were all there.
**Correct pattern:** Read the element's classes and computed style at the capture's scroll position before comparing pictures: one evaluate answered it.
**Rule:** A capture is one moment of a thing that has states. Find out which state it is in first.

## Lesson: a pattern drawn by a formula is too even until the unevenness is put in on purpose
**Problem:** Three outside reads of the new 3D star each said "close", and each named evenness: lines of one weight at one spacing ("a contour map"), dots "in neat rows", one tone, a lit edge that was a flat wash and then a band of hatch marks.
**Root cause:** Every part was right in kind and identical in degree. A drawing varies by hand; a shader varies only where a number is given something to vary by. I had also drawn the lit limb as a hard band, so the lines inside it read as marks on a white stripe.
**Correct pattern:** Give each part its own source of difference, from fields the shader already has: each line its own weight and a place a little off the even one (a hash of the line's number), a line's brightness along its length from a stream function, dots that vary in size and thin out in clouds (the fine swirl's stream function), a far side deeper than the near one, and light that grows to the edge as a curve with the lines brightening into it. And smooth before detailing: the kinks went when the smallest swirl was cut to a third, not when anything was added.
**Rule:** After the kind of mark is right, ask of each mark "what makes two of these differ?" If the answer is nothing, that is the next fault a reader will name.

## Lesson: a tone must not lean on a number read from the neighbouring pixels
**Problem:** The layered star's ground showed a faint patchwork of squares, some the size of the flow texture's texels and some the size of the ball's facets, in a lossless capture.
**Root cause:** The tones used screen derivatives twice: the slope of the line field from pixel to pixel (`dFdx`, `dFdy` of a value read from a texture, which steps at every texel) and `fwidth` of the direction on the ball (which steps at every facet of the mesh). A line's distance divides by such a number and hides the steps; a tone multiplies by it and shows them.
**Correct pattern:** Give tones and widths a measure that is smooth by construction. How much of the star a pixel covers is worked out from the camera (`uPixel`, the distance, the angle to the surface); bundle widths and the band's light go by that (`reach`). Screen derivatives stay where they are only for the distance to a line.
**Rule:** A screen derivative of anything read from a texture or carried by a mesh is piecewise. Use it for where a line is, never for how light the ground is.

## Lesson: carried in one long step, a surface folds; two short steps follow the swirl
**Problem:** Three outside reads in a row named sawtooth and zigzag lines on the star, in different places each time. Cutting the small swirls made them fewer, never none.
**Root cause:** Two causes, found by looking at where the sawteeth were. The wide swirl moved every point 0.19 of the radius in a single straight step; where the swirl is strong that map folds over on itself, and a contour drawn across a fold is a sawtooth. And the hills added to the slope were steep enough in places to cancel it, where the lines crumple.
**Correct pattern:** Carry the surface in two half steps, the second read from where the first ends: the path bends with the swirl and the map no longer folds, so the lines stay long curves at the same reach. Keep the hills' slope well under the slope they sit on (the smooth field read at a wider scale, the stream function's share cut).
**Rule:** A warp by a velocity field is a flow, so step it like one. A kink that keeps coming back in new places is the map, not the detail on top of it.

## Lesson: "layered" was sheets over sheets, and the tone had to be measured before the shapes were worth judging
**Problem:** The first layered star (each bundle the lit edge of a sheet, a shadow under it) was shown to the owner; they chose "More star tweaks". Two outside reads had called it "close" and I had tuned it lighter on their words.
**Root cause:** Two things. I had tuned the tone by eye and by readers' adjectives through nine versions and ended with a ground at luminance 141 where the concept's is 81, and lines 1.4 times the ground where the concept's are 2.5 times: washed out. And I had taken "layered" to mean relief (light and shadow across each band), which reads as carved wood; in the concept it is flat sheets of slightly different orange with ribbons of lines that pass under other ribbons.
**Correct pattern:** Measure the reference first: the colour of its ground, its darkest tenth and its lines, in a few rectangles (`node tools/qa/tones.mjs <file> <x,y,w,h>`, new this round), and bring the render to those numbers before judging anything else. Then ask of the owner's word what in the picture makes it true, list the candidates, and build the structural one: here a second sheet of lines under the first, clear in the open ground and faint beneath the upper bundles, and a step of shade from sheet to sheet instead of a shadow.
**Rule:** When readers disagree, or keep saying "close", stop tuning by adjectives and measure the picture. Tone before line, line before shape.

## Lesson: tune a view on one side of a level-of-detail switch, not inside it
**Problem:** Seven versions of the layered star were tuned and read from the home view, and every outside read named the same things in different words: soft gradients that followed no line, bundles ending in a smear, comb-like ticks, lines "too few and too thick". Fixes aimed at each did little; one (a bright band where lines pack tight) changed nothing at all.
**Root cause:** The home view was not the near view. The shader lets the fine lines go where they would be under three pixels apart and lays the tones out for the next family instead. I rendered the two measures as flat colours: the far layout was on over all of the disc but a patch at its middle, and in every ring about half the pixels or more were past the point where the fine lines start to go. The line count had been 120 and I had raised it to 132 for "more lines"; the smooth measure (`reach`) also over-read the real spacing by half. So the star I was tuning was a mix of two families, with tone steps laid out for bundles that were not the ones on screen.
**Correct pattern:** Before tuning anything that sits on a switch, draw the switch: output the measure as a flat colour, count what share of the view is on each side, and calibrate the smooth estimate against the per-pixel one. Then choose the constant so the view being tuned is wholly on one side (66 lines, families of every second and every eighth so the far views kept their lines), and only then judge the look. The first capture after that had real bundles with flat steps between them, which is what "layered" had been asking for all along.
**Rule:** When the same complaint survives several different fixes, the fixes share an assumption. Find a number for it and render it. A fix that changes nothing is evidence about the cause, not a reason to push harder.


## Lesson: A far view judged by itself

Problem:
The owner said the star "looks way off" in the system view, after two rounds in which that view had been
tuned, captured and ranked by outside readers.

Root Cause:
The far view was drawn by a rule of its own (other bundles, every second line lifted to full ink, no steps
of tone) and judged by itself, as a small crop, on whether it was clean. Nobody laid it beside the near view
and asked whether it was the same star. A level of detail had become a second design.

Correct Pattern:
A far view is the near view, shrunk. Make the reference first: the near picture resized to the far size,
beside the far render, with the same tone percentiles measured on both. Draw less of the same thing (fewer
strokes of the same bundles, then their light as a ribbon); never swap the layout. Then look at every view
the visitor passes through, at the size they see it.

Rule:
For anything seen at two sizes, shrink the big one to the small one's size and compare before judging the
small one. Ask a reader "is this the same object", not only "is this clean".

## Lesson: A count that reads brightness

Problem:
After a change that only varied how bright each line is, the line count fell from 28 to 20 across the star,
although more lines were being drawn. An hour earlier the same count had said the star was already as dense
as the concept, while two readers put it at three quarters.

Root Cause:
`linewidth.mjs` finds lines by a brightness threshold, so dimmer lines and hairlines are not counted, in the
shader or in the concept. And its box was a small part of the disc, which holds a different piece of the
pattern every time the line count changes the layout.

Correct Pattern:
Count over most of the disc, at two clock times, and read a change in the count against what was changed:
brightness moves it as much as number does. Use it to compare two versions of the shader, not the shader
with the drawing.

Rule:
Before trusting a measure, name everything that moves it.

## Lesson: An idea the notes had already ruled out

Problem:
To make the layers plainer I added a soft shadow past each sheet's edge. The outside reader's first words
were that the steps looked shaded "like relief". The notes from the round before say, in so many words,
that the owner's "layered" is flat steps and not relief.

Root Cause:
I reached for the nearest way to make an edge read, without checking it against what had been learned.

Correct Pattern:
Flat shades, more distinct from one another, with a hard step exactly at the edge. Before adding a cue to a
look, read what the notes say the look is not.

Rule:
Read the lessons for the thing being changed before trying an idea on it.

## Lesson: A match measured at one size and by its middle value

Problem:
I matched the far star to the near star shrunk by the middle tone of the disc, at the size the system view
opens at. A reader then found the far star tiger-striped once wheeled in: dark brown on 35 to 40% of it,
15 to 20% on the near star. Measured, it was 36% against 21%; at the opening size it had been 15% against
17%, which is why I had not seen it.

Root Cause:
Two things move with the star's size on the screen: how much of the glow lies over the disc, and how far the
shades are drawn together. A match at one size says nothing about the next. And a middle value hides how
the tones are spread: two pictures with the same median can be one flat and one striped.

Correct Pattern:
Compare how the tones are spread (the share of dark ground, the darkest tenth against the brightest), at
every size the visitor can bring the thing to: here as the view opens, wheeled in twice and wheeled out.

Rule:
A match is checked at every size the visitor can reach, and by the spread of tones, not their middle.


## Lesson: "Layered" was depth seen through, not sheets

Problem:
The star of flat stepped sheets (each bundle the edge of a sheet, four shades of orange) was answered with
"do you see how the top looks as if its on a clear layer", and a picture of lit rods between panes of glass.
It was the third answer to the word "layered", and my second wrong reading of it (first relief, then paper).

Root Cause:
Both readings were opaque: something lying on something. The owner's picture is transparent: the same kind
of bright thing at several depths, each seen through the one above, fading into the dark. I had also written
my reading into the notes and the memory as a fact ("layered means flat steps of tone"), so it was no longer
questioned.

Correct Pattern:
Build the mechanism the owner's picture names. Three sheets of lines at three depths of the ball; the lower
ones found along the line of sight as glass would bend it, so they slide under the upper lines when the view
turns; each finer, softer, dimmer and more orange than the one above; the ground is the dark underneath, not
a face. Check the depth is real by drawing once with the depths at nothing and taking the difference.

Rule:
A reading of the owner's word is a guess until they confirm it: write it down as mine. When they send a
picture from another world, take the mechanism from it (here: see-through, depth), not the look.

## Lesson: A strong fold needs the flow's path, not two straight steps

Problem:
To fold the lines into the concept's tongues the swirl has to carry a point a long way. In one or two
straight steps the map creased and the lines came out as flights of stairs; at step sizes that could not
crease, the star was mild stripes, unlike the concept.

Root Cause:
The number of steps in the shader is bounded by what a pixel can afford (three lookups a step, for the three
planes). The earlier lesson (two half steps) holds only up to a strength well under what the concept needs.

Correct Pattern:
Follow the flow once, on the processor, when the texture is made (`carried` in `starNoise.ts`: six midpoint
steps a texel), and store where each point ends up in the texture's two spare channels. One lookup then
carries the surface right round a fold. It costs under a tenth of a second once (71 to 92 ms in node at
eight steps; six are used) and fewer lookups a pixel than before (nine, was twelve).

Rule:
When the right way to do a thing is too dear to do at every pixel, do it once and store the answer.

## Lesson: The blend between three planes bends the surface too

Problem:
With the flow's path right, one staircase was still there, always where one plane's say handed over to the
next.

Root Cause:
The three planes carry a point by different amounts, and their weights changed quickly from plane to plane
(the fourth power of the direction). A quick change between two different shifts is a shear of its own.

Correct Pattern:
Weights that change as slowly as they can: the square of each part of the direction (they add up to one on
a ball). And read helper fields at the widest scale that serves: the hills on the slope, read from the
finer swirl's lookup, ruffled every line with the field's smallest bumps; from the wide lookup they are
free and smooth.

Rule:
What is added to a warp is part of the warp. A blend's own slope, and a helper field's, count against the
lines as much as the swirl does.

## Lesson: The far star, wheeled in and turned

Problem:
The system view looked clean in every capture I had (four zooms, straight on). Turned by a drag after ten
notches of the wheel, the star's lines were zigzags.

Root Cause:
The finer folds are eased out on a small star, and the sizes at which they go had been set from the opening
view. Wheeled right in, the star was 250 pixels across and inside that band: four fifths of the fine folds,
each too small to hold its lines. The captures stopped at two notches.

Correct Pattern:
Capture the states a visitor reaches, not the ones the tool starts in: wheel to the stop, then turn in
steps (`turn.mjs` in the scratch folder), on an ordinary window and on the owner's dense screen (`turn2.mjs`),
and set the band from what those show. The same round, a deeper tone tuned from the surface left the far
star lighter than the near star shrunk (dark ground on 12 to 16% against 29%): what counted as "wide open
ground" was measured in pixels, so the far star had almost none. Measured against the star, it has the near
star's.

Rule:
A level of detail is tuned at the edge of its range, in the state the visitor can push it to. A size that
decides a tone is measured against the object, not the screen.

## Lesson: A patch with nothing to look for

Problem:
`tasks/todo.md` was 41 MB and 421,019 lines: one paragraph repeated 83,997 times. It had been so for hours
and through one summary of the work before I opened it.

Root Cause:
An earlier notes patch replaced an empty search text. Replacing nothing with a paragraph puts the paragraph
before every character (the count of copies was the file's length plus one, which is that and nothing
else). Which script did it was not traced; the scripts kept in the scratch folder all require one match.
Nothing looked at the file afterwards.

Correct Pattern:
The text was all still there, between the copies: take every copy out, check the count against the length,
compare with the committed file (no line of it missing), and put the paragraph where it was meant to go.
Every patch requires its search text to be found exactly once, which an empty one never is, and prints the
size of what it wrote.

Rule:
After writing a file, look at its size. A notes file is a file like any other.

## Lesson: Layers of lines read as lines that overlap

Problem:
The owner, on the star with lines at three depths: "I dont want the lines to overlap."

Root Cause:
Depth was built as two more sheets of lines under the top one, each with its own pattern. Where a lower
line passed under an upper one at a slant, the two crossed, and at the size of a screen a dimmer line
crossing a brighter one is simply two lines crossing.

Correct Pattern:
One family of lines, each line with its own depth. The star's lines are now the contours of one field, so
no two can meet; every fourth one is gold and sharp, as if on the top pane, and the ones between are dimmer
and out of focus, as if on panes under it.

Rule:
In a line drawing, give depth to the lines of one pattern. Never lay a second pattern of lines under the
first: lines from two patterns cross.

## Lesson: The contours of a slope are stripes round the ball

Problem:
The owner: "its almost like stripes that wrap around, I dont like that. It should almost look like
topography."

Root Cause:
The lines were the contours of a slope from pole to pole, folded by swirls. Every contour of a slope runs
on round the whole ball, so however it was folded, the bundles stayed long bands. I had ruled out the
other choice myself, in a comment ("a field of hills alone gives rings round every hill: a contour map"),
and never showed it. It was the look the owner wanted.

Correct Pattern:
The field is a land of hills and hollows; its contours close in rings, one inside the next. Swirls still
carry the land, so the rings are drawn out and folded, not round.

Rule:
A look ruled out on my own taste is a guess. When the owner's words can be read as that look, build it and
show it.

## Lesson: The dust in the orbital plane tinted the star's lower third

Problem:
In the system view a faint lighter band lay across the lower third of the star, up to a hard edge. It was
there in the version before, and on the live site, hidden by the busier lines.

Root Cause:
The dust disc is an additive plane that bodies must cover, so it is drawn before them. Its render order
was set against the planets' (0) and not against the star's (-5): the star was drawn first, and the part
of the plane in front of the star's lower half was added on top of it. The comment beside it described
this very fault, for planets.

Correct Pattern:
The disc's render order is below the star's (-6). Found by looking at the blue channel alone, amplified:
the star's own colours have almost no blue, so a veil over it stands out.

Rule:
A plane that bodies must cover is drawn before every one of them: check each body's render order, not
only the common one. For a faint veil, look at one colour channel at a time.

## Lesson: Thinning by the slope breaks a far star's lines into dashes

Problem:
The first far star with contours was a scatter of short dashes.

Root Cause:
Contours were let go where they would touch, by the slope at the pixel. On a small star that is nearly
everywhere, and the slope changes along a line: so a line came and went along its own length.

Correct Pattern:
A far-off star lets contours go by its size on the screen (one number that changes smoothly over the
disc), sooner than they would touch. The slope still decides on a steep place of a near star, where it is
rare.

Rule:
What decides whether a line is drawn must not change along the line.

## Lesson: Depth given by region is a gradient, not layers

Problem:
The first topographic star gave each contour its depth by its height: gold on the high ground, dim in the
hollows. An outside reader called it "mostly flat... a single layer of contours with a brightness gradient,
not glass panes".

Root Cause:
Things read as lying over one another only where both are seen in the same place. With depth by height
the bright lines were in one part of the star and the dim ones in another, so nowhere did a bright line
have a dim one beside it.

Correct Pattern:
The panes are interleaved: every fourth contour (the index line of a map) is on the top pane, the ones
between are on the panes under it. Dimmer, softer lines lie between the bright ones everywhere, and since
all are contours of one field, none crosses another. It is also what a map does, so it reads as topography
more, not less.

Rule:
To show one thing over another, put them side by side across the whole picture. A change of tone from one
region to the next is shading.

## Lesson: A page without a canvas can still fetch the entire scene

**Problem:** On a cold visit to the public `/#simple` page, Chrome fetched six GLBs totaling 3,123,919 encoded bytes, with no canvas on the page. The local production build requested the same models.
**Root cause:** The app imports the scene modules at startup. HomeSet, CockpitSet and ProbeSet start preloading assets when imported, before React decides whether to mount the world.
**Correct pattern:** Defer the 3D imports and preloads until the visitor asks for a 3D view. Done on 2026-12-12: `World` is loaded with `import()` (`src/App.tsx`), started at once only for a visitor who arrives on the scene, and `tools/qa/simpleload.mjs` fails if the built plain page fetches a model, a scene texture or the scene's code.
**Rule:** Test direct entry to Simple view in a fresh browser context. Check network requests before and after entering 3D as well as counting canvases.

## Lesson: Hidden controls can still take focus

**Problem:** Tab after Simple view on the home screen visited the seven projects and Home invisibly.
**Root cause:** The orbit label group uses opacity and aria-hidden while its buttons remain focusable.
**Correct pattern:** Make the group inert outside orbit and keep keyboard focus on a visible control when the scene changes. Done on 2026-12-12: the labels take `tabIndex` from the state they belong to (`src/ui/OrbitHud.tsx`), and `tools/qa/keyboard.mjs` walks the Tab order of every state (it fails 8 of 9 on the site as it was).
**Rule:** Walk the actual tab order in each scene, checking the focused element and its ancestors.

## Lesson: The page's own libraries were packed into the 3D file

Problem:
After the scene was made a download of its own, the plain page still fetched the 383 KB file of 3D
libraries.

Root Cause:
Three things, each found by reading what the built first file imported, not guessed. `manualChunks` as a
list of package names put React's own parts (`react-dom/client`, the JSX runtime, `scheduler`) wherever
their first importer was, which was the 3D file. Vite's own loader of later files (`vite/preload-helper`)
landed there too. So did `use-sync-external-store`, which zustand needs.

Correct Pattern:
`manualChunks` as a function that sorts by package: what the page needs (React, zustand and what they
need, the preload helper) into one file, three and gsap into their own, every other package into the 3D
file. Then read `dist/index.html`: it must not name the 3D file.

Rule:
After splitting a download off, read what the first file imports. A shared helper in the wrong file
undoes the split without an error.

## Lesson: A link that was shown and could not be pressed

Problem:
The loading screen's new link to the one-page portfolio was drawn, and a press on it went to the scene
behind it.

Root Cause:
The interface layer lets presses through (`pointer-events: none`) and every control takes them back for
itself. The new control did not. A picture of the screen showed nothing wrong.

Correct Pattern:
`pointer-events: auto` on the control. `tools/qa/loading.mjs` holds the models back, presses the link and
checks where it leads.

Rule:
A new control is checked by pressing it. A screenshot proves that it is drawn, and nothing else.

## Lesson: The ground under a display's text was lit by the scene

Problem:
On a phone, the MyRoom display was pale grey-brown behind white text (ground 160 of 255; every other
project 1 to 10). It was the same on the live site.

Root Cause:
The probe's screen was a glossy lit surface. Beside that planet, at that angle, it caught the star.

Correct Pattern:
The screen is drawn unlit (`MeshBasicMaterial`): the ground under text does not depend on where the
light is. Measured for all seven projects afterwards: 1 to 7 of 255.

Rule:
Where the page's text lies over the scene, the surface under it is unlit, and it is measured for every
project, not looked at for one.

## Lesson: Words showing through the status line

Problem:
On a phone the display's status line lay over the last line of the preview, both readable at once.

Root Cause:
A project with no links has its status line floating over the corner, and the preview's text faded out
only at the very bottom, under it.

Correct Pattern:
In that case the text is gone before it reaches the line (`.project.no-links` and a mask that ends above
it), so the line stands alone.

Rule:
Text that fades out under another line of text must be fully gone before it gets there.

## Lesson: A fade at the end of a row that fits

Problem:
At 320 px the simple view's last section link was dimmed and cut off beside the way back.

Root Cause:
The row needed 270 px and had 249. And at every width, a fade over the row's last 10 px dimmed the end
of the last link even when the row fitted.

Correct Pattern:
Closer links and a narrower way back at 350 px and under; no fade at all, since nothing is cut off.
Measured at eleven widths from 320 to 430 px: what the row needs against what it has.

Rule:
A fade says there is more. Where everything fits, it only dims what is there.

## Lesson: A shade as wide as the menu, on a window wider than it

Problem:
On an upright tablet a dark block with a hard right edge stood behind the menu.

Root Cause:
The shade behind the phone menu was sized from the menu (its width plus a fixed amount), and a tablet in
portrait is wider than that.

Correct Pattern:
The shade spans the window (`100vw` from the window's left edge).

Rule:
A shade that is meant to reach the window's edge is sized from the window.

## Lesson: Lines brighter than the concept's are lines that shout

Problem:
The owner found the star's lines "a bit too noticeable".

Root Cause:
The brightest tenth of the star measured 146 of 255 against the concept's 126, and the lines were wide
with a glow round them. Each earlier round had asked for more (denser, more layered), and the lines had
been pushed past the picture they came from.

Correct Pattern:
Thinner lines, less glow, tones brought down until the brightest tenth is the concept's (126). The three
panes keep their order, so the depth is still there.

Rule:
When a thing is tuned up over several rounds, measure it against the reference again before showing it.


## Lesson: A transition built of stages jolts where they meet

Problem:
The owner asked for a smoother launch. Stepped a frame at a time it had 14 abrupt changes of speed: the view
swung at 2,300 degrees a second for one frame, the lens snapped to a long lens and back, and the lander
stood still twice on its way up.

Root Cause:
The launch was five tweens end to end, each with its own easing. An ease-in ends at full speed and the next
ease-out starts at full speed in another direction. Three tweens in a row drove the lander's height, and each
began from standstill. Two tweens wrote the camera's position at once for a tenth of a second. The lens was
eased by adding a share of the difference every frame, which depends on the frame rate. And a curve through
points 200 and 1,800 apart was read by its parameter, not by distance, so the camera crawled, then leapt.

Correct Pattern:
One clock from lift-off, and every moving thing worked out from the time alone: the lander's distance along
one path, the camera's distance along one path (its speed a share of how far it has come), the point it
looks at, the lens. One writer for each. `tools/qa/launch-trace.mjs` measures the speeds a frame at a time.

Rule:
Build a transition as one function of time. If two tweens must meet, they meet at rest. Never ease by adding
to a value each frame. Read a curve by distance, not by its parameter. Measure speeds before and after.

## Lesson: Turning one quality down took another with it

Problem:
After the star's lines were made subtler the owner said the star "is missing the layered look".

Root Cause:
The layers were carried by brightness alone: three panes, three levels of gold. Bringing every line down to
the concept's tones squeezed the three levels together, and nothing else told the panes apart. The check
after the change measured the tones and asked a reader whether the lines were subtler, not whether the
layers were still seen.

Correct Pattern:
Give depth a second cue that does not depend on brightness: focus. The top pane's lines are thin and crisp,
deeper ones wider and softer. Then brightness can stay low. A blind reader ranked the new star between the
loud one and the flat one on both counts, and named focus as what was missing before it was added.

Rule:
Before tuning a thing down, list what else the owner has asked of it, and check each of those after. One cue
for one quality is fragile: give a quality the owner cares about two.

## Lesson: "Less detailed" in the far view meant none

Problem:
The owner had said the star "can be less detailed" in the system view. It was drawn with a dozen bold lines.
They then asked for it plain.

Root Cause:
A small star with a few heavy lines is not a simpler version of the near star; it reads as a different,
cruder object. Thinning kept the wrong thing (line weight) and lost the right one (fineness).

Correct Pattern:
The far star has no lines. They fade out as the system fades in and back in on the way home, so the star is
never seen to switch.

Rule:
When a detailed thing must be shown small, show the owner the option with none of the detail next to the
option with less of it.

## Lesson: A thing switched on at a threshold pops

Problem:
In the launch the engine's spark and its long trail appeared in one frame when the lander passed a height,
and vanished in one frame when the system view took over.

Root Cause:
`visible = lift > 300`: a switch, for a thing 200 pixels long.

Correct Pattern:
The switch stays (nothing is drawn while it is off), and an opacity runs from 0 to 1 over the next stretch
of the climb and back to 0 as the lander nears the star.

Rule:
A thing that appears during a move fades in over part of the move; a bare switch is for things too small to see.

## Lesson: Depth bought with brightness is loudness

Problem:
The star's layers were brought back by making the top pane's lines gold and heavy. The owner's answer:
"not layered enough, nor subtle enough". One change had missed both things they wanted.

Root Cause:
Everything on the star followed the same land: the lines were its contours and the ground's light and dark
was its height. Nothing lay behind the lines and went its own way, so the only thing that could say "in
front" was a brighter line, and a brighter line is a louder star.

Correct Pattern:
Put something under the lines that does not follow them (a soft glow in patches of its own, drifting its own
way), light the deep lines by it, and draw each pane as a sheet of its own with its own focus. Keep the
bright lines few and thin.

Rule:
When a thing must be both deeper and quieter, the depth has to come from what lies behind, not from contrast in front.

## Lesson: A layer too faint to see is no layer, and a patch too strong is a stain

Problem:
The first quiet versions had deep lines so faint that an outside reader scored them the least layered of
all ("the deep pane is almost missing"), and their strong dark patches read "as stains or dirt".

Root Cause:
I judged them enlarged, where the faint lines can be seen. At the page's size they are gone, and what is
left is bright lines on a blotched ground.

Correct Pattern:
Every pane stays plainly visible at the page's size. Quiet comes from fewer bright lines and from open
ground between bundles of lines, and the patches under the panes stay mild.

Rule:
Judge a layered thing at the size it is seen: each layer must be findable there, or it does not count.

## Lesson: Lines spread evenly are busy; gathered lines with open ground are calm

Problem:
Four panes of evenly spread contours were quieter than before but no more layered to outside readers, and
one called them a map with line weights.

Root Cause:
Evenly spread, the dim lines fill every gap between the bright ones, so the eye finds no rest and no
"behind". The concept, and the earlier star the owner called "pretty close", have lines gathered in bundles
with open dark ground between.

Correct Pattern:
Terrace the land: gather most of the contours beside each top-pane line and leave the ground between two
bundles nearly level. They are still contours of one land, so they still close in rings and never cross.
Two readers then scored it the most layered and the quietest of the set.

Rule:
Before changing tones again, look at where the lines are: spacing carries as much of the look as brightness.

## Lesson: A slope read from the pixels around cannot follow a change within a few pixels

Problem:
With the contours gathered into bundles, the soft deep lines came out stippled, like dots.

Root Cause:
A line's width on the screen was worked out from how fast the contour number changes between neighbouring
pixels (`dFdx`, `dFdy`). In a bundle that rate changes within three or four pixels, and the reading is taken
over blocks of two.

Correct Pattern:
Read the slope from the smooth land, and multiply by how much the terracing gathers the contours at that
point, which is known exactly (`closer` in `StarBody.tsx`).

Rule:
Take screen derivatives of the smoothest thing available and apply sharp remapping to the result by formula.

## Lesson: Two variants that should differ and do not: the knob is capped somewhere

Problem:
Several variants meant to test the blur of the deep lines measured the same to the last digit.

Root Cause:
The blur was capped at a share of the gap to the next contour of any pane, and the cap was already the
smaller number, so the knob did nothing.

Correct Pattern:
Each pane is drawn as a sheet of its own and its blur is capped by the gap to the next line of the same
pane, which is two to eight times wider.

Rule:
Before reading a set of variants, check by measure that they differ; if two are identical, find the cap before tuning further.

## Lesson: A blind reader's score is only good inside its own read

Problem:
The same picture of the live star was scored 8, 7.5, 4, 8, 4 and 6 for "layered" by six readers.

Root Cause:
Each reader sets a scale from the pictures in front of them. A score says where a picture stands in that
set, not how good it is.

Correct Pattern:
Put the version to beat in every read, compare ranks within a read, ask for direct pairwise comparisons, and
run more than one read before believing a result. Report the spread, not the best number.

Rule:
Never compare scores across reads; compare places within a read, and repeat the read.

## Lesson: Turning everything down together drops the faintest layer first

Problem:
The owner called the star's layering good and asked for its lines to be "almost like undertones". Scaling
every pane's lines down together gave an undertone, and two readers scored its layering 4 and 5 against 8
for the star before: the deep panes had gone under what the eye can see, and one kind of line was left.

Root Cause:
The layering rests on telling two kinds of line apart, a crisp one in front and a soft one behind. The
soft kind was already the faintest, so it was the first to vanish. Making the soft kind relatively stronger
instead read as ribbing, which is more visible, not less.

Correct Pattern:
Give each pane's lines a fixed step above the ground under them (so they are equally faint on the dark and
the light side), turn the top pane down the most, and stop at the strength where two kinds of line can
still be told apart. Show the owner the next strength on either side.

Rule:
When one quality is praised and another is to be turned down, find by measure where the first starts to go, stop there, and say so.

## Lesson: A tone that follows faint lines reads as shading

Problem:
With the lines turned down, dark lobes appeared along some of them, like dents lit from one side.

Root Cause:
The land's deepest hollows were darkened, with an edge that followed a contour. Strong lines had hidden
that edge. The owner has turned relief and shading down before.

Correct Pattern:
The hollows are now a shade darker over a wide, soft range. The ground's light and dark comes almost wholly
from the glow that does not follow the lines.

Rule:
When a loud thing is turned down, look again at everything it was hiding.

## Lesson: Sliding is ink; changing shape where it stands is plasma

Problem:
The owner asked for the star to move like plasma, "like that of lava lamps or plasma tubes or plasma
globes". It moved like ink.

Root Cause:
Every moving part was one fixed pattern read at a place that drifted, so shapes kept their form and slid.

Correct Pattern:
Lay two patterns together, one rising and one sinking, and draw the contours of their sum. Where two hills
pass the ground swells; where a hill passes a hollow it sinks away. Rings are born, join and part where they
stand, and nothing travels across the ball. The glow under the lines is built the same way.

Rule:
For a body of fluid, make shapes change in place by adding patterns that move against each other; a single pattern moved along is a flow.

## Lesson: Try a new measure on two cases known to differ

Problem:
I wrote a measure to split the star's motion into sliding and change of shape. It gave 88% to 96% "shape"
for the old motion and the new alike.

Root Cause:
Thin lines that move by more than their own width no longer overlap at any single shift, so nearly all
change counted as change of shape.

Correct Pattern:
I dropped the number and judged the motion from frames taken a few seconds apart, where rings can be seen
to appear, join and close, and gave the owner the motion as a clip.

Rule:
Before quoting a new measure, check that it separates two cases you already know to be different.

## Lesson: Judge a small thing's texture at the size it is seen

Problem:
The owner asked for "just a little bit of texture" on the star in the system view. My first two textures
(soft patches of glow, a fine grain) looked like something in an enlarged cut-out and were invisible on the
star as a visitor sees it, some 125 pixels across.

Root Cause:
Both were tuned for the near star, which fills the window. On a small ball a faint, broad patch is a
smudge and a fine grain is below what the eye separates. The first sheet I looked at was scaled down as
well, which hid the difference between the candidates altogether.

Correct Pattern:
Cut the object out at one screen pixel to one picture pixel, at every size it takes (here three zooms),
and choose there. Enlarge only to check for flaws. What showed at that size was the land's own height as
tone: features a quarter of the ball across, folded by the swirls.

Rule:
Choose a texture at the object's real size on the screen; a sheet scaled up or down is for finding flaws, not for choosing.

## Lesson: A filler field is still a claim

Problem:
Writing the resume profiles, I gave the cardboard chair a "tools" value of "Team of 4" to fill the field. The owner never
said how many were on the team.

Root Cause:
The template has a slot under every project, and I filled it rather than leave it empty.

Correct Pattern:
Caught on review before rendering and left the field empty. Every word about the person comes from their answers or their
own files; an empty slot is better than an invented one.

Rule:
Before rendering a resume, read every short field (tools, titles, dates) against the owner's own words, not only the bullets.

## Lesson: A path that points at the star ends in the star

Problem:
After the launch, in the zoomed-out view, the lander was seen flying into the star.

Root Cause:
Downrange ran straight along the line to the star, and its length was about the star's distance. Nothing checked where the path ended once the camera pulled back.

Correct Pattern:
Bend the path away from what it must not reach (`landerPath.ts`), and let the lander fade out as the system view comes in, so it is gone into the distance before the view is wide.

Rule:
Check a moving thing's whole path in the widest view that shows it, not only in the frames where the camera follows it.

## Lesson: One object, one source

Problem:
The simple view's star was a separate ink drawing. When the 3D star changed, the drawing stayed behind, and the owner disliked it.

Root Cause:
Two hand-made versions of the same object drift apart.

Correct Pattern:
Draw the picture from the 3D object itself, with its own materials, bloom and tone curve (`tools/art/herostar.mjs`), and run the tool again after each change.

Rule:
When an object appears in two views, make one view's picture from the other's source.

## Lesson: More content can break a layout that was tuned for less

Problem:
The simple view's turning chart had overlapping planets and missing labels once the projects went from seven to ten. The release that added them did not run qa/simple, so nobody saw it.

Root Cause:
The lanes are spaced to fit the chart, so more lanes meant tighter spacing. Planet sizes and the narrow search for lane speeds were still tuned for seven planets.

Correct Pattern:
Size planets to the lane spacing, and search lane speeds widely from several starts (`turningSystem`). Simulate every rest outside the browser to find the cause fast, then confirm with qa/simple.

Rule:
After any content change that adds, removes or moves projects, run qa/simple as well as journey and phone.
