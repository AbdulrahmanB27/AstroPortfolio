# Abdulrahman Bahjat — Space Portfolio

An interactive portfolio presented as a small star system. Visitors meet the engineer on a rocky home
planet, read his background on the rocket's mission computer, launch, and explore one planet per project.

**Meet the engineer → Prepare for the mission → Launch → Explore the work.**

Fully static: no backend, no database, no CDN at runtime. Built with Vite, React, TypeScript,
three.js / React Three Fiber, GSAP and Zustand. Every model is authored by script in Blender.

## Run it

```bash
npm install
npm run dev          # http://localhost:5180  (studio at /admin/)
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/ locally
```

## Deploy to GitHub Pages

The build uses relative URLs (`base: './'`), so the same `dist/` works at `https://<user>.github.io/`
and at `https://<user>.github.io/<repo>/` with no configuration and no rewrites.

- **Recommended:** push the repository to GitHub, then *Settings → Pages → Source: GitHub Actions*.
  `.github/workflows/pages.yml` checks, builds and opens the site on every pull request and every push to
  `main` (types, lint, unit tests, content, then the built site in Chrome), and publishes `dist/` from `main` only.
- **Manual:** run `npm run build` and publish the contents of `dist/` to the Pages branch.

`/admin` is a real folder with its own `index.html`, so `…/admin` opens directly on Pages.
Unknown paths get `404.html`, which links back to the portfolio.

## Edit the content (no code)

All content lives in one file: [`public/data/portfolio.json`](public/data/portfolio.json).

1. Open `/admin/` on the deployed site (or locally). It loads the **currently deployed** JSON automatically.
2. Edit profile, education, experience, skills, resume, contact, projects, planet looks and visual settings.
   Edits autosave as a **local draft in your browser** and never touch the deployed site. A draft is removed once
   the deployed file matches it. If the file has changed since the draft was started, the studio says so and asks
   whether to keep the draft or load the published version.
   *Preview draft in the site* opens the site with your draft applied.
3. Fix anything the validation panel flags, then **Export portfolio.json**.
4. Replace `public/data/portfolio.json` in the repository with the exported file, commit and push.
   GitHub Pages rebuilds; nothing else needs to change. A new project entry becomes a new planet.

The studio is public and has no sign-in. It cannot change the live site; it only produces a file.

**Resume PDF:** put the file in `public/resume/`, named last name first (`Bahjat_Abdulrahman_Resume.pdf`), and
set *Resume → PDF path* to `resume/Bahjat_Abdulrahman_Resume.pdf`. A link to the resume opens the PDF's pages
on the site, with the download above them. The pages are pictures made from the PDF by
`node tools/art/resume.mjs`, which the build runs first: replace the PDF and the preview follows. Without the
pictures a link to the resume downloads the PDF. `npm run resume` prints the PDF from its private sources
(`tasks/resume/`, not in this repository) and remakes the pictures; without the sources it leaves the PDF alone. Until a PDF is set, the Resume screen offers
*Print / save as PDF*, generated from the same data.

**Project images:** put them in `public/media/` and reference them as `media/<file>`.
`node tools/qa/snap-site.mjs <url> public/media/<name>.webp` captures a real screenshot of a live site.

Schema, defaults and validation: [`src/content/schema.ts`](src/content/schema.ts) (shared by site and studio).

## How to experience it

- **First minute:** the name, the role and the goal are there from the first paint. A short approach to the
  home planet plays, and the menu of two places, the larger one first, comes up while it does. Choosing one
  hurries the approach to its end; so does a press on the sky or a key (`Esc`, Space, Enter).
- **Launch:** the projects. Drag to turn the system, wheel or pinch to zoom, pick a planet or its
  label (phones also get a project index). A survey probe brings up the project display, and *Next: …* in
  its foot flies straight to the next project. `Esc`, the back arrow or a click on empty space steps back.
- **Enter the cockpit:** walk up to the lander, the hatch opens, the mission computer wakes with About,
  Skills, Resume and Contact. *Exit cockpit* or `Esc` returns to the surface.
- **Addresses:** every place can be linked to and survives a reload: `#projects`, `#projects/<id>`, `#about`,
  `#skills`, `#resume`, `#contact` and `#simple`; the bare address is the home planet. The browser's Back
  does what `Esc` does, also in the middle of a flight, and puts away the resume's pages or an enlarged picture.
- **Simple view** (the small text in the corner, *One-page portfolio*, also offered while the scene
  loads): the whole portfolio on one page with no 3D, drawn bold
  after the owner's concept. The header is about half the window: the name, its last word largest with an
  orbit drawn across it, beside a drawing of the star rising behind a ridge where the astronaut sits; the
  projects begin in the first screen. On a wide window (1280 px by 620 px and up) the scroll carries the
  reader: through the projects it turns a flat chart of the star system, and each project's planet comes
  round to be read while the scene holds still; through experience it flies a small craft sideways along a
  flight path from job to job. On other wide windows the chart stays in view at rest while the projects
  scroll past; on a narrower one the projects are rows, each with its planet, what it is and its links (a
  row opens in place on its picture, tools and story, and closes no other), and experience is a list. A
  project's planet is a picture of its 3D planet. A link to the resume shows the PDF's pages first.
  Nothing loops, and under reduced motion nothing moves and the page is the plain one. It has its own
  address (`/#simple`), so it can be linked to directly, and a visitor who arrives there does not load the
  3D scene until they leave it. `Esc`, the *3D site* pill or the
  browser's Back closes it. A browser that cannot draw the 3D scene gets this page as the whole site.
- **Reading a display:** from a distance a display is a preview. The first scroll (or a tap or click on it)
  only zooms in; after that the page scrolls. `Esc`, scrolling up at the top (pulling down, on a phone) or a
  click outside pulls back.
- **Back to the surface:** pick the home planet (or the star) in the system view.

### Hidden extras (not linked from the UI)

| Trigger | What happens |
|---|---|
| `Alt`- or `Shift`-click **Launch** | Alternate launch: the astronaut is tied to a landing leg |
| `↑ ↑ ↓ ↓ ← →` in the system view | Flight mode: hold the mouse / touch or use WASD, `Shift` boosts (and leaves a trail), `Esc` leaves. The star, planets, moons and the station are solid |
| Fly far beyond the outer orbit | A station appears; reaching it unlocks a second ship |
| `Shift` + `G` | Schematic radial grid on / off (default is set in the studio) |
| Type `admin` | Opens the content studio |
| Look up-right of the star from the surface | A faint "A B" constellation |

## Project layout

```
index.html, admin/index.html     two static entry points
public/data/portfolio.json       the content (the only file you edit to change the site)
public/models, textures, draco   Blender-built GLBs (Draco), baked cockpit light maps, local decoder
src/content/                     schema, validation, loader
tools/page/                      writes the first screen, the plain words without JavaScript, JSON-LD and the
                                 preload list into index.html (a Vite plugin), and early.js, which runs first
src/state/                       store, director (every transition), keyboard shortcuts
src/world/                       scene sets, shots (authored cameras), shaders
src/ui/                          DOM: menu, mission computer, project display, labels
src/ui/simple/                   the simple view: header, projects (turning chart), flight path, sections, scroll engine
src/ui/systemChart.ts            the star system drawn flat: places, the turning system, label planning
src/admin/                       content studio
tools/blender/                   one build script per asset (headless Blender 5.x)
tools/assets/                    compression of public/models: Draco, less what the site never reads (slim.mjs)
tools/art/hero.mjs               the simple view's drawn star, and the ridge and astronaut laid together
tools/art/drawn/                 the two drawings it lays together: the ridge, and the astronaut cut out
tools/art/planets.mjs            the planets' surface maps: seven grey cube maps, made once
tools/art/resume.mjs             the resume's pages as pictures, made from the PDF (run by the build)
tools/art/resumepdf.mjs          the resume PDFs, printed from their private sources (npm run resume);
                                 resumepage.mjs and resumepage.css are the page it prints
tools/art/sitepictures.mjs       pictures of the site taken from the site: the link preview, the AstroPortfolio project's two
tools/art/planeticons.mjs        the projects' planets as pictures for the simple view, drawn by the 3D
                                 scene's own material (planeticons.html is the page it opens)
tools/qa/                        screenshot harness and automated tests
tests/                           unit tests, and the smoke test of the built site
```

### Rebuilding 3D assets

```bash
blender -b --factory-startup -P tools/blender/build_rocket.py      # also bakes the airlock's light (textures/airlock.webp)
blender -b --factory-startup -P tools/blender/build_astronaut.py
blender -b --factory-startup -P tools/blender/build_terrain.py
blender -b --factory-startup -P tools/blender/build_cockpit.py -- --res 4096 --spp 96 --gpu   # bakes lighting
blender -b --factory-startup -P tools/blender/build_probe.py
blender -b --factory-startup -P tools/blender/build_secrets.py
npm run assets:compress            # only what a build script has just written; -- --again encodes every model anew
```

After a cockpit bake, regenerate the phone-size light maps (2048²) from the 4096² ones.
The cockpit's display housing is exported as its own node (`Monitor`) so the site can narrow it on phones.

## Tests and QA

```bash
npm run check          # what every pull request must pass: the next four
npm run typecheck
npm run lint           # ESLint, with rules that find faults and none about style
npm test               # unit tests: schema, chart labels, orbits, the lander's path, cameras, the content file
npm run qa:schema      # validates public/data/portfolio.json against the schema
npm run smoke          # after a build: opens it in Chrome without a GPU (name, projects, resume, studio, no errors)
npm run qa:capture     # locked screenshots at 1920x1080, 1366x768, 390x844 -> tasks/captures/
npm run qa:journey     # full click-through with real input (add -- --size phone | --reduced)
npm run qa:secrets     # hidden features work and stay out of the normal flow
npm run qa:admin       # studio round trip on a production build served like GitHub Pages
npm run qa:perf        # frame-rate measurement (run on mains power, with nothing else using the GPU)
npm run qa:reading     # zoom ("reading") behaviour of the in-world displays (add -- --size phone | --firefox)
npm run qa:phone       # every state on a phone with real touch input (add -- --size 360x640 | 844x390 ...)
npm run qa:menu        # the home menu at nine window shapes: sizes, hints on hover, nothing moves, clear of the lander (add -- m1 --firefox, --size 667x375)
npm run qa:simple      # the simple view at nine sizes: the header against the concept's rules, the turning system and the flight path, chart or list, scroll effects, reduced motion, no canvas, no looping animation
npm run qa:native -- n1 --firefox   # a visible window at the screen's own pixel density (the others run at 1x)
npm run qa:firefox     # stills and console errors from the installed Firefox
npm run qa:pace -- "view=home" launch     # frame pacing and shader links through one transition (--firefox)
npm run qa:badpixel    # a broken pixel cannot spread into a black block; no view has one of its own
npm run qa:no3d        # a browser without WebGL, or one that refuses the scene, gets the simple view (add -- n1 --firefox)
node tools/qa/return-trace.mjs ret --az 150 --el -16 --zoom 0.5 --real   # camera path of the return home
node tools/qa/strip.mjs strips "view=orbit" returnHome --scrub --drag 880,-160   # exact frames of a transition
node tools/qa/frametrace.mjs "view=home"    # per-second frame pacing and canvas size for one view
node tools/qa/shader-links.mjs [--desktop]  # which shaders link slowly on a first visit, and when
node tools/qa/panels.mjs [idFilter]         # every project display: content reachable from the top, images load
node tools/qa/still.mjs "view=home&bare=1&t=6" tasks/captures/home-still.webp       # one view as a still picture
node tools/qa/scrollcost.mjs [--slow 6]     # the simple view's scroll effects: fails if one lays the page out; prints their cost (--cost-only)
node tools/qa/planets.mjs <dir> [--firefox]  # every planet type close up, and the overview (--no-maps, --lazy)
node tools/qa/planets.mjs --clear phone     # nothing stands before any project, at six orbit times (tablet, desktop; --o 0,60,180 for a part)
node tools/art/planets.mjs                  # redraw the planets' surface maps (public/media/planets/)
node tools/art/planeticons.mjs              # redraw the simple view's planet pictures (dev server running);
                                            # run it after a planet's type, seed or colours change
node tools/art/resume.mjs                   # the resume's pages as pictures (the build runs this first)
node tools/art/sitepictures.mjs             # retake the link preview and the AstroPortfolio project's two
                                            # pictures from the site itself (dev server running; --out <dir> to look first)
node tools/qa/simpleload.mjs                # the built simple view fetches nothing of the 3D scene (run after a build)
node tools/qa/keyboard.mjs                  # Tab only reaches what can be seen; the keyboard goes from place to place with the visitor (--firefox; walk, places, steps, sections for a part)
node tools/qa/back.mjs                      # addresses, Back and Forward: every path, in mid flight, fast, reloaded (--firefox; name parts to run a few)
node tools/qa/pinch.mjs                     # touch: a pinch never turns the system, a finger left behind never swings it (behind, other: in two parts)
node tools/qa/loading.mjs                   # the loading screen offers the one-page portfolio, and it works
node tools/qa/displays.mjs --size 390x844  # both displays at one size: whole summaries, status line, next project, text size and contrast
node tools/qa/crossing-trace.mjs            # every move from one project to the next, a frame at a time (--size, --times, --strip out.png)
node tools/qa/opening.mjs [part]            # how a build opens, cold: times, requests, the name, a press at the first
                                            # moment, late parts, stalled, late and missing files (after npm run build:qa;
                                            # --net 3000,100 for a slow line, --size 390x844)
node tools/qa/launch-trace.mjs              # the launch a frame at a time: fails if a speed changes abruptly (--alt, --size 390x844, --table)
node tools/art/hero.mjs                     # redraw the simple view's star, and lay the drawn ridge and
                                            # astronaut (tools/art/drawn/) together; --only sun or ground;
                                            # --drawn <dir> and --out <dir> try other drawings without replacing any
```

The dev server must be running for capture / journey / secrets / perf / panels. `qa:admin` builds its own copy.

Read-only test states (no privileges, they only pick a scene): `?view=home`, `?view=cockpit&tab=resume`,
`?view=orbit`, `?view=project&project=<id>`, `?view=intro&t=3`, `?view=launch&t=2.5`; `&o=180` says where the
planets stand on their orbits. Only in dev and `VITE_QA=1` builds: views of the hidden features, and `&n=12` to
stress the system with synthetic projects.

Render switches for tracking down a display fault. On the deployed site: `?debug=hdrscan` counts pixels that are
not a finite number and shows the count, their place and the graphics chip's name in the lower left corner (also
in `window.__hdrscan`), `?debug=title` puts the render size in the window title, and `?dpr=2` treats the screen as
high-density. A visitor who sees a black block can open `/?debug=hdrscan` and send a screenshot. Only in dev and
`VITE_QA=1` builds: `nofx` draws without post-processing, `msaa0` without MSAA, `pcf` with the other shadow type,
`badpx` puts a few broken pixels in the middle of the view, `shaders` has three.js check every shader for errors
(always on in dev). Several can be combined: `?debug=title,msaa0`.

