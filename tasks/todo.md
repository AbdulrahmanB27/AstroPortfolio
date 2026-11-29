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
