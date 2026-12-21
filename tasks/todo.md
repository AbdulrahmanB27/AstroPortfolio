# Space Portfolio — Rebuild Plan (2026-11-17)

Full visual rebuild from scratch. The July implementation is archived in `_legacy/`
(procedural JSX primitives, placeholder content). Brief: `Space_Portfolio_One_Shot_Super_Prompt.md`.

**Narrative:** Meet the engineer → Prepare for the mission → Launch → Explore the work.

---

## 1. Audit summary (Phase 0)

- Old stack: Vite 7 + React 19 (JS) + R3F 9 + drei 10 + GSAP + Zustand. ~6k lines, every asset a
  three.js primitive with default materials. No reference images in the repo. Not a git repo.
- Old content (`src/data/data.json`) is invented placeholder (wrong university, fake jobs, fake GPA,
  unverified links). `public/resume.pdf` was a 37-byte dummy. None of it is reused.
- Features to preserve: 5-item home menu, cockpit personal console, launch cutscene, 3D orbit of
  project planets, project view, star click, `/admin` editor + JSON export + local drafts,
  schematic grid (Shift+G), typed `admin` shortcut, ↑↑↓↓←→ flight mode, Death-Star-like discovery →
  Falcon-like ship, Alt+launch tether gag, AB constellation.
- Deliberately dropped because the brief rejects them: the 2D "Simplified View" page and the
  full-screen "Star Core" dashboard (star click now returns to the home planet).
- Tools actually available: Blender 5.3 headless (Steam install, Cycles CPU + Intel oneAPI),
  Codex CLI (image generation, for concept references), Playwright + system Chrome, Claude subagents.
  Blender MCP live-session server is NOT connected → all modelling is scripted headless.
- Machine for every FPS claim: Intel Core Ultra 7 258V, Intel Arc 140V integrated GPU, 32 GB.

## 2. Architecture

- **Stack:** Vite 7, React 19, TypeScript, three 0.182, @react-three/fiber 9, drei 10, GSAP 3,
  Zustand 5, postprocessing. Fonts self-hosted through `@fontsource` (no runtime CDN).
- **Two static entries:** `index.html` (experience) and `admin/index.html` (content studio).
  `base: './'` → works at any GitHub Pages path with no rewrites. `404.html` bounces to the site.
- **Content:** single `public/data/portfolio.json`, fetched at runtime, normalised + validated by
  `src/content/schema.ts` (shared by site and admin). No content in components.
- **One world, true scale (metres):** landing site at the origin on a 150 m-radius home planet;
  star 2.4 km away; project planets on orbits 4–17 km. Launch and star-return are therefore real
  continuous camera moves, not scene swaps. Camera near/far follow altitude.
- **Sets:** `Sky` (stars, AB constellation, nebula) · `Star` · `HomeSet` (terrain, astronaut, rocket)
  · `CockpitSet` (baked interior, sits inside the rocket capsule) · `SystemSet` (orbits, planets,
  grid, labels) · `Probe` (project terminal) · `Flight` (ship, station). Sets mount/hide by mode so
  nothing unseen animates.
- **State machine (`src/state/director.ts`):** modes `boot → intro → home ⇄ cockpit`,
  `home → launch → orbit ⇄ project`, `orbit → home`, `orbit ⇄ flight`. Every transition is one GSAP
  timeline with a single owner, an input lock, skip (`progress(1)`), and a reduced-motion variant.
  Per-frame data never goes through React/Zustand (lesson from July).
- **Camera:** one rig; every hero shot is an authored pose with three aspect variants
  (wide ≥1.5, standard, portrait <0.8) in `src/world/shots.ts`.
- **In-world screens:** cockpit console and probe display are real DOM, positioned every frame on
  the projected rectangle of the physical screen mesh while the camera faces it head-on → crisp,
  accessible, scrollable text that is still bolted to the hardware.
- **Assets:** `tools/blender/*.py` build every model headless and export GLB to `public/models/`.
  Cockpit lighting is baked in Cycles to one atlas; hero props carry baked AO in vertex colours.
- **QA hooks:** `?view=home|cockpit|orbit|project` `&tab=` `&project=` `&t=` `&seed=` `&n=<4|8|12>`
  (synthetic project count). `view=flight|deathstar` only in dev or `VITE_QA=1` builds.
  `tools/qa/capture.mjs` shoots every locked state at 1920×1080, 1366×768, 390×844.

## 3. Art bible (locked)

| Surface | Material decision |
|---|---|
| Space | near-black `#05060a`, sparse stars with slight temperature variation, one faint warm-grey nebula band |
| Star | HDR emissive granulated surface, white-yellow core `#fff3cf` → amber limb `#ffb23e`, layered soft corona, bloom tuned so adjacent text/geometry survive |
| Home rock | matte slate/charcoal `#3b3f47`→`#22252b`, fine regolith + boulders, baked AO, raking warm key, cool fill so backlit faces never go to black |
| Rocket | off-white ceramic panels `#d9d6cf` (semi-matte), graphite engine section `#2a2d33`, brushed metal legs, dark glazing, 3–4 tiny amber marker lights |
| Astronaut | off-white fabric with ribbed graphite joints, gold-tinted visor (glossy), graphite backpack, amber chest light |
| Cockpit | graphite/naval painted metal, ribbed hull, padded seat, amber + cool-white practicals, warm star spill through the window, fully baked |
| Screens | dark warm-black glass `#0b0d10`, off-white type `#ece7dc`, amber accent `#f2b45a`; no neon blue |
| Planets | muted individually designed worlds (rock, banded gas, ice, desert, ocean, ember, moon), lit by the star, dark far side, thin rim |
| Orbits | hair-thin warm-grey lines, low opacity, never brighter than a label |
| UI type | Michroma (wide caps, identity + small labels) / Manrope (everything readable). Off-white on dark, amber accent only |

Shape language: clean, chamfered, intentional proportions; no default primitives, no toon outlines.
UI: almost none persistent. Plain language. No fake coordinates or dashboards.

## 4. Hero shots (locked camera states)

1. **HOME** — astronaut back-left foreground, star centre over curved horizon, rocket right-of-centre
   mid-ground, identity top-left, menu right column. Portrait: star upper-middle, astronaut
   lower-left, rocket lower-right, menu stacked low.
2. **COCKPIT** — from behind the seat; ribs, ceiling, floor visible; window with star above the
   console; main screen dominant and readable. Portrait: pushed in so the screen spans the width.
3. **ORBIT** — three-quarter view from above the plane, star centre, readable ellipses, labelled
   planets, system fits with margin at all three sizes.
4. **PROJECT** — planet large on the left (top on portrait), survey probe with display on the right
   (below on portrait).
5. **FLIGHT** — chase view above the plane, ship readable, station only discernible far out.

## 5. Phases and gates

- [x] **P0** Audit, plan, scaffold, capture harness, Blender pipeline proven end-to-end
- [x] **P1** Home hero: terrain, astronaut, rocket, star, sky, menu (critique passes p0-p3, then judge rounds)
- [x] **P2** Cockpit: baked room, console UI (About/Skills/Resume/Contact)
- [x] **P3** Opening cinematic, cockpit in/out, launch (+ skip, reduced motion, rapid input)
- [x] **P4** Orbit system, labels, planets, probe project view, star return, 4/8/12 scaling
- [x] **P5** Content JSON + `/admin` studio (auto-load, validate, draft, export, grid) + Pages build
- [x] **P6** Secrets: flight, station, alt ship, tether launch, AB constellation
- [ ] **P7** Gauntlet: functional matrix, perf and production build are done and green; the independent
      visual judge has NOT passed the gate below (scores per round are in `tasks/verification.md`)

Gate for each visual phase: rubric average ≥ 4.3, nothing below 4, judged from screenshots.

## 6. Test plan

- Automated: `npm run typecheck`, `npm run build`, `npm run qa:capture` (screenshots + console
  error collection), schema unit checks via `npm run qa:schema`.
- Manual/browser: full journey, rapid clicks during transitions, skip, reduced motion, resize,
  keyboard focus order, touch (mobile emulation), cold-cache load, admin round trip.
- Evidence goes to `tasks/verification.md`; nothing is claimed there that was not run.

## 7. Known risks

- Integrated GPU: bloom + large star shader + shadows must stay inside 60 fps → baked lighting,
  frozen shadow map, DPR cap, half-res bloom.
- Scripted Blender modelling quality → preview renders reviewed before any GLB ships.
- True-scale world → depth precision; mitigated by altitude-driven near/far.
- DOM-on-screen alignment on phones → dedicated portrait shots.
- Real content is thin (one verified project, no resume PDF) → clearly marked placeholders.

## 8. Review (2026-11-19)

- Built: everything in phases P0-P6; see `README.md` for what exists and how to run it.
- Verified: see the Phase 7 table in `tasks/verification.md` (all automated checks green on the last code state).
- Not achieved: the P7 visual gate. Five independent judge rounds ended at Home 3.81, Cockpit 3.31, Orbit 3.44,
  Project 3.81 against a bar of 4.3 with nothing below 4.
- Next work, in the order the last judge report ranks it:
  1. Phone cockpit and phone project shots that keep the screen mounts in frame (likely an upright console
     screen in the cockpit model, which means a rebake).
  2. Hero-scale materials: home terrain strata instead of repeated slab stacks, finer star granulation, gas
     giant storms and band structure, less uniform crater stamping, restrained lava glow.
  3. Orbit label hierarchy: clearer leader endpoints, brighter secondary text, orbit strokes broken behind labels.
  4. A visible landmark through the cockpit exit and the middle of the launch.
  5. Cockpit detail pass (key legends, panel seams, fasteners) with more warm window spill, then rebake.
- Owner content still missing: real project entries, education and experience details, a resume PDF.

## 9. Art pass review (2026-11-19)

- Done from the list above: items 1-5 (phone bezels via a narrower monitor, terrain, planets and star, label
  leaders, hatch and launch landmarks, cockpit detail and rebake). Details and evidence: "Art pass" in
  `tasks/verification.md`.
- Still open:
  1. ~~Re-measure frame rates on mains power with the app's preview pane closed.~~ Done: 59.6-60 fps in
     every view; see the art-pass section of `tasks/verification.md`.
  2. The visual gate is still not met; the judge's remaining themes are the phone project probe being cropped,
     the dense phone system map at 12 projects, the flat lit hatch panel, and planet/terrain craft generally.
  3. A stray stencil ("THR") floats beside the throttle on the cockpit deck; fixing it needs a rebake.
  4. Owner content: real projects, education and experience details, resume PDF.


## 10. Content port from the live site (2026-11-19)

- [x] Ported the owner's real content from `main` of github.com/AbdulrahmanB27/AstroPortfolio (the live site at
  abdulrahmanbahjat.com) into `public/data/portfolio.json`: profile, education, experience and activities,
  skills, contact links, and seven projects (Sweet Moment Chocolates, MyRoom, MyKitchen, PrayerLock,
  AstroPortfolio, VEX Robotics, Minecraft Adhan Clock).
- [x] Copied `public/resume/Abdulrahman-Bahjat-Resume.pdf`, `public/CNAME` and the project images
  (`public/media/projects/`) byte for byte from `main`.
- [x] Mapping: old `tagline` -> `summary`; old `summary` + `description` + `process` -> `description`;
  `technologies` -> `tags`; activities folded into `experience`. The six art-passed planet slots (lane, phase,
  type) were kept and re-assigned by fit; AstroPortfolio is a new `moon` body sharing lane 6.
- [x] PrayerLock was `placeholder: true` on `main` (no screenshots or links yet). Set to false here because the
  rebuild prints "Placeholder" on its orbit label and hides it from the resume; the text is the owner's own.
- [x] AstroPortfolio screenshots on `main` showed the previous site; replaced with fresh captures of this build.
- [x] `tools/qa/shots.json`: `project_sparse` now opens PrayerLock (the old placeholder entry is gone).
- [x] Real entries are long enough to overflow the probe display, which exposed a clipping bug: fixed in
  `src/ui/ui.css` (`align-content: safe center`; image column anchored to the top). New check
  `tools/qa/panels.mjs`: 7 projects x 3 sizes, all reachable.
- [x] `journey.mjs` and `admin-roundtrip.mjs` no longer hardcode six projects or an exact URL string.
- [x] Verified: qa:schema 0 errors / 0 warnings; build; qa:journey 20/20; qa:admin 15/15; captures `port`,
  `port2`, `port3` with 0 console errors.

## 11. Owner feedback round (2026-11-25)

The owner reported four problems. All four are addressed; evidence is in the matching section of
`tasks/verification.md`.

- [x] **"The sun does not look good."** New star: luminous golden core darkening to deep orange at the limb,
  fine convection cells, a few small sunspot groups with penumbrae, corona with streamers, flame tongues and
  arches. Built on a pre-generated noise texture (`src/world/starNoise.ts`), which is also cheaper to draw.
- [x] **"Visuals are glitched on Firefox."** Reproduced with the installed Firefox: freezes of 1 to 1.7 s in the
  middle of transitions. Cause and fix: see lessons (light count recompiles; shadow map refresh). All
  transitions now run at 60 fps in Firefox with no shader linking mid-transition. I could not look at the
  owner's own Firefox window (the access request was not answered), so anything beyond what the tests show is
  unknown.
- [x] **"Screens are too small to be usable; scrolling should zoom in."** The establishing shots are a little
  closer, and both displays now have a reading mode: scrolling, clicking the display or its zoom button pushes
  the camera in until the display fills the view (about 3x the area on a laptop, 20 px text); Escape, clicking
  outside or scrolling up at the top pulls back. On phones the reading panel grows to the full height.
- [x] **"Going back to the home planet puts the camera under the planet."** The return path is rebuilt (see
  lessons). From any turned, tilted or zoomed view the camera now swings round on its orbit and comes down
  from above; longest frame 19 ms in Chrome, 40 ms in Firefox.

Not done / open:
- The owner's Firefox was not observed directly; ask them to confirm.
- Safari and real phones remain untested.

Shipped with round 2 (see the end of section 12).



## 12. Owner feedback round 2 (2026-11-26)

The owner asked for five changes and a check of the phone layout. All done; evidence is in the matching
section of `tasks/verification.md`.

- [x] **Home menu:** three destinations instead of five: "Launch into orbit" (projects), "Enter the cockpit"
  (About, Skills, Resume, Contact on the mission computer; it reopens on the page last read) and "Simple view".
  Each shows its hint line all the time.
- [x] **Simple view (new):** the whole portfolio as one plain scrolling page (`src/ui/SimpleView.tsx`), laid
  over the scene, which stops drawing while it is open. It has its own address (`#simple`): it opens straight
  from a link without playing the opening shot, and Esc, its Back button or the browser's Back closes it.
- [x] **Displays:** the zoom icon is gone. From a distance a display is a preview that does not scroll; the
  first scroll (or tap, click or swipe) only zooms, and the page starts to move once the display has arrived.
  The cue under a display is now a fixed status line that always says what scrolling will do.
- [x] **Project view:** a click or tap on empty space steps back (zooms out first if zoomed, then returns to
  the system view). A click on the planet being looked at does nothing. The Back pill stays.
- [x] **System view:** the "Home planet" pill is removed. The hint line reads "Select a planet to view its
  project · Select the home planet to land"; on phones the project list header says "Tap Home on the map to
  land". The home planet's label is now always placed, even when the map is crowded.
- [x] **Flight mode:** the star, the planets, their moons, the home planet and the station are solid: the ship
  slides past on a glancing touch and is stopped and pushed back on a head-on one, with a small ring of light
  and a short shudder. The chase camera rides over bodies instead of passing through them. Boosting leaves a
  trail from each engine (two streaks on the scout, one band on the freighter) and opens the view slightly.
- [x] **Phones:** new test `tools/qa/phone.mjs` goes through every state with real touch input at six sizes.
  Found and fixed while doing it: the simple view's section links shifted the whole interface; "Scroll for
  more" could show with nothing more to scroll (and vanish at the first touch); the Home label could be
  hidden in landscape; on tablet-shaped windows the home menu sat on top of the lander (it now drops onto the
  ground at the lower right for windows narrower than 3:2). Pulling down at the top of a zoomed display zooms
  back out on touch screens.
- [x] QA scripts updated for the new controls; whole regression run in Chrome and Firefox.

Not done / open:
- Tested on emulated phones and tablets in Chrome only: no real phone, no Safari.
- Flight mode still cannot be unlocked on a phone (the code is typed on a keyboard), and there is no boost on
  touch (Shift only).
- The owner has not yet confirmed either round on their own devices.

Shipped (2026-11-26): both rounds were committed as `9fabb4f`, pushed, and merged into `main` through pull
request #8 (merge commit `4002dde`). The Pages deploy succeeded and the live site serves this build: the home
screen was opened there (three-button menu, no console errors), the live `data/portfolio.json` matches the
repository (seven projects, no placeholders) and the resume PDF downloads. Only the home screen was looked at
on the live site; the full test runs were against the local build of the same code.

Afterwards `CLAUDE.md` was brought up to date with the site: the three-button menu, the star and the home
planet as the way back to the surface, the cockpit, reading mode and simple view, the studio's visual
settings, and how the hidden extras are triggered. Its workflow rules were left as they were.


## 13. Owner feedback round 3 (2026-11-26 and 27)

The owner sent a screenshot of a Firefox fault and asked for six changes. Evidence is in the matching section
of `tasks/verification.md`.

- [ ] **"I'm getting a screen like this on Firefox"** (the lower two thirds of the home screen black, the menu
  drawn over it). NOT reproduced, so NOT fixed. Tried: hidden and visible Firefox 161 at the reported size; a
  visible window at this screen's own density (2880x1800 at 200%), eight reloads; every path (simple view,
  cockpit, reading, launch, a project, landing, another tab, minimise, restore, maximise); the real screen
  captured each time, not only the browser's screenshot. What the report itself shows: the block is pure
  black (0,0,0), a colour the page never uses; no page element has that box; the scene's values were all finite.
  So it comes from the renderer's output or from Firefox's compositor, on a condition I have not met.
  Left in for the next attempt: `?debug=nofx`, `msaa0`, `pcf`, `title`, `hdrscan`, `?dpr=`, and
  `tools/qa/native.mjs`. No renderer change was made on a guess. Needed from the owner: which screen it was on
  (the screenshot is 1862x941, which is not this laptop's screen), whether a reload clears it, and whether it
  is there every time.
- [x] **Astronaut:** feet a shoulder's width apart (0.47 m between the feet, shoulder joints 0.54 m apart),
  toes turned out a little, both soles flat. Rebuilt from `tools/blender/build_astronaut.py`.
- [x] **Menu hints** show only while a button is pointed at or focused, in the gap under its label; nothing
  moves when one appears.
- [x] **"Launch into orbit" is now "Launch".**
- [x] **Sizes:** Launch is the headline (2.3 to 2.8 times the cockpit label, by window size), "Enter the cockpit" sits right
  under it.
- [x] **Simple view is no longer a menu button:** a small control in the lower right corner (top right on
  tablet-shaped windows, where the menu has the lower right). It appears 0.7 s after Skip has gone.
- [x] **Simple view restyled:** a still of the home scene as the header with the name standing at its foot, a
  painted starfield behind the page, the star and one flat planet per project as the index of the project
  list (same type, colours, ring and moons as the 3D planets), the project's planet in place of a picture
  where a project has none, the section being read marked in the bar. No canvas, no looping animation.

Found and fixed on the way:
- The interface layer could be scrolled by script (a keyboard focus or a test hover moved the whole menu). It
  is now `overflow: clip`.
- A visitor arriving on `/#simple` loaded the whole 3D scene behind the page. It now loads only when they
  leave the simple view (and then plays the normal opening).
- Touch targets: the cockpit button is 44 px tall on touch screens; the phone close button is 38 px.
- An independent read of the screenshots (Codex) listed nine defects; all nine were acted on: index order,
  entries without a picture, see-through bar, phone bar, phone index row, sliced planet in the header, lone
  fourth button on a phone, hint too far from Launch, hint over bright ground on tablets.

Not done / open:
- The Firefox fault above.
- On touch screens there is no hover, so the hints never show there. The buttons work; what the cockpit holds
  is only learned by entering it.
- Emulated phones and tablets only; no real phone, no Safari.
- Rounds 3 and 4 were committed together on 2026-11-28 and are live since then (pull request 9).
- Asked on 2026-11-27, answered but not acted on: the personal email on the site and whether to restrict
  crawlers. Findings: the address is in `data/portfolio.json`, the resume PDF and every public commit; there
  is no phone number or street address anywhere; there is no `robots.txt`, sitemap or link-preview image, and
  `/admin/` is not marked `noindex`.

## 14. Owner feedback round 4 (2026-11-28)

Asked for, in the owner's words: "dont make the simple view a pill, just text"; "Change the font for launch and
enter the cockpit to a more fitting font"; "I still think the 2d view could be better. Maybe try using codex to
generate some concept images, then decide if any of them fit then pick the best. 2d view doesnt have to mean
plain, it just has to be easy to run and accessible to recruiters for easily finding info. It can still be
interactive."

Done:
- [x] **"Simple view" is plain text:** small tracked capitals with nothing drawn round them, an underline on
  hover or focus, and padding that is only room to hit. Lower right on wide windows, upper right on
  tablet-shaped ones. On phones it moved up under the name, on the right: beside "ENTER THE COCKPIT" in the
  same capitals it read as a third menu item, and at 360 px the two touched.
- [x] **Menu font:** fourteen faces were set on the real home screen (current Manrope, Michroma, Aldrich,
  Chakra Petch, Big Shoulders Display, Syncopate, Jura, Orbitron, Saira Condensed, Krona One, Unbounded,
  Rajdhani, Electrolize, Oxanium). Chosen: **Aldrich**, capitals. It has the squared forms of the name's face
  (Michroma) but is narrower and sturdier, so "LAUNCH" can be large and still be the headline. An independent
  read (Codex, not told my preference) ranked Aldrich first, Michroma second, Electrolize third, and ruled
  out the condensed faces (poster-like), Orbitron and Oxanium (game-like) and the wide ones (they compete
  with the name). "ENTER THE COCKPIT" is 0.36 of the size of "LAUNCH", which makes the two lines the same
  width, like one sign. New dependency: `@fontsource/aldrich` (16 KB). Token: `--font-heading`.
- [x] **2D view, concepts:** Codex generated five structurally different desktop concepts and two phone
  versions (`docs/concepts/2d-view/`, with its notes): A a pinned identity rail, B a flat orbit map with
  the picked project beside it, C a grid of panels, D one line down the page with waypoints, E a table of
  projects under a shallow header. Codex would have built E. I built **B for wide windows, with E's header
  and E's rows for narrow ones**: E is the quickest to scan but is the plain page the owner said they did
  not want; B is the only concept that is the 3D site's own idea made flat, and with the facts row above it
  and every planet labelled it gives up little of E's speed. D was the page we already had with a line
  drawn down it; C gave everything the same weight; A's rail collapses to an ordinary page on a phone.
- [x] **2D view, built:**
  - Header: name, role, pitch and the resume and contact buttons beside the still of the home scene (the
    still fades in on its left and at its foot). On windows under 900 px the still is a band and the name
    stands at its foot.
  - One row of facts under it: degree and university, graduation, place, goal (from the first education
    entry, the profile's location and its first goal; each is left out if empty).
  - Projects, 1180 px and wider: a flat chart of the system (`src/ui/systemChart.ts`). It uses the 3D
    system's own layout (`layoutSystem`), turned so each planet sits where the 3D overview first shows it.
    Each planet is a button with a label (title and type); labels are placed on whichever of eight sides
    keeps them clear of the other labels, the planets, the star and the chart's edge. The picked planet is
    ringed, its lane is lit, and its project shows beside the chart, with arrows to step through. One
    project is open from the start. The chart stays in view while a long project text scrolls.
  - Projects, narrower: every project as a row (planet, title, type and year, one-line summary). A row opens
    in place and stays open, so nothing above the finger moves.
  - About and Experience share a row on wide windows; Education sits under About so the columns end near
    each other. Skills in columns, then Contact and the way back.
  - The bar stays put and lines up with the page: section links (several can be marked when sections share
    a row; the last one is marked at the end of the page), "Resume" (wide windows), "3D site".
  - Still no canvas and no looping animation: the chart is one SVG of ellipses and CSS-drawn planets; the
    only motion is a 0.3 s fade when a project is picked (off under reduced motion).

Found and fixed on the way:
- **The new font moved the menu onto the lander at 1366 px** (35 px further left, its mark across the
  hull). "LAUNCH" now grows with the window at the rate the gap beside the lander does
  (`--launch: clamp(36px, 2.6vw + 5px, 58px)`), and `tools/qa/menu.mjs` hides the menu and counts bright
  pixels under its marks and labels, so a menu standing on the lander fails.
- **A phone held sideways** (844x390): the menu's marks were drawn across the lander. This was already so
  before this round; the new check exposed it. The menu is set smaller and closer to the edge there. On
  short 16:9 windows (667x375) there is no room beside the lander at all, so the menu drops to the ground
  as it does on tablets, and "Simple view" sits lower so it is not drawn over the ringed planet.
- **Project pictures were cropped to fill their frame** (the MyKitchen wordmark read "yKitCH", the robot
  renders lost their sides). They are shown whole now.
- **List borders leaked onto the tool chips** (`.plist li` also matched the chips inside an open row); the
  same loose selector made my own test press a chip instead of the fourth project. Both use `.plist > li`.

Independent read (Codex, screenshots only, name replaced by a placeholder, Contact section left out), two
passes. First pass, seven points, all acted on: an opened row left the previous one open above it (one row
at a time now, and the pressed row is held in place while the other closes); phone bar cramped; "Simple
view" easy to miss (a little larger and brighter, thin underline, still bare text); chart type too small at
1180 px; picture ahead of the summary and links (they come first now); phone header too tall; two amber
marks at once in the menu. Second pass: "Simple view" as text 5/5, home menu 4/5, first screen 4/5, lists
4/5, chart 3/5 (its small type at 1180 px; raised to 10 px and brightened afterwards, not re-scored).

Not done / open:
- **MyKitchen's first picture is a dark wordmark** that nearly disappears on the dark page (both reviews
  said so). That is content: put a screenshot first in the studio, or tell me which picture to lead with.
- With ten synthetic projects one chart label touches a neighbouring planet; 1 to 8 and 12 are clear.
- **Simple view in Firefox was not re-run on the final code** (Firefox failed to start in the last batch).
  Run `node tools/qa/simple.mjs r4s --firefox`.
- **A swipe that starts on a link does not zoom the 3D project display** (seen at 667x375, where the two
  link buttons fill the display). Cause: `useReading.ts` ignores a press that begins on a link. Proposed
  fix, not made: in `onTouchMove`, zoom once the finger has moved up more than about 12 px, wherever it began.
- Phones and tablets are emulated; no real phone, no Safari.
- The Firefox black-screen report from round 3 is still not reproduced and not fixed.
- Nothing from rounds 3 or 4 is committed or deployed.

## 15. Owner feedback round 5 (2026-11-29)

Rounds 3 and 4 are live since 2026-11-28 (pull request 9); the last line of section 14 is out of date.

Asked for, in the owner's words: "fix the swipe fault and rerun the firefox check"; "im still getting the black
box on my other device, and it doesnt just happen on firefox, its also happening on edge and probably chrome as
well" (with a second screenshot); "when entering cockpit and the door opens, I dont want to just see a yellow
filler wall, make it a little more interesting."

Done:
- [x] **A swipe that starts on a link zooms the display.** `src/ui/useReading.ts`: a finger that moves up the
  display by more than 12 px zooms it wherever the touch began. A press on a link is still left to the link.
  `phone.mjs` at 667x375 is 61/61 (was 59/61).
- [x] **The Firefox check of the 2D view was run again: 111/111.** The first run this round was 107/111: on
  four sizes "the pressed row does not move" failed by about 50 px. The page was not at fault. Firefox's
  test driver scrolls a row to the middle of the window before it clicks, and the test measured that as the
  page moving the row; pressed through the page itself the row stays exactly where it was. The test now
  presses with the mouse at the row's own place.
- [x] **The black block.** What the new report changed: it is on the owner's other device, in Firefox, Edge
  "and probably chrome". So it follows the graphics chip or its driver, not the browser, and two rounds of
  testing Firefox were aimed at the wrong thing.
  - **Tried to make it appear here:** the home scene on every graphics back end this laptop has (Direct3D on
    the Intel chip, Vulkan on the Intel chip, Microsoft's software renderer, Google's software renderer; the
    OpenGL back end would not start for the site in a hidden window), at both reported window sizes, and
    watched for 100 s at each. No pixel was ever anything but a finite number. Not reproduced.
  - **Read the shaders for anything the GLSL standard leaves undefined.** Found in the ground material
    (`src/world/materials.ts`): screen-space derivatives taken inside `if (fade > 0.001)`. A derivative is
    undefined where the neighbouring pixel skipped the branch. Direct3D's compiler flattens such a branch, so
    every browser on this Windows laptop was fine; other back ends keep it. Along the line 30 m from the
    camera where the fine relief fades out, the bent normal can then become `normalize(0)`, which is "not a
    number", and the glow pass spreads such a pixel into a block.
  - **Forced that failure and compared it with the reports.** With the derivatives zeroed in the last band
    before the cut-off, the home screen at 1863x916 shows a black block whose top edge is on the same row as
    in both of the owner's screenshots (y = 323) and whose left edge is where the step is in the second one
    (x = 323). `tasks/captures/round5/blackbox_forced_failure.png`.
  - **Fixed:** the derivatives are taken for every pixel and the relief fades by its strength; the normal is
    only replaced by a vector that has a length. The far globe (no relief) no longer runs the step at all.
  - **Cleaned up the same class of fault elsewhere:** `pow(x, 2.0)` of a signed value in eight shader lines
    (undefined for a negative base; Direct3D happens to square it) is now `bell(x)`; the planet shader's
    view angle is clamped to 1 before `pow`; its highlight no longer normalises a vector that can be zero;
    the lift-off dust clamps its two `pow` bases.
  - **Made the frame immune:** one pixel that is not a finite number can no longer spread, whatever shader
    and chip produced it. The post-processing chain mends such a pixel from its sound neighbours
    (`MendEffect`) and the glow's first pass drops it (`keepGlowFinite`), both in `src/world/World.tsx`.
    Shown with thirty broken pixels in the middle of the view: before, a 700 by 650 px black block; after, a
    speck. `tools/qa/badpixel.mjs` keeps it that way (19/19): the pixels are really broken, the picture round
    them is unchanged, and no view has a broken pixel of its own.
  - **For the owner's device:** `/?debug=hdrscan` now shows, in the lower left corner, the graphics chip's
    name, how many scans found broken pixels and where. A screenshot of that from the other device says
    whether the scene still produces any there.
- [x] **Behind the hatch.** The flat lit panel is gone. A doorway is cut through the hull (underlayer, the
  plates that crossed it, the frame rebuilt as two jambs, a lintel and a sill) and a room is modelled behind
  it: 2.5 m deep and wider than the doorway, with an inner pressure door (round amber port with bolts, hand
  wheel, hinges, a lit sign over it, a keypad beside it), two ceiling lamps between beams, ribs and padded
  panels on the walls, lockers and a status strip on the right, two air bottles and a wall cabinet on the
  left, grab rails, pipes, a floor grating and a warning strip at the threshold. 3,300 triangles. Its light
  comes from its own lamps and is baked into one 1024 px texture (`public/textures/airlock.webp`, 87 KB);
  the room is drawn unlit and only while the door is off its seat, and the lamps come up as the door slides.
  The lander file is 494 KB (was 483 KB). `tools/blender/build_rocket.py`, `src/world/HomeSet.tsx`.

Independent read of the hatch (Codex, five frames with no page text in them): "It reads as a real space";
asked whether the owner's complaint would still apply: "No." Scores 4/5 at the standing shot, 3/5 on a phone,
4/5 on the last step. It listed defects; acted on: the helmet on a shelf read as an orange ball (a plain wall
cabinet takes its place), the lamps and the port were blown out against dark walls (stronger lamps, lighter
floor, a dimmer and smaller port with a bolted rim, gain down), the light strips at the foot of the walls
read as light leaking through gaps (removed), and one fixed grab bar stood in the path of the sliding door
and showed through it (removed; this was so before this round). Not re-scored after those changes.

Found on the way; the owner said "Add 3D fallback first":
- [x] **A browser that cannot draw the 3D scene gets the simple view, not a blank page.** Seen when the
  OpenGL back end refused to start: the page threw and nothing was drawn. Two cases are covered. No WebGL 2
  at all (an old machine, hardware acceleration off): asked once at start (`src/state/store.ts`), the scene
  is never started and nothing is logged. WebGL 2 offered but the scene fails while starting (a refused
  context, a model that does not load): a guard round the scene catches it (`SceneGuard` in `src/App.tsx`).
  In both the simple view is the whole site: the two "Back to the 3D site" buttons are not shown, Escape
  does not close it, one line at its foot says the 3D version could not start, and the address is left as
  it was (someone it is sent to may have a browser that can draw). `tools/qa/no3d.mjs` plays both visitors
  and a normal one: 36/36 in Chrome and in Firefox.

Not done / open:
- **The black block is not confirmed gone on the owner's device.** I could not make it appear on this
  laptop; the fix rests on the forced failure matching the screenshots and on the guard. The device (its
  operating system and graphics chip) is not known to me.
- The reviewer also noted things on the lander's outside that were there before and were left alone: the
  square window on the door reads as a plaque, and on a phone the landing gear is cropped at the sides.
- Phones and tablets are emulated; no real phone, no Safari.
- Committed and pushed to `claude/portfolio-rebuild` on 2026-11-29. Not merged into `main`, so not on the live site.

## 16. Owner feedback round 6 (2026-12-10)

Round 5 is live since 2026-11-29 (pull request 10); the last line of section 15 is out of date.

Asked for, in the owner's words: "the first line on the google result is just abdulrahmanbahjat.com. Let's
change that to something else. And remove engineering portfolio, maybe just keep portfolio"; "Some of the
planets look low quality from one side, then detailed from the other, fix that"; "I want the simple view too
be upgraded visually. I want it to be bold. Something like the attached image" (a concept with the name set
very large, a drawn sun, orbit lines and large project previews), "unique scroll effect at some parts, not
just up and down. Still keep it optimized for low end devices"; and content: PrayerLock is published, MyRoom's
interface has changed, plus a list of suggestions to "think of ... before applying".

Plan:
- [x] **Search result.** The page title already reads "Abdulrahman Bahjat — Portfolio"; the listing Google
  shows is the old site. Add what Google reads for the line above the address: `WebSite` structured data
  with the site's name, `og:site_name`, a canonical address.
- [x] **Planets.** Reproduce first: every planet from its lit side, its unlit side and in between, in the
  system view and the project view. Fix the cause in the shader, keep 60 frames a second.
- [x] **Content.** PrayerLock: published, with its store and site links, its own store pictures and a
  description taken from its listing. MyRoom: text from its current README (3D rooms, glass dock, reminders,
  each module as an app), new pictures captured from its own built app, counts re-measured. The
  suggestions: apply what rests on facts already on the site (order of experience, Sweet Moment's wording);
  ask the owner for what only they know (which tools they can explain in an interview, the Roblox game).
- [x] **Simple view, bold.** Design plan:
  - Palette: the site's own (space `#05060a`, ink `#ece7dc`, star amber `#f2b45a`, ember `#e2681b`).
  - Type: one new face for the very large setting, chosen on the page from eight candidates: **Saira**
    (weight 900, variable width). It is squared like the site's Aldrich and Michroma, heavy enough to be
    the picture, and its width axis lets the name stay large on a phone. Body text stays Manrope.
  - Header: the name as the largest thing on the page, fitted to its column; beside it a drawn star (a
    contour drawing that breaks into dots, made by `tools/art/hero.mjs`), thin orbit lines, a ridge, and
    the site's own astronaut seated on it (rendered once from the 3D model).
  - Projects: the flat system chart stays put on wide windows while every project scrolls past it as a
    large panel; the chart follows what is being read. Narrow windows keep rows that open in place.
  - Sections are joined by orbit arcs; headings are large; no cards, no made-up numbers.
  - Scroll effects, all tied to the scroll position (nothing loops), transform and opacity only, one
    listener, off under reduced motion: the star sinks behind the ridge; the chart's lanes turn and a hand
    points at the project being read; section words drift sideways; a marker rides each arc.
- [x] **Checks**: the whole set, Chrome and Firefox, phone sizes; an independent read of the new look.

Done (2026-12-10). Nothing here is committed or deployed.

- [x] **Search result.** `index.html` now carries `WebSite` structured data (name "Abdulrahman Bahjat"),
  `og:site_name`, `og:url` and a canonical address. The title was already "Abdulrahman Bahjat — Portfolio",
  and nothing the site ships says "Engineering Portfolio" any more. What Google shows changes when Google
  reads the page again, not on a date the site controls.
- [x] **Planets.** Photographed first, every planet from seven sides (`tasks/captures/round6/planets_before.png`
  and `planets_after.png`). Three causes, all fixed in `src/world/planetMaterial.ts` and `SystemSet.tsx`: relief
  showed only beside the terminator; the unlit side was a flat near-black with no relief and no clouds; the
  dust disc was drawn after the bodies and tinted the lower half of an unlit side up to a hard line. The home
  planet's far side, a plain black disc from out in the system, got the same fill (`materials.ts`, only in
  the system view; the surface scene is untouched).
- [x] **Content.** PrayerLock: on Google Play, with the store and site links (both open), two pictures made
  from its store graphics, text from its listing, marked featured. MyRoom: rewritten from its README at
  version 0.1.20, three pictures captured from its own built app, counts re-measured from its repository.
  Sweet Moment: what was specified and tested comes first, how it was built comes last. Experience: robotics
  above the earlier jobs.
- [x] **Simple view, bold** (`src/ui/simple/`). Built as planned, then changed after looking at it at more
  sizes and after an outside read (Codex, screenshots with the name replaced):
  - the orbit over the name is a ring round its last word, placed from the word (the first version was
    placed from the star and landed on the text at some widths);
  - the name stands on dark ground beside the star at every size. After the second outside read I measured
    the star's picture and found the last letters of the name on its light at every wide size (the check
    meant to prevent that used half the star's real width). The star's size, place and lit edge are now set
    once and the name's column ends where the light begins; the name is about 4% smaller for it (122 px at
    1920, 99 px at 1366);
  - every line under the name has its own clear ground; the star's orbits pass behind and none shows
    through (measured with the letters made see-through: 31 to 218 of 255 before, 10 to 12 after);
  - the project panel takes the larger share of the width, the chart rests about the middle of the window;
  - skills are a ruled row for each group, set large (a group of one no longer leaves a column empty); no
    line of them starts or ends on a stroke;
  - phone rows: the summary runs under the title at the text's full width; type, year and role break
    between parts, never inside one; a role line that wraps starts its second line under its first word;
  - a picture that is dark artwork on a see-through ground gets light ground (MyKitchen's wordmark was a
    black rectangle).
- [x] **Checks.** See "Owner feedback round 6" in `tasks/verification.md`.

Not applied, with the reason:
- "Trim coursework": that is advice for a one-page resume. The page has room, and the list is theirs.
- The skills list ("Web: HTML" beside React and TypeScript projects) and the Roblox game SHIELDS: not changed
  and not added. Which tools the owner can explain and debug in an interview, and the game's link, clip and
  story, are theirs to say. Asked.

Found on the way:
- MyKitchen's "Open the app" address answers with an empty page (its script is missing on that server).
  Reported to the owner; it is their other site.
- The 3D project display crops MyKitchen's wordmark and shows it dark on dark. Not changed in this round.
- From the second outside read, not acted on (taste, or the owner's call): the chart's labels are small for
  what they do (11 to 12 px; raising them means re-planning the labels' places in `systemChart.ts`); the
  technology names sit in outlined pills; the heading block is tall at 1920 px; "Details +" does not say
  what it opens.
- Three pictures nothing uses any more were removed from `public/` (`home-still.webp`, `home-still-1200.webp`,
  `myroom-study.webp`).
- Blender has moved to `C:\Program Files\Blender Foundation\Blender 5.3`.

## 17. Owner feedback round 7 (2026-12-10)

The owner looked at round 6 and sent the concept again, with a crop of the home scene's ground.

- [x] **Simple view header, closer to the concept.** The star is redrawn (`tools/art/hero.mjs`, now a raster
  drawing): larger than the header and cut by its top and right edges, deep orange, a broad bright limb on
  its lit side, long flowing lines of steady width with lighter and darker bands between them, the far side
  dissolving into half-tone dots, dust off the limb. The lines are the contours of a slope carried along by
  two swirls: a first version used a field of hills, whose contours are rings (an outside reader called it
  "a contour map or a fingerprint"); a slope's contours run on across the whole disc, as the concept's do. The astronaut
  is the site's own model, seated with its knees up and seen from behind, on a faceted rock; both are one
  render lit by a lamp where the star is (`tools/blender/render_hero_ground.py`), so the rim light, the pack's
  lamps and the lit facets agree with the drawing. The astronaut is placed from the text; the rock runs on to
  the window's edge. Pictures made once: star 246 KB at its largest (137 and 72 KB for smaller windows), rock
  and astronaut 45 KB (29 and 19 KB). The page now tells the browser how wide the star is drawn below 900 px
  (it had said 45% of the window; it is drawn at about 85%), so a phone no longer stretches the smallest file.
- [x] **The 3D star in the same look** (`src/world/StarBody.tsx`): deep orange, long flowing lines from the
  same recipe as the drawing (a slope from pole to pole, carried along by two slowly drifting swirls, so the
  lines move like ink), lighter and darker bands between them, a bright limb. The corona and bloom are as they
  were. The old cells and sunspots are gone. Far off (the system view, a phone) the lines are let go in
  families, every line, then every fourth, then every sixteenth, so each is drawn whole or not at all: the
  first version broke them into bright fragments there, which the outside reader caught.
- [x] **The 3D planets textured** (`src/world/planetMaterial.ts`, maps from `tools/art/planets.mjs`): seven
  shared grey cube maps (heights, craters, cracks, plates, cloud, gas bands), 564 KB together, fetched only
  with the 3D scene. Each planet turns the maps by its seed and colours them with its own three colours, so
  the content studio still decides the look. A planet whose maps fail to load is drawn plainly in its colours.
  The rock planet's long straight scarps were taken out again: on a ball a straight pair of lines reads as a
  seam (the outside reader's words), not as geology.
- [x] **The blocky edges on the ground.** Cause: no edge smoothing at all above a pixel ratio of 1.4 (and on
  phones). Now one smoothing pass over the finished picture at every density (`src/world/World.tsx`).
- [x] **The name on the home screen no longer rises from the foot of the window.** It fades in top-left and
  stays (`src/ui/ui.css`); `journey.mjs` checks that it does not travel.
- [x] **More scroll effects in the simple view**: the name's lines part as the header leaves; each heading's
  outline word comes in with its letters strung out and closes up, and its stroke stands up; a line with a
  small body at its end is drawn down the experience list as far as has been read; a skills row's rule draws
  in from the left as its tools come in from the right; at the foot of the page the star comes up again over
  the page's edge. Transforms and opacity only, one listener, nothing under reduced motion.
- [x] **Found while measuring:** scrolling the wide layout on a slowed processor missed every other frame
  through the projects, since round 6. Cause and fix in `tasks/lessons.md` ("a scroll number is inherited").
  A second cause, also from round 6, was found with a trace: the chart's hand changed its length as a width,
  so the page was laid out on most frames through the projects. It is a scale now ("a size that is animated
  is laid out on every frame"). `tools/qa/scrollcost.mjs` fails if an effect lays the page out again.
- [x] **Checks**: see `tasks/verification.md`, round 7.

An outside read of the final pictures (a fresh reader given only the pictures and asked for faults) said of
the header: "clearly better than the previous attempt, but still visibly short of the concept". What it
named and what was done:
- star's lines read as a contour map: redrawn (above). Star in the system view broken into fragments:
  fixed (above). A straight double groove on the rock planet: removed (above).
- still true, not changed (the owner saw the pictures on 2026-12-10 and answered "Good as is" when asked
  whether to rework the astronaut and the ground): the astronaut is the site's own blocky model and sits leaning back with its legs
  out, where the concept's figure is drawn realistically and sits hunched over its knees; the ground is a
  faceted rock, where the concept has a grainy ridge across the whole width; the star's far side ends in a
  regular grid of dots, where the concept's stipple is irregular; the bar at the top cuts the star's top.
- still true, not changed, and older than this round: at one device pixel per CSS pixel, thin bright things in
  the 3D home scene (the lander's panel seams, both antennas, the lit rims of rocks) sparkle or break into
  dashes. Edge smoothing cannot mend what is thinner than a pixel; it needs thicker geometry at a distance
  or a material that widens its highlight. Not started.

Still costing something: with the effects on, a frame of scrolling takes about 1 to 1.5 ms more of the
browser's main thread on the development laptop (0.9 to 2.4 over a dozen runs), nearly all of it styles. On a
processor slowed six times that showed as about 20 slow frames in 665 against about 12 without the effects.

Not done, for the owner to decide:
- The star's picture is 246 KB at its largest size (the old line drawing was 168 KB). An AVIF copy would be
  smaller; not added, to keep one format.
- All seven planet maps are fetched whichever planet types the content uses, and the scene does not wait for
  them: on a slow connection the planets are plain for a moment, then gain their surfaces.
- Still open from round 6: the questions on the skills list and on SHIELDS.

## 18. Owner feedback round 8 (2026-12-10 and 11)

The owner sent the concept again ("analyze every part of the image, especially the header area. Try to
replicate it. What you made is not enough.") and asked for scrolling that is itself changed, not effects that
happen while a page scrolls: like a camera on rails, or a part that scrolls sideways, "something to do with
orbits or a flight", in 2D. This withdraws the "Good as is" of round 7 on the astronaut and the ground. The
work stopped once on 2026-12-10 when the owner's usage limit ran out, and was finished on 2026-12-11 when they
said "Finish round 8".

Done (in the working tree only: nothing of rounds 6, 7 or 8 is committed):

- [x] **The concept measured first.** Star: centre (1398, 495), radius 440 in the 1672 px picture, so its whole
  top limb is under the bar and its middle is at the ridge's foot; arcs at 1.27 and 1.46 radii; a small body
  1.16 radii out to the upper left; astronaut's middle 47.8% across; header about 55% of the window. The
  header's geometry is written from these (`src/ui/simple/mast.css`).
- [x] **Art.** The astronaut is a new smooth soft-suit figure, hunched over its knees, seen from behind, on a
  ridge that tapers to the left and rises to dark mountains in front of the star
  (`tools/blender/render_hero_ground.py`, finished in `tools/art/hero.mjs`). The star is redrawn: three
  swirls, 260 contour levels in bundles with dotted lines between, a warm limb towards the upper left, a
  half-tone glow, a whole limb all round (the torn lower-left edge of round 7 is gone), its face brightened to
  the concept's measured tone. Both were first made by background workers given the concept and the anchor
  points; I checked each result on the page and reworked the finishing after the outside read (below).
- [x] **Header to the concept, part by part.** Bar: mark, divider, links, resume as a quiet link, one "3D site"
  pill; clear over the drawing at the top, solid once scrolled (solid from the start under 900 px). Name in
  Poppins bold, in a warm cream, the last word 1.42 times the first with one orbit drawn across it to a small
  body. Role and every other small label in the text face, spaced out (the wide display face is kept for
  section headings). Two slanted buttons. Under the header a ruled strip with "Portfolio" and the coordinates
  (new content field `profile.coordinates`, in the studio's Profile section; left empty, it is left out). The
  row of facts moved to the top of About. Email and profile links left the header (they are in Contact).
- [x] **Selected Work to the concept.** Heading in wide capitals with a rule (all sections alike; the outline
  word behind headings is gone). Chart flatter, thin whole lanes, the picked lane and planet ringed in amber,
  its label boxed, labels joined to their planets by a short line; a divider; the panel: counter, title, type
  and year, summary, links with amber rules, picture, tools.
- [x] **Orbit scroll (projects, 1280 x 620 and up).** `ProjectsOrbit` in `src/ui/simple/Work.tsx`,
  `turningSystem` in `src/ui/systemChart.ts`. The block holds still under its heading while the page scrolls
  78% of a window for each project; the scroll is the system's clock. Each lane's speed is chosen so that no
  two planets cover each other at any rest. Each project's planet comes round to rest up and to the right of
  the star, as the concept has it; between two projects the planets run. One panel is up at any moment, the
  nearest project's. A planet, the arrows, or the Tab key go to a project.
- [x] **Flight-path scroll (experience, same windows).** `src/ui/simple/Flight.tsx`. The scene holds still and
  a pixel of scroll flies the craft a pixel along the path; whole behind, dashed ahead; each job a station
  with its card above the path and its year, outlined, under it; the last job is held a third of a leg; what
  leaves the scene thins out at the window's edges.
- [x] **Rails.** `useScrollFx.ts` gained `addRail`: a scene's reads and writes run inside the one frame the
  page already has. Under reduced motion no rail runs and neither scene is built.
- [x] **Fallbacks.** 1180 to 1279 px wide, a short window, or reduced motion: the chart at rest beside
  scrolling panels, and the ruled experience list. Narrower: projects as rows. Phones get no held scene.
- [x] **Labels planned from what the page draws.** See the lesson. A chart under 640 px names its planets
  without the second line. On such a chart one planet goes unnamed, until it is pointed at, at three of the
  seven rests; from 660 px every planet is named at every rest. Choosing the lanes' speeds takes 3 to 17 ms
  on this laptop (120 ms in the first version, which planned every label for every candidate speed).
- [x] **Found by the phone suite and fixed.** The strip ran past the right edge on phones 390 px wide and
  under (a line that never wraps, set wide): under 480 px it is set closer and its end rule is left out. At
  320 px the longest section heading was 7 px wider than its column: its smallest size now follows the window.
- [x] **After the outside read (2026-12-11).** A fresh reader, given only the pictures and the concept, said
  the header's layout was close and the artwork was the gap. Every claim was checked on an enlarged crop or
  by measurement before anything was changed. Changed:
  - ground: lit only where it faces the star, the light broken up, so most of the ridge is near black with
    orange on its crests (it read as sand); the near-white patch under the astronaut's knee is gone and the
    suit is warmer; the star's lit limb is warmer (213,151,60 against the concept's 214,143,48 in the same
    patch)
  - the accent in the simple view is the concept's fuller amber (`#f7a934`), the name a warm cream
  - the mark larger, the role lighter, the button and bar type a little larger; 16 px less air under the
    name and the chart close under its heading, so the chart and the picked planet are in the first screen
    at 1366 x 768
  - the picked planet rests up and to the right (it rested down and to the right, its label under the fold)
  - a project is up wherever the scroll stops (half-way between two, both panels had been at nothing)
  - the page's stars no longer stand in a lattice; no point hangs at the end of a line of type and year; a
    label's lines are set towards its planet and the picked label stands clear of its ring; the body riding
    a section's arc stays inside the window; on a phone the two header buttons are one width; a small body
    stands close in to the star, as in the concept
  - not changed, by design: the bar's rule runs to the window's edge; one project picture is letterboxed
    (cropping it would cut its words); the scenes have air round them at 1920 x 1080
- [x] **Checks**: `simple.mjs` rewritten where the page changed (nine sizes; 380 checks, 249 before). Results
  in `tasks/verification.md`.
- [x] Guide (`CLAUDE.md` section 6 and the star paragraph), README, lessons, verification.
- [x] **The astronaut and the ridge as drawings (2026-12-11, after the owner's "Yes, generate one").** Asked
  whether an image tool should draw the two in the concept's style, the owner agreed. Two runs of Codex
  (`gpt-6.2-sol`, its built-in image tool), given only text-free crops of the concept, my own pictures and a
  brief with no name in it:
  - run 1: three astronauts and two ridges. An astronaut was kept (`tools/art/drawn/astronaut.png`, cut out).
    Its ridges followed my render's outline, because that is what I had given the tool.
  - an outside reader then named the ridge's outline as the largest remaining difference: the concept's
    climbs to its highest point at the right edge. Measured, and so it does.
  - run 2: two ridges drawn to a black-on-white guide of the concept's skyline, with the tail and the level
    seat the header is built for. Both followed it within two pixels; one was kept (`drawn/ridge.png`).
  `tools/art/hero.mjs` now lays the two together in the frame the header is measured from (`drawnGround`),
  so no number in `mast.css` moved: the astronaut in the old one's box, its tones set to the concept's by
  how the tones are spread over each figure (the suit's brown was right already; more of the figure is kept
  dark and the light turns from amber to cream; the pack's lamps as drawn, with a little glow round them), a
  soft shadow where it sits, the rock made solid under its skyline, its lit faces thinned to their crests in
  grain, the crests themselves lightened, and the light left broad on some planes of the rock (the concept's
  rock is 70 to 80% black, with a bright line on its crests and broad grainy planes between; the drawing lit
  whole faces evenly). The outcrop beside the boots, which the drawing brought to a point because my guide
  did, was given the concept's flat shoulder. Without the two files the script still finishes the render as
  before.
  - my first retoning went by the average colour of hand-picked bands and left the astronaut dull and
    olive; the second outside reader caught it. Matching the spread of tones instead fixed it in one step.
  - three outside reads in all (after the first fit, after the retoning, after the tones were matched). Each
    found no fault in how the art sits on the page; what they named was acted on where a measurement of the
    concept agreed.
  - the dark behind the ridge's foot (`.mast__foot`) was lowered: sized for the render, it dimmed the star in
    a soft strip above the drawn ridge. The star now meets the rock at a hard edge, as in the concept.
  - found on the way: sharp hands a blurred one-channel picture back in three channels. The shadow and a
    mask were read from the wrong place; the same call had been in the render's finishing since round 7.
- [x] **A softer-shaded astronaut (2026-12-11, after the owner's "Yes, one more").** Told that the drawn
  astronaut was still flatter and harder-edged than the concept's, and asked whether one more should be
  drawn, the owner agreed. One more run of Codex's image tool (the third of the day: three astronauts, ten
  pictures in all), given an enlarged text-free crop of the concept's astronaut, a crop of the page's own
  astronaut marked "the pose is right, the rendering must change", and a brief with no name in it.
  - why the first was flat: my first brief described the concept's style once, from its rock and star
    (inked, flat-shaded, hard-edged), and asked for the figure in it. The concept paints its figure in soft
    gradations. The new brief describes the figure's own rendering.
  - the first of the three was kept (`tools/art/drawn/astronaut.png`): the closest in the helmet's size,
    the pack and the pose, at the page's size and enlarged. The drawing it replaced is kept beside it
    (`drawn/first/astronaut.png`) in case the owner prefers it; its tone table was `[0,0,0.7] [0.16,0.125,0.75]
    [0.24,0.19,0.88] [0.5,0.32,0.78] [0.66,0.8,0.42] [0.8,0.95,0.36] [1,1,0.36]`, its lamps at 0.1 to 0.24
    across and 0.47 to 0.63 down, with a glow added round them (blur 5, strength 1.3).
  - tones set by measurement where both pictures are figure and nothing else (four patches: pack, helmet, arm
    and back, legs). The box used before holds the concept's haze, which reads as dark figure; going by it I
    nearly darkened the lights by a third. The new drawing carries its lamps' glow, so the script adds none.
  - an outside reader, shown the concept, the first drawing and the new one without being told which was
    which: the new one is closer (softly shaded, light where the concept has it). It named the suit as a
    little dark and brown and the rock under the figure as paler than the concept's warm brown. Measured: the
    suit was within 0.01 to 0.02 of the concept's tones up to nine tenths and 0.07 low at the top; the rock's
    lit colour was 6 to 9 levels short of red on average over four places. Both set (`SUIT_TONES`,
    `RIDGE_LIT`). A second read, again blind between the two tonings, chose the new one for suit and rock:
    "not darker, not lower in contrast, slightly browner in the midtones", no defect, "close".
  - `hero.mjs` takes `--drawn <dir>`, so a drawing can be tried without replacing the kept one.

Not done, and why:

- The astronaut and the ridge are generated drawings, close to the concept's but not copies of them. Both
  readers of the last state named the same thing first: the concept has a warm haze in the sky between the
  astronaut and the star, and the page is black there (it would be a change to the star's picture, which the
  owner was not asked about). After that: the concept's rock is mostly shadow with a few lit facets where
  the page's is more broadly lit (under the figure 57% black against 68%); the concept's figure leans back
  a little more and is about 8% wider; its pale hairlines on the helmet and pack are crisper and its lamps a
  paler yellow (seen only enlarged); the rock thins out about 25 px above the strip's rule where the
  concept's runs down to it (kept: the picture must end without an edge). Right of the boots the star's dots
  end on the level top of the rock's dark seat (seen only enlarged). The owner has not seen any of it yet.
- The header is about 30 px taller than the concept at the concept's size: the owner's pitch runs two lines
  where the concept's runs one, and their role is longer. Their words were not changed.
- The flight shows the jobs in the content's order, so its years do not run in sequence (2024, 2023, 2025,
  2022, 2022 to 2023). The order is the owner's, set in the studio; it was not changed.
- The 3D star was not redrawn to the new picture's denser recipe. The two are the same kind of star; the
  picture is finer. Porting it means the far form, the frame rate and both browsers checked again.
- Phones and windows under 1280 px get the plain page. A held scene on a phone would have to be tried on a
  real one (address bars that change the window's height, touch momentum), and none was available.
- The bar keeps "Skills" and the resume link, which the concept's bar does not have.
- The changes made after the first outside read (2026-12-11, before the drawings) were looked at by me only.
  The drawings were read five times by an outside reader: three times with the first astronaut, twice with
  the softer one (the last read is of the state now on the page).

## 19. Owner feedback round 9 (2026-12-11)

The owner, on the state of round 8 in the working tree: "im not satisfied with the look of the sun in 3d. The
pattern is off, also it should move around slowly. I dont want my name to move to as you scroll. You reorder
the flight order for me. For screens below 1280 x 620: Also the projects need better icons in 2d. Also it
feels awkward opening them. Also there should be a resume preview. Also the resume file name should be titled
appropriately starting with my last name."

How each is read (to be said in the report, not asked):

1. **Name.** The name's lines parting sideways as the header scrolls away is what "move" means: the name
   scrolls off with the page like any text and does nothing of its own.
2. **Flight order.** The owner hands the order over. Newest first, as on their resume: one order for the
   flight, the ruled list, the cockpit and the print resume. A change to the content only.
3. **Resume file name.** `Bahjat_Abdulrahman_Resume.pdf`. The old address stops working once this is live.
4. **Resume preview.** The resume can be read on the site before it is downloaded: a picture of its page,
   made by a tool from the PDF, with the download beside it. In the 2D view and in the cockpit's Resume tab.
5. **Smaller windows, icons.** The flat planets are the projects' icons. They are drawn from the same
   material as the 3D planets, so a project has one planet in both views.
6. **Smaller windows, opening.** A row always says what the project is and where to see it; opening one moves
   nothing else and closes nothing else; nothing is opened twice (no "Details" inside an open row).
7. **3D star.** The pattern is brought to the concept's and the 2D picture's: bundles of fine lines with open
   runs between, marbled tones, instead of evenly spaced contours. It flows and turns slowly enough to be
   calm and fast enough to be seen.

Plan:

- [x] Name still on scroll (`mast.css`, `Hero.tsx`); the checks and the docs that describe the effect.
- [x] Experience newest first (`public/data/portfolio.json`).
- [x] Resume renamed; every reference; the studio's hint.
- [x] Resume preview: tool, picture, a guard against a stale picture, the 2D view, the cockpit.
- [x] Planet pictures for the 2D view: tool, pictures, `Planet.tsx`, a planet without a picture stays flat.
- [x] Project rows in narrower windows: what a closed row shows, how one opens and closes.
- [x] 3D star: pattern, motion, the far form, frame rate, both browsers.
- [x] Every suite in both browsers, build, captures read by me and by an outside reader; notes.

### What was done

1. **Name.** The sideways parting of the name's lines is gone (`mast.css`, `Hero.tsx`). `simple.mjs` now checks
   that the name's lines do not move sideways as the header scrolls away.
2. **Flight order.** `experience` in `public/data/portfolio.json` is newest first: the cardboard chair (2025),
   Sweet Moment (2024), the VEX team (2023), Launch Trampoline Park (2022 to 2023), Pepco (2022). The flight, the
   ruled list and the cockpit all read that one order. To fly forward in time instead, reverse the list in the
   studio: nothing else changes.
3. **Resume file.** `public/resume/Bahjat_Abdulrahman_Resume.pdf` (was `Abdulrahman-Bahjat-Resume.pdf`). The
   content, the studio's hint and the README name the new file. Anyone holding the old direct address gets a
   404 once this is live.
4. **Resume preview.** `tools/art/resume.mjs` draws each page of the PDF as a picture (1700 px wide, lossless
   WebP, 190 KB for the one page) and writes a note with the PDF's fingerprint; `npm run build` runs it first,
   so the picture can never be an older resume than the PDF. A link to the resume (the header's button, the
   bar's link, the cockpit's Resume tab, now "View the PDF") opens `src/ui/ResumePreview.tsx`: the page on dark
   ground, *Download PDF* and *Close* above it. `Esc`, *Close* or a click beside the page puts it away and
   leaves the view under it as it was. Without the pictures a link downloads the PDF as before. New
   development dependency: `pdfjs-dist` (used by the tool only, not shipped).
5. **Planet pictures.** `tools/art/planeticons.mjs` opens a small page on the dev server that draws each
   project's planet with the 3D scene's own material and tone curve, and writes one sheet
   (`public/media/site/planets.webp`, seven planets, 76 KB) and a list of whose look is in which cell
   (`src/ui/simple/planetPictures.json`). `Planet.tsx` lays the picture over the flat drawing in every form of
   the projects (the turning chart, the chart at rest, the rows); the ring and the moons are still drawn round
   it. A planet whose type, seed or colours have changed since the sheet was drawn has no cell and stays flat
   in its colours until the tool is run again.
6. **Project rows.** `ProjectsList` in `Work.tsx`: every row shows its planet (larger: 46 px, 40 on the
   narrowest phones), title, type, summary and its links, closed. A row opens on its picture, tools and whole
   story in one piece (no "Details" inside it), closes no other row, and so moves nothing above it; all rows
   start closed. *Close* at an open row's foot puts it away and brings its head back under the bar. Between
   760 and 1180 px an open row has the picture beside the text.
7. **3D star.** `StarBody.tsx` is the drawing's recipe as a shader: three swirls carry the surface along the
   contours of a stream function (`starFlow` in `starNoise.ts` now holds that function, its slope and one
   smooth field), the lines come in bundles with open runs, the open levels are dotted, each line has its own
   weight and sits a little off its even place, the body is burnt orange with a deeper far side, and the limb
   towards the upper left of the screen is a crescent of light. It moves: the star turns once in six and a
   half minutes and each swirl drifts its own way, 3 to 5 px a second from the surface. Far off the finer
   swirls are eased out and the bundles widen with the line families. A click beside the resume's page in the
   cockpit no longer counts as a click beside the display (`useReading.ts`), found while reading.

### Not done, or short of the concept

- **The star is "close", not "right".** Three outside reads (pictures only), one after each of three
  versions. Each said the newer was clearly nearer the concept and each ended "close". The last, of the final
  shader but one: the owner's complaint "largely" no longer applies; lines too uniform, dots too even, lit
  edge a pale wash with hatch marks. The final version answers those three (uneven lines, dots thinning in
  clouds, a crescent the lines brighten into) and was read by me only. What a shader cannot do that the
  drawing does: lines that split and merge, and stipple that is a tone rather than dots on lines.
- **The star's light follows the screen.** The lit limb is towards the upper left of the window wherever the
  camera is, as in the drawing. Turning the system does not move it.
- **Phones draw the far form of the star from the surface** (every fourth line, heavier), because the disc is
  under 200 px across there.
- **The planet sheet is made by hand** (`node tools/art/planeticons.mjs`, dev server running), not by the
  build: it needs a browser with a graphics chip. A planet edited in the studio is flat in the 2D view until
  it is run.
- **The cockpit's Resume tab and the PDF are still two things.** The tab's text is the content's; the preview
  shows the PDF. Nothing checks that they say the same.
- **Not asked, so not changed:** the order of the projects, the flight's direction of travel.

## 20. Owner feedback round 10 (2026-12-11)

The owner, with round 9 live: "I still want some tweaks on the star's pattern. I dont necessarily want it to
rotate, plus I dont like the dots on there either. Do you see how in the original concept image it looks
layered, I want it like that". Shown a first layered version, their whole answer was "More star tweaks".

### How I read it

- **No turning.** The star stops turning. It still moves (round 9's "it should move around slowly"): the
  swirls that fold the lines drift, so the lines flow.
- **No dots.** The dotted lines in the open ground go. Nothing dotted replaces them: a row of short dashes
  reads as dots too, so the lower lines are hidden wherever they would be cut that short.
- **Layered.** In the concept that is flat steps of orange bounded by bundles of lines, with lines passing
  under lines. Not relief: the first version shaded each band like a raised edge, came out pale, and was not
  what they meant.
- **"More star tweaks"** with no detail: not there yet, keep going against the concept. Asked at the end
  what in particular is off.
- **The 2D star was not asked about** and is unchanged: its drawing still has dotted lines and is not
  layered this way. Asked whether to redraw it.

### What was built (`src/world/StarBody.tsx` only)

1. **A star that does not turn.** The turning is gone; each swirl drifts its own way. The wide swirl carries
   the surface in two short steps, not one long one, so the lines stay long curves and do not fold into
   sawteeth.
2. **Layers.** Every bundle of lines is the edge of a sheet. The open ground from one bundle to the next is
   that sheet's face, flat in its own shade (`layer()` gives the band, the place across the gap, the shade and
   the gap's width); the shade steps across the bundle between two sheets. A second sheet of lines from
   another field lies underneath: about half its bundles, clear in open ground wide enough to show a stretch
   of line, barely seen under an upper bundle, and only on a near star.
3. **Tones from the concept, measured** (`tools/qa/tones.mjs`, new). The ground went from luminance 141 in
   the first version to 80 (concept 81); its darkest tenth 69 (60); its brightest tenth 151 (151); the lines
   are gold, about twice the ground.
4. **A lit limb the lines run into.** Yellow heat reaching well into the disc from the upper left, white only
   at the rim, tapering round the limb.
5. **The near view is the near view.** With 132 lines the star seen from the surface sat inside the switch to
   the far layout: about half its fine lines were let go and the tones were laid out for the next family of
   bundles, not the ones on screen. Now 66 lines, with every second and every eighth as the far families (the
   same lines the far views drew before), and `reach` calibrated against the measured spacing. From the
   surface every fine line is drawn and every step of tone sits at a bundle.
6. **A measure from the camera.** How much of the star a pixel covers comes from the camera (`uPixel`), not
   from neighbouring pixels, so no tone shows the texture's texels or the ball's facets.

### Not done, or short of the concept

- **"Close", nine times.** Nine outside reads (pictures only) over the round. Every one ranked the newest
  version nearest the concept, the last four with the final structure, and every one ended "close", never
  "right". What the last read still names: fewer and wider-spaced lines than the concept, bundles that
  seldom cross, a lit edge that is a soft yellow and not a crisp white crescent, a clean ground where the
  concept's is mottled. A shader's lines do not split, taper or cross as a hand's do.
- **Grain on the lit edge.** The scene's film grain shows on the brightest part of the star as a fine
  speckle. It is the whole scene's grain (the sky's glow has it too), was there before, and was not changed.
  Named to the owner because they dislike dots.
- **A phone's system view shows the star plain**, an orange ball with its glow: it is about 90 px across
  there, too small for lines. The same in every version this round; not compared with the live site.
- **The far view's lines are heavy** ("a maze" to two readers). Unchanged in kind from the live site.
- **Not committed, not shipped.** Working tree only, awaiting the owner's word.


## 21. Owner feedback round 10, their second answer (2026-12-12)

The owner's words on the second layered star: "Its still a little off, its much better than before, but I do
think the layer could look a little better and the lines could be denser. Also, it looks way off once I
launch in the planetary 3d view."

Readings (mine): from the surface they want more lines and plainer layers; and the star in the system view
does not look like the star seen from the surface, and should.

### What was wrong in the system view

It was drawn by a rule of its own, and judged by itself. Other bundles than the near view's (the layout
twice as wide), every second line at full ink and lifted (lines about 1% of the disc wide, where the near
star's are 0.13%), no steps of tone, a flat bright ground (median luminance 124 where the near star shrunk
to that size is about 100), and on a phone no pattern at all. The picture that showed it: the near star
resized to the far star's size, laid beside the far star.

### Done

1. **One star at every distance.** The bundles and the sheets are the same in every view. Where a bundle's
   lines would touch, every second one is let go, then every second of those, then the bundle keeps its
   middle line: by the slope at the pixel, so nothing switches across the whole star. A bundle too small to
   show its lines is a ribbon of their light (`ribbon`), and the lines left are drawn finer and fainter on
   it. The veil that lit the whole far disc is gone. The pattern holds on a smaller star (`held`), so a
   phone's system view has it.
2. **Denser from the surface.** 88 lines (66); bundles a half to two thirds full (a third to a half);
   graded dim lines in the open ground; slimmer strokes; one line in five of a bundle a hairline; on a dense
   screen a line is 0.8 of a point, not a whole one.
3. **Plainer layers.** Four flat shades, a hard step at the bundle's last line (1.6 px at most). A soft
   shadow past each edge was tried and taken out: a
   reader called it relief, which is what the notes already said layers are not. The sheet underneath shows
   more of its bundles and runs at a slant to the upper lines (30 degrees, was 44), so it reads as more
   lines and less as a mesh.
4. **Tones re-measured.** With more lines the middle of the star had risen to luminance 97; the ground and
   the gold were deepened a tenth. Now darkest tenth 66, median 84, brightest tenth 146, top hundredth 190
   (concept, same box: 65, 83, 126, 174).

5. **A last pass, after the third read.** The shades were brought nearer one another (the darkest sheet
   was 0.73 of the ground and is 0.82, the lightest 1.43 and is 1.36), the glow round a line and the mottle
   of the ground were turned down, so a sheet's face is flatter. Far off, the open ground has a little of
   the lines' light too and is no longer drawn deeper, and the ribbons are a third fainter: the bundles
   stood as yellow stripes on bare brown ground. The sheet underneath is shown only where the open ground is
   24 px wide or more (was 13): through a narrow gap its lines were short tufts. A sheet's last line is
   never one of the hairlines, so the step of tone always has a line on it.

Lines crossed on a diameter, counted over most of the visible disc at two moments: 17 and 21 before, 21 and
26 now (the tool counts 16 on the concept: it misses hairlines; two readers put the new star at 75 to 80% of
the concept's density and the one before at 40 to 50%).

Dark ground in the middle of the disc (share under luminance 75), the near picture shrunk to the far star's
size against the far star (`darkshare.mjs` in the scratch folder): near 21 to 23%; far, wheeled in, 36%
before the last pass and 13% after; far, as the view opens, 15% and 2% (the glow lies over more of a small
star). The spread from the darkest tenth to the brightest, wheeled in: near 1.97, far 2.38 before and 1.87
after.

### Outside reads

Four, pictures only.

- The first two, of the versions before three tweaks. Near view: 5/10 before, 7/10 now, both times;
  layering 3 or 4 before, 6 or 7 now. System view, "the same star, seen from far": 4 and 3.5 before, 7 and
  7.5 now. Both would show the new one over the old one. The second asked for a lighter darkest sheet,
  softer stripes far off and calmer crossings of the sheet underneath; all three were done after it.
- The third, of that version: near 5 before and 7 now, layering 3 and 6, system view 4 and 6; "lines could
  be denser is answered"; "show it to the client: yes". Still off to it: dark brown on 35 to 40% of the far
  disc against 15 to 20% near (measured after: 36% against 21%), the far bundles as wide yellow stripes,
  short tufts where the sheet underneath shows, and relief in the darkest sheets. The last pass (5) is the
  answer to these.
- The fourth, on a cheaper model, blind between the version before the last pass and the one after: far
  off it chose the one after ("more like the shrunk reference": less dark brown, lighter stripes); near, "no
  real difference", the tufts fainter in the one after, the darker bands of the one before leaning a little
  towards the concept's darker ground. Far off it still finds the lines fewer and heavier than the near
  star shrunk, and a few dark pockets lost.

### Not done, or short of the concept

- **Lines are still thicker and more even than the concept's hairlines.** A pixel is the floor on an
  ordinary screen.
- **The lit limb is unchanged**: a soft, grainy yellow, not a crisp white crescent. Both readers name it.
  Not asked for; left.
- **Closed ovals.** Where the folds close a loop the lines make rings ("bullseyes", "a thumbprint"), near
  and far. They come from the swirls that make the flow; left.
- **The far star's lines are fewer and heavier than the near star's shrunk** (fourth reader). A bundle
  too small for its lines is a ribbon; that is what is left of them.
- **Tufts.** Where the sheet underneath shows through a gap its lines are short. Rarer and fainter now, not
  gone (two in the part of the star the readers were shown enlarged).
- **The 2D drawing is unchanged** (dotted, and not layered this way). The question to the owner is open.
- **Frame rate.** Not slower than the live star, measured turn about in the same minutes (home 55.7 and
  56.1 frames a second against the live star's 53.8 and 54.6; system and cockpit alike). The day's absolute
  numbers are not to be trusted: in the morning 60 a second with the home view's render size at 75 to 90%
  for every version, the live one too; later the timing tool ran at 56 a second in every view, for every
  version. Why the laptop was slower than the day before was not traced.
- **Not committed, not shipped.** Working tree only, awaiting the owner's word.

## 22. Owner feedback round 10, their third answer (2026-12-12)

The owner's words on the third layered star, with a crop of the concept's star and a picture of lit rods
between panes of glass: "look at the original. Try to match the pattern better. Also, do you see how the top
looks as if its on a clear layer. Kind of unrelated, but the same idea im going for is how in minecraft you
can layer glass and put end rods in between for a layered void look. I dont want it exactly like that, but
the idea. You are already pretty close".

Readings (mine): the lines should fold more like the concept's (tight S-bends, tongues that double back
round dark islands, no long straight stripes); and "layered" is depth seen through, the bright lines as if
on a clear pane with dimmer things deeper under it, not the flat stepped sheets of the version they were
looking at. No dots, and not the glass picture itself. "Pretty close": refine, do not start over.

### Done (`src/world/StarBody.tsx`, `src/world/starNoise.ts`)

1. **Layers as depth.** The four stepped shades are gone. Three sheets of lines at three depths: the gold
   bundles on top, and two more sheets 0.08 and 0.17 of the radius down, each with fewer bundles, finer,
   softer, dimmer and more orange than the one above. The lower lines run on under the upper ones. A lower
   sheet is found along the line of sight as glass would bend it, so it slides under the upper lines when
   the view turns (only the system view turns, and there it is a few pixels over a long drag), and each
   sheet's fine folds drift a little differently, so the sheets creep against one another in time.
2. **The ground is the dark underneath.** Deepest in the middle of wide open ground (30% under the ground's
   tone), lit under an upper bundle, faintly under a lower one. Wide is measured against the star, not the
   screen, so the far star has the near star's dark islands.
3. **The concept's folds.** A wide swirl and a finer one, both stronger than before. Where the
   flow carries each point is followed once when the texture is made (`carried`, six midpoint steps) and
   kept in the texture's two spare channels: taken in a step or two in the shader, folds this strong creased
   the lines into stairs. The three planes are blended by gentler weights, and the hills on the slope are
   read with the wide swirl (both had put stairs and ruffles back).
4. **94 lines** (88), and the dim lines in open ground a little stronger.
5. **The far star.** The finer folds are eased out by how many pixels the star's radius covers (at the
   middle of the disc: gone at 134, whole at 250), so the system view has the wide folds, drawn clean. A lower sheet's bundle too small for
   its lines is its one middle line, so the far star keeps its lower sheets.
6. **Slower drift**, to keep the pace of the lines where it was with stronger folds.

Lookups of the flow texture a pixel: 9 (12). The texture's one-off cost: under a tenth of a second.

### Measured, on the final version

- Near, against the concept (the middle of the disc): darkest tenth 64, median 83, brightest tenth 143, top
  hundredth 188. Concept: 65, 83, 126, 174. The version before: 66, 83, 144, 190.
- Lines crossed on a diameter, at two moments: 23 and 21 (the version before: 21 and 26; the tool counts
  16 on the concept, it misses hairlines).
- Thinning of the fine lines has begun on 34% of the star seen from the surface, and every second line is
  half gone on 23%.
- Depth: drawn once with both depths at nothing, the picture differs by 3.0 to 5.1 of 255 on average in
  every ring of the disc, along the lower lines. The lower sheets are placed by the view.
- Dark ground (share under luminance 75), the near picture shrunk to the far star's size against the far
  star: near 24 to 28%; far, wheeled in, 15 and 19% (12 and 16% before wide was measured against the star);
  far, as the view opens, 6%. Darkest tenth to brightest, wheeled in: near 1.97 and 2.02, far 1.96 and
  2.01. What is left between them is the glow, which lies over more of a small star.
- Motion: 1.30 to 1.34 of 255 a frame at home, 0.30 to 0.32 in the system view (before: 1.5 and 0.3).
- Frame rate, turn about with the live star: 60 a second in every view; the home view's render size at 85%
  (live: 80%), every other view at full size on the second pass. The first pass of the session read lower
  in two views (render size 90%, a project view at 56 a second); the second did not. Measured on the
  version before the last tune, which changed constants only.

### Outside read

One, blind, on a cheaper model, pictures only: the version before (stepped sheets) and this one before its
last tune, unlabelled. Pattern: this one nearer the concept ("fold back on themselves, bundle and thin out,
leave dark open pockets"; the other "long, parallel, combed"). Layers: this one "somewhat" ("fainter, dimmer
orange lines under the bright ones"), the other "barely to somewhat... layered paper, not layered glass".
Far: both the same object as near; the other "more like a map with contour bands". It would show this one.
It asked for a deeper ground between the bundles and lower lines clearly dimmer and sparser, and called the
lower lines scribbly in one place. The last tune did those three (open ground 22% to 30% deeper, less glow
under lower bundles, a fifth and two fifths of the lower bundles left out, the deepest sheet's hills calmed)
and brought the darkest tenth and the median onto the concept's. That tune has not been read from outside.

### Not done, or short of the concept

- **The concept's folds are smaller and tighter** (wriggly loops, hairpins, islands ringed by lines). Ours
  are two or three big swirls with tongues; the dark ground is mostly channels between bundles.
- **Brighter in its upper half than the concept** (brightest tenth 143 against 126): more lines, as asked.
- **Layering reads "somewhat"**, by the one reader, before the last tune. Whether it is the owner's "clear
  layer" is theirs to say.
- **The far star's dark share is under the near star's** (15 to 19% against 28%, wheeled in).
- **On a dense screen, wheeled right in and turned**, the star is at a size where the finer folds are four
  fifths on, and some bends are angular. Looked at, left.
- **The lit limb is unchanged** (soft, grainy), and closed ovals are still there where a fold closes a loop.
- **The 2D drawing is unchanged** (dotted, and not layered this way).
- **Not committed, not shipped.** Working tree only, awaiting the owner's word.

### Found on the way

`tasks/todo.md` (this file) was 41 MB: an earlier patch had put one paragraph before every character. All
of it was recovered, checked against the committed file, and the paragraph put where it was meant to go
(the frame-rate note at the end of section 21). Lesson "A patch with nothing to look for".

## 23. Owner feedback round 10, their fourth answer (2026-12-12)

The owner's words on the fourth star (bundles of gold lines with two dimmer sheets of lines under them),
with a small crop of it where a dim line passes under bright ones: "I dont want the lines to overlap. Also
do you see how its almost like stripes that wrap around, I dont like that. It should almost look like
topography. Then when launched into the planetary view it can be be less detailed."

Readings (mine): no line may cross or run under another, so depth cannot come from a second pattern of
lines under the first; bundles that run on round the ball are the stripes; the pattern is to be a contour
map, rings one inside the next; the star in the system view may be plainer than the one seen from the
surface.

### Done (`src/world/StarBody.tsx`; `src/world/starNoise.ts` as it was)

1. **Topography.** The star's lines are the contours of one land of hills and hollows (2.8 hills to the
   radius, on wide rises and basins), 36 contours to a unit of height. Contours of one field cannot meet:
   no line crosses or runs under another anywhere. They close in rings. The field was a slope from pole to
   pole before, whose every contour ran round the whole ball.
2. **Layers in the one pattern.** The two lower sheets of lines are gone. The contours are drawn as if on
   three panes: every fourth one (the index line of a map) is gold, heavy and sharp, on the top pane; the
   one halfway between two of those is a hot orange, on a pane under it; the two left are dim and out of
   focus, on the deepest. Dimmer lines lie between the bright ones everywhere. The ground goes down into
   the dark in the hollows (62% of its tone) and is lightest under the high ground (130%), with no step;
   the lines dim with it, and each gold line lights the ground a little way to either side.
   (Tried first: panes by height, gold on the high ground and dim in the low. The outside reader called it
   flat, a gradient. See "Outside read".)
3. **Swirls kept, gentler** (the wide one at 0.8 of its carry, the finer one at 0.6): the rings are drawn
   out and folded, not round, and they flow as the swirls drift and the land creeps.
4. **The far star is drawn with less.** Contours are let go by the star's size on the screen, sooner than
   they would touch (as if they ran three and a half times as close): the deepest pane's first, then the
   middle one's, then every second index line. A line is whole or not there, and the far star is the top
   pane's gold lines, a dozen or so, drawn nearly as bold as on the near star. The last of them stay until
   they would touch, so the smallest star still has a few. Thinning by the slope at the pixel alone had
   broken the far star's lines into dashes.
5. **Flat tops.** A contour fades where the land is flat for the star's size (sooner on a far star), so a
   ring is born and ends faint, not as a dot.
6. **The band across the far star** (`src/world/SystemSet.tsx`): see "Found on the way".

Lookups of the flow texture a pixel: 9, as before. The line of sight bent into the ball, the lower sheets
and the bundles are gone from the shader, which is 18,642 bytes and 320 lines, from 26,122 and 431.

### Measured

All on the final file (`r13/StarBody_t10.tsx` in the scratch folder is the copy; the tree's file was compared
with it after the run).

- Tones, the box in the middle of the near star (darkest tenth / middle / brightest tenth / brightest
  hundredth): concept 65 / 83 / 126 / 174, the fourth version 64 / 83 / 143 / 188, now 57 / 82 / 146 / 184.
  The upper-left box, in the light: 91 / 159 / 203 / 229.
- Movement over 8 s at 10 frames a second, mean change a frame of 255: surface 1.08 to 1.11 (the fourth
  version 1.30 to 1.34), system view 0.29 to 0.31 (0.31 to 0.32). Calmer on the surface, the same far off.
- Console: no error in any capture (surface at two times, system view at four zooms, turned in four steps,
  turned on a dense screen with a 2304x1296 buffer, the nine views, phone surface and system view with a
  624x1350 buffer, dense desktop, launch at 4.2, 4.8 and 5.5 s).
- Frame rate on mains with the pane parked, two passes: 60 a second in all six views on the second, every
  buffer whole (1920x1080); the first pass 59.8 to 60 with the surface's buffer at 1344x756 (a first pass
  reads low, as noted before).
- `tools/qa/badpixel.mjs` 19 of 19. `tools/qa/firefox.mjs`: four views ready, no errors.
  `tools/qa/journey.mjs` 39 of 39 on a laptop, on a phone and in Firefox. `tools/qa/secrets.mjs` 22 of 22.
  `npm run build` built. `npx tsc --noEmit` 0.
- The dust band: the blue channel down a column of the far star jumped from 7 to 22 at the plane before,
  and is level after.

### Outside read

Two reads by an outside reader shown pictures only (the concept, the owner's crop, the fourth version and
the new ones).

1. Of the first topographic star (panes by height): no crossings found; "mostly" no stripes; "fairly
   convincing" as topography; but the depth "mostly flat... a single layer of contours with a brightness
   gradient, not glass panes", no index lines, and the smallest far star broken and dim. The panes were
   interleaved after it (item 2), the far star's guards reworked.
2. Of the interleaved star: no crossings in the near picture or its detail; stripes "mostly gone", with
   six to eight contours running side by side in the lower left called "a mild stripe"; as topography "the
   strongest"; on depth, ahead of the fourth version and of the height panes, and "if lines may not
   overlap... the only version with any depth", though in the whole near picture the panes flatten
   together. It would show this one. Least well answered: "less detailed" in the system view ("barely"
   simpler, the smallest crops dim with stray dashes). After it the far star was made sparser and its lines
   bolder (item 4); that last change has not been read again. It also asked for darker hollows: not done,
   the middle box's darkest tenth is already under the concept's (57 against 65).

### Not done, or short of the concept

- A deep ring on a flat hilltop fades in part, which leaves a faint short dash inside one hollow of the
  near star, and two rings end in a short stub. The reader saw them in the enlarged detail. Not fixed.
- The lit limb is grainy, as before.
- The brightest tenth of the middle box is 146 against the concept's 126: more gold line than the concept.
- The panes are drawn, not moved: nothing slides under anything when the view turns (the fourth version's
  lower sheets did).
- The 2D drawing of the star (`tools/art/hero.mjs`) is unchanged: flowing bundles with dotted lines. The
  two views no longer share a pattern. Not asked for.
- Not looked at on a real phone or a second machine. Nothing is committed.

### Found on the way

A faint lighter band lay across the lower third of the star in the system view, up to a hard edge. It is
the dust in the orbital plane: an additive plane that bodies are meant to cover, drawn after the star (its
render order was -3, the star's -5), so the part of the plane in front of the star's lower half was added
over it. It was there in the version before and is on the live site, hidden by the busier lines. The disc
is now drawn before the star (-6). Found by amplifying the blue channel alone. Lesson "The dust in the
orbital plane tinted the star's lower third".

## 24. Portfolio audit (2026-12-12)

- [x] Review the local build on desktop and emulated phones, from the opening through a project, the cockpit and Simple view.
- [x] Check the copy, project evidence, navigation and accessibility, then verify the build and available checks.
- [x] Rank improvements for a first-time visitor. Keep this review advisory and leave the site unchanged.

The local build and schema check passed (seven projects). There is no lint script. Compared the public home
and Simple view to the local version. Visited all seven project links. MyKitchen opened blank with a 404
for its entry script. The same address appears in the PDF. The other six destinations rendered.

The review recommends fixing that link, bringing VEX and the folding chair forward for engineering roles,
showing the menu hints on touchscreens and deferring the 3D downloads in Simple view. The visual audit
includes temporary browser comparisons for the home menu, project order, VEX preview and 320 px navigation.
No changes to the app or deployment. The recommendations remain open.


## 25. Acting on the audit; a subtler star; then a plain far star, the layers back and a smooth launch (2026-12-12)

Owner, first: "the lines are a bit too noticeable, maybe make them more subtle", and act on the audit of §24,
except bringing VEX forward: "I want my focus to remain on software". They gave the working MyKitchen address.
Owner, after seeing it: "make the sun plain when in planetary view. The sun is missing the layered look.
Smoothen out the launch animation. Then commit, push, and release everything".

Audit, done:
- [x] MyKitchen's link opens the app at its working address. Project order left as it was (software first).
- [x] Touchscreens show both menu hints, with room made for them; the shade behind the menu spans the window.
- [x] The simple view loads none of the 3D scene: the scene is its own download (`World` is lazy; libraries
      only it uses are packed with it). `tools/qa/simpleload.mjs` fails if the plain page fetches any of it.
- [x] The corner link says what it is, *One-page portfolio*, and stands under the loading bar too
      (`tools/qa/loading.mjs`).
- [x] Project display: the picture is shown whole; dark artwork on a see-through ground gets a light ground;
      the probe's screen is unlit, so the ground under the text is dark from every side (one project's was
      160 of 255 on a phone); the status line no longer has words showing through it; on touch it says
      *Tap to read*.
- [x] Simple view's bar: all five section links whole from 320 px; a section link moves the keyboard to its
      section. System labels and cockpit tabs follow the keyboard rule (`tools/qa/keyboard.mjs`).
- [x] A link to the site previews the simple view's header (`share.jpg`); the AstroPortfolio project's two
      pictures are retaken from the site (`tools/art/sitepictures.mjs`).
- [ ] Not done, by the owner's word: VEX and the chair are not brought forward.
- [ ] Not done, needs the owner: the PDF resume still prints MyKitchen's old address (no source for it in the
      repository); MyKitchen has no product screenshots (the app needs an account and its own recipes).

Star:
- [x] Lines turned down to the concept's tones (thinner, less glow). The owner then missed the layers.
- [x] Layers back without turning the lines up again: the three panes are told apart by focus as well as
      brightness. The top pane's lines stay thin and crisp; the deeper a line, the wider, softer and dimmer.
- [x] System view: the star is plain. Lines and the ground's light and dark fade out with `fx.system` and come
      back on the way home.

Launch:
- [x] Measured first (`tools/qa/launch-trace.mjs`): 14 abrupt changes of speed. The view whipped round at
      2,300 degrees a second where the camera's climb met its pull-out, the lens snapped in and out, and the
      lander stalled twice where one climb handed over to the next.
- [x] Rebuilt as one move on one clock: the lander's path and speed, the camera's path, where it looks and
      its lens are each a function of the time since lift-off. Same length (6.85 s), same start and end.
- [x] The secret launch uses the same move; its first second no longer has two things moving the camera.
- [x] The engine spark and its trail fade in and out instead of appearing and vanishing.

Release: asked for by the owner in the same message (commit, push, merge to `main`). What was checked before it is in
`tasks/verification.md`.

## 26. The star again: more layered and more subtle (2026-12-17)

Owner, on the star released on 2026-12-12: "no, its not layered enough, nor subtle enough".
Both at once, so not a turn of one knob: the three stars so far were bold (lines "too noticeable"), subtle
(layers "missing") and the live one (neither enough).

- [x] Measured the concept's star and the three stars so far, and looked at what each pane does.
- [x] Four panes instead of three: every eighth contour gold, thin and sharp; one orange line halfway; two
      dimmer; every other contour dim and soft. Fewer bright lines is where the quiet comes from.
- [x] Each pane drawn as a sheet of its own, deepest first (`laid`), so a deep line can be wide and soft
      without being cut off by the lines beside it.
- [x] A glow under all the panes that does not follow the land and drifts its own way (`glowUnder`); deep
      lines are lit by it. The ground no longer goes dark with the land's height; only the deepest hollows do.
- [x] Contours gathered into bundles round each gold line, with open ground between (`GATHER`, `BUNDLE`), as
      in the concept and in the earlier star the owner called "pretty close". Still contours of one land:
      rings, no crossing, no stripe round the ball.
- [x] Tried and dropped on the way: deep lines almost too faint to see (read as flat), strong dark patches
      (read as stains), bundles at two depths (read as ribbons), seven-line ribbons (read as wood grain).
- [x] Six blind reads by readers who saw only unlabelled pictures; the last two, with the bundles, put the
      new star first for layers and for quiet. Numbers in `tasks/verification.md`.
- [x] Every check run on the final tree; the star is still plain in the system view and thins out cleanly
      during the launch.
- [x] `CLAUDE.md` brought in step. Pictures for the owner in `tasks/captures/round13`.
- [ ] Not judged by the owner yet. Nothing committed: no commit, push or release was asked for.
- [ ] Open, from the last reader: at the page's size the deepest lines are faint, so part of the layering
      only shows enlarged or on a dense screen. `star_directions.jpg` shows a fuller version (C) beside it.

## 27. The star: lines as undertones, movement like plasma (2026-12-18)

Owner, on the star of section 26: "the layering is good, but make them still more subtle and less visible.
They should be almost like undertones (thats not the right word to describe it). Plus the movement should
feel like plasma. Kind of like that of lava lamps or plasma tubes or plasma globes. But obviously still
being slow".

Lines:
- [x] Every pane's line is now the ground under it made a step lighter, laid on thinly, instead of a gold
      or orange of its own. The top pane's lines are thinner as well.
- [x] Found where the layering starts to go. Scaled down together, the lines read as an undertone and the
      layering fell from 8 to 4 or 5 in two reads. The strength chosen is the faintest at which readers
      still told a crisp kind of line from a soft kind.
- [x] The hollows of the land no longer go visibly dark: with faint lines that read as shading.
- [x] Tried and dropped: soft deep lines stronger than the top ones (ribbing).

Movement:
- [x] The land is two lands laid together, one rising and one sinking, so rings are born, join and part
      where they stand. The glow under the lines moves the same way in its own time, in larger, softer
      patches. The swirls drift less and carry the land a little further and less far in turn.
- [x] Still slow: a patch of glow takes about 45 seconds to move its own width.
- [x] Two clips for the owner (real time, and four times as fast) in `tasks/captures/round14`.

- [x] `CLAUDE.md` brought in step. Checks and reads in `tasks/verification.md`.
- [ ] Not judged by the owner yet. Nothing committed: no commit, push or release was asked for. The star of
      section 26 was never committed either: the working tree holds both rounds.
- [ ] Open: the owner may want the lines fainter still, at the cost of the layering (picture A in
      `star_directions.jpg`), and only they can say whether the movement feels like plasma.

### 27a. The owner's choice of strength (2026-12-18)

Shown A (fainter), B (the star as built above) and C (stronger) with the readers' scores, the owner answered
"Fainter, like A".

- [x] The four calls of `laid` now lay the lines on at 0.3, 0.35, 0.29 and 0.2 (top pane to deepest; they
      were 0.43, 0.5, 0.41, 0.29). The steps of tone, the widths and the motion are as in B.
- [x] The capture of the shader measures as the picture they chose (median / 90th / 99th 69 / 91 / 131,
      local contrast 4.4).
- [x] The star's checks run again on it; results in `tasks/verification.md`.
- [x] `CLAUDE.md` now says the faintness is the owner's choice and is not to be traded back for layers.
- [ ] Not committed: no commit, push or release was asked for.
- [x] The owner on the movement, asked "Does the star's movement feel like plasma to you?" (2026-12-18):
      "Yes, it's right". So this star is judged: lines at A by their choice, movement approved.

## 28. A little texture on the star in the system view, then release (2026-12-18)

Owner, having approved the near star's lines and movement: "now the star when launched feels a bit plain,
just a little bit of texture, then commit, merge, and release".

- [x] Tried on the far star at its real sizes (radius 46, 62 and 122 px at 1672 by 941): the glow's soft
      patches, a finer grain, the land's height as tone (marbling), marbling with the swirls' own pattern.
      Patches and grain did not show at that size. Marbling did.
- [x] Chosen: marbling at 0.2 (`MARBLE` in `src/world/StarBody.tsx`), from 0.12, 0.15, 0.2, 0.25 and 0.3.
      The ground follows the land the near star's lines trace, so the two views are one star, and it moves
      the same slow way. No lines, no step of tone. The near star is unchanged (the term is zero there).
- [x] `CLAUDE.md` brought in step. Checks in `tasks/verification.md`.
- [x] Shown the released texture and asked whether it was the right amount, the owner answered "A bit
      more": `MARBLE` is now 0.3. Asked whether to release it, they answered "Release it": it goes out in the
      commit that carries this line.
- [x] The owner asked for commit, merge and release with this change (the texture at 0.2): it goes out with the two star rounds
      before it (sections 26 and 27), which were never committed. The pull request that carries this commit
      records the result.

## Content hardening and two resumes (2026-12-21)

- [x] Owner's answers applied to `public/data/portfolio.json`: SHIELDS (Roblox, 5,500+ visits, tutorial for retention),
      AutoEnroller, Sentinel Trader (paper trading, stated as not profitable), Adhan Clock software upgrade, corrected
      chair facts (3 people comfortably, gave way at 4, ~6 teams, fastest fold), VEX from scrap parts and never competed,
      Pepco shadowing, Launch duties, Sweet Moment as freelance (no mention of family, owner's wish), skills framed as "via AI agents", bilingual.
- [x] Kept off on purpose: one private hardware idea (see memory), 99 (not published), Virtual Presence Engine, GPA,
      PrayerLock stats.
- [x] Two resumes built as ResumeForge profiles (`docs/resume/resumeforge-*.json`, importable as backups), scored with
      its analyzer (85/100 each, was not scored before) and printed by its own template: software is the site's PDF,
      mechanical is `docs/resume/Bahjat_Abdulrahman_Resume_Mechanical.pdf`.
- [ ] Open with the owner: phone number on the resume; Aseel Hackathon details (date, what was built); SHIELDS
      pictures (Roblox thumbnail); whether SHIELDS was built with AI agents; open-sourcing MyRoom.

## Round 3 (2026-12-22): the 2D star and the launch's end
- [x] Lander turns off the line to the star after 1200 units and fades as the system view comes in (launch-trace passes: normal, --alt, phone)
- [x] The simple view's star is now a picture of the 3D star (`tools/art/herostar.mjs`); the old drawing is kept behind `hero.mjs --only sun`
- [x] Site pictures refreshed; simpleload, scrollcost and journey pass
- [x] Project chart: with ten planets on eight lanes, neighbours overlapped at some rests and two labels went missing. Planets are now drawn smaller when lanes are crowded, the lane speeds are searched more widely (inner lanes still faster), and the last project is held 24 px past the end of its track. qa/simple passes 448/448
