# `CLAUDE.md`

```markdown
# Abdulrahman Bahjat Portfolio — AI Agent Development Guide

This project is an **interactive space-themed engineering portfolio** built as a static web application.

The portfolio presents projects as **planets orbiting a star**, where:

- **Star** = Abdulrahman Bahjat (personal core)
- **Planets** = projects
- **Orbit system** = navigation structure

Visitors begin on a **small rocky planet near the star**, then launch into space and explore the solar system.

The experience is designed to feel like **navigating a calm engineering navigation system**, not a video game.

This repository is optimized for **AI-assisted development**, and agents are expected to follow the guidelines below.

---

# Core App Goals

The portfolio should feel:

- cinematic but minimal
- interactive but intuitive
- technically elegant
- performant and lightweight

Avoid:

- cluttered UI
- excessive animation
- game-like mechanics
- complex state systems

Prefer **simple architecture with clear responsibilities.**

---

# Architecture Overview

The site starts on the home planet. Two places are reached from there, plus a plain view of the same content:

### 1. Home Planet Scene
User begins on a **small rocky planet orbiting close to a star**.

Visible elements:
- astronaut on the surface
- spacecraft nearby
- large star dominating the sky
- faint orbit lines and distant planets

A short approach to the planet plays first. The menu comes up while it still plays, as soon as the view is calm enough to read over, and a choice made then brings the approach to its end quickly, along its own path, before it is carried out (`land` in `src/state/director.ts`). There is no Skip button for the approach: a press on the sky, `Esc`, Space or Enter hurries it the same way.

The name, with the role and the goal under it, stands top-left from the first paint and stays there; it never moves, fades or changes face. It is on the page before any script runs: `tools/page/` writes it into `index.html` from `public/data/portfolio.json`, in dev and at build, together with the same content in plain words for a visitor without JavaScript, the JSON-LD, and the list of files the home view needs.

The loading screen waits only for what the home view shows: the sky, the star, the ground, the astronaut, the lander. The planets, the cockpit and the probe load behind it (`src/world/Stages.tsx`, `parts.ts`), a few milliseconds of work to a frame, so the approach does not stutter. A move that leads to a part which is not ready waits at a place that suits it (the lander on its pad with its engine idling, the visitor before the shut door) and never shows a part half there. If nothing arrives for 20 seconds, or a file cannot be had, the one-page view opens by itself and one line says why, with the way back. If the page's own files are gone, as after a release, the page reloads once; if its script or its content never comes, the same plain words that a visitor without JavaScript gets are shown. Firefox builds shaders with the page standing still, so there they are built one at a time and never in the middle of a move. All of this is checked by `tools/qa/opening.mjs`; run it on a build after any change to what loads when.

The star is one star in both views, after the owner's concept: a burnt orange ball, lit from the upper left, covered in fine gold lines. The simple view shows it as a still picture of the 3D star itself, drawn by the scene's own materials, bloom and tone curve (`tools/art/herostar.mjs`, by the owner's word: the earlier ink drawing of bright crossing lines and dots was turned down); run it again after any change to the star. The 3D scene draws it as a shader (`src/world/StarBody.tsx`, fed by two small textures from `src/world/starNoise.ts`), and there, by the owner's word, it reads as topography and has no dots. Its lines are the contours of one land of hills and hollows: they close in rings, one inside the next, and no line ever crosses or runs under another. (Lines on sheets at several depths were tried and turned down as lines that overlap; bundles that run on round the whole ball were turned down as stripes.) It is layered, and layered means depth seen through, in the owner's words like lit rods between panes of clear glass: there are four panes. Every eighth contour is on the top pane, thin and sharp; the contour halfway between two of those is on a pane under it; the two halfway between those on a third; and every other contour, out of focus, on the deepest. The lines are undertones, by the owner's word: a line is the ground it crosses made a step lighter and laid on thinly, never a colour of its own, so it is as faint on the dark side of the ball as on the light. The top pane's step is the largest and each pane down a smaller one (the numbers are the four calls of `laid`). So dimmer lines lie between the lighter ones everywhere, and still none crosses another. The panes are told apart by focus as much as by brightness: the deeper a line lies, the wider and softer it is drawn, while the top pane's stay thin and crisp. Each pane is drawn as a sheet of its own, the deepest first (`laid`), so a soft line's light may spread under a sharper line but never as far as the next line of its own pane. The contours run in bundles, as the concept's do: the land is terraced, so most of the contours between one top-pane line and the next are gathered beside those lines, and the ground halfway is left open with the second pane's line alone in it (`GATHER`, `BUNDLE`). A bundle is not a stripe: it is contours of the one land, closing in the same rings. Under all four panes the deep glows in soft patches of its own (`glowUnder`), which do not follow the land and drift their own way; the deeper a line lies, the more it is lit by that glow and the more it fades where the deep is dark. The deepest hollows of the land are a shade darker (`pit`), no more: with lines this faint, a ground that follows the lines reads as shading. (Panes by height, gold on the high ground and dim in the low, were tried first: they read as one flat sheet with a gradient. Three panes with every fourth contour gold, evenly spread, over a ground that went dark with the land's height, was the star before this one: the owner found it neither layered enough nor subtle enough.) There are no steps of shade and no shadows: a stepped ground reads as sheets of paper and a shaded one as relief, and both were tried and turned down. Two swirls, a wide one and a finer one, carry the land, so its rings are drawn out and folded, not round; where the flow takes each point is worked out once, when the texture is made (`carried` in `starNoise.ts`), because a strong fold taken in a step or two in the shader creases the lines into stairs. The light comes over the upper left limb as a wide crescent the lines run into. It moves like plasma, by the owner's word (a lava lamp, a plasma globe), slowly, and does not turn. The land is two lands laid together, one rising and one sinking: where two hills pass the ground swells, where a hill passes a hollow it sinks away, so rings are born, join, part and close up where they stand, and nothing slides across the ball as a whole. The glow under the panes is two glows moving the same way in their own time, and the swirls carry the land a little further and a little less far in turn, so the folds draw out and ease back. (One land creeping under drifting swirls was the motion before: it flowed like ink, and the owner asked for plasma.) Its ground is the concept's deep burnt orange, measured (`tools/qa/tones.mjs`); its lines are far fainter than the concept's, by the owner's word. They asked for subtler lines three times, the last time for lines "almost like undertones", having called the layering good. The two pull against each other, and it was measured: every reader shown the candidates scored the layering lower as the lines went fainter. Shown three strengths side by side, with that trade stated, the owner chose the faintest ("Fainter, like A"): the one a reader scored lowest for layers, where the crisp lines in front and the soft ones behind are close to one kind. So the lines' faintness is the owner's choice, made knowingly, and it outranks how the layers score: do not make the lines stronger to win the layers back. What is left to hold the layers at this strength is focus (thin and sharp over wide and soft), the open ground between bundles, and the glow that goes its own way under the lines. Layers bought with brighter top lines made the star louder, not deeper (two stars before this one), and soft lines made stronger than the sharp ones read as ribbing. The patches under the panes stay mild and soft-edged: strong ones read as stains. A change to the lines is judged on both counts, by measure and by a reader who has not seen the code. In the system view the star has no lines, by the owner's word: only the burnt orange ball, its lit limb, its corona and a faint marbling. The lines fade out as the system fades in during the launch and come back on the way home (`uPlain` in the shader, set from `fx.system`), and the glow's light and dark even out with them. What is left is the marbling (`MARBLE`): the ground a little lighter on the land's hills and a little darker in its hollows, so the far star is softly marbled where the near one is lined, by the same land and with the same slow movement. The owner first asked for the far star plain, then found it "a bit plain" and asked for "just a little bit of texture", and, shown that, for "a bit more": it is a soft marbling a visitor can see at the star's size in the system view, and it must never become lines. (A far star drawn with fewer, bolder lines was tried first and turned down. Soft patches of the glow alone, and a finer grain, were tried for the texture: on a star some 125 pixels across they did not show.) While the star is shrinking on the way out, contours are still let go by its size on the screen (`reach`: the deepest pane's first, then the third's, then the second's, the top pane's last, each line whole or not there), and the finer swirl is eased out (`close`), so what is left of the lines never crowds. On a steep slope of the near star, where contours would touch, the deeper ones are let go there too. How close the contours of a bundle run is worked out from the terracing (`closer`), not read from the pixels around: a slope that changes within a few pixels cannot be read that way, and the soft lines came out stippled. Judge the star at every zoom of the system view, turned as well as straight on, and in the frames of the launch between the two. The dust in the orbital plane is drawn before the star (`DustDisc` in `SystemSet.tsx`): drawn after it, it tints the star's lower third up to a hard line.

The menu has two buttons, **one per place, sized by weight**:

- **Launch** → the projects (stages 2 and 3). The largest thing in the menu.
- **Enter the cockpit** → About, Skills, Resume and Contact (stage 4). Smaller, directly under it.

The two labels are set in capitals in the heading face (`--font-heading`, Aldrich): squared like the name's face, but narrower and sturdier, so *Launch* can be large. The second label is cut to the same width as *Launch*, so the two read as one sign.

Each button keeps a short description below its label on desktop and touch screens. Both lines share the same hit area. Hover and keyboard focus highlight the destination without moving the text around it.

**Simple view** (stage 6) is not a menu button. It is a line of small text in a corner, away from the menu, with nothing drawn round it (no pill, no border). The line reads *One-page portfolio*, which says what a visitor gets. The same line stands under the loading bar while the scene loads, so nobody has to wait for 3D to read the portfolio (`tools/qa/loading.mjs`).

Do not add a second button that leads to a place another button already reaches.

From the surface this planet is only the starting location. In the system view it is the way back: selecting it lands.

---

### 2. Launch Transition

Selecting **Launch** triggers a cinematic sequence:

1. spacecraft engines ignite
2. ship lifts off
3. camera rises from planet surface
4. planet shrinks below
5. solar system fades into view
6. camera settles into orbit view

It is one move, not six stages. From lift-off a single clock places the lander, the camera, the point it looks at and its lens, each worked out from the time alone (`buildLaunch` in `src/state/director.ts`). The lander only ever gathers speed, along one path: straight up, then over towards the star. The camera leaves the pad beside it along one path to the overview; its speed is a share of how far it has come, so it sets off slowly, is fast far out and comes to rest gently, and it watches the lander until it lets go for the overview. Nothing is handed from one stage to a next, so nothing pauses, jumps or is written by two things at once. (The launch was first built as stages, each with its own easing; where they met, the view whipped round and the lander stalled.) `tools/qa/launch-trace.mjs` steps the launch a frame at a time and fails if the view's swing, the camera's travel, the lens or the lander's climb changes speed abruptly; run it (and with `--alt`, and at a phone's size) after any change to the launch.

---

### 3. Solar System Navigation

The solar system contains:

- central star
- orbit rings
- project planets
- the home planet

Interactions:

- click planet (or its label) → a survey probe brings up the project display. The planet is on one side and the display on the other, as large as leaves both inside the window, so the picture of the work is seen and its text read before zooming (`projectLayout` in `src/world/shots.ts` says where both stand, for every shape of window)
- *Next: …* in the foot of a project's display → straight to the next project in the content's order, the last leading back to the first. It is one move on one clock (`crossing` in `src/world/shots.ts`, `buildCrossing` in the director): the camera looks at a point that slides from planet to planet, and stands further off and higher while that point is on its way. `tools/qa/crossing-trace.mjs` steps every crossing a frame at a time; run it after any change to the move or to the project view's framing
- click empty space, the back arrow (bare, no pill) or `Esc` → back to the system view
- click the home planet or the star → return to the surface
- drag turns the system, wheel or pinch zooms
- a window turned in the middle of a move (a phone, mostly) does not make the view jump at its end: the move goes on to the new framing (`arrive` in the director). `tools/qa/seams.mjs` checks this and the other places where two things meet; run it after a change to the moves, the addresses or the keyboard

There is no "Home" button in this view. The tip in the hint line (over the project list on a phone) says where the resume is and how to get there; prefer a gesture plus a short tip over an extra button. The name stands top-left here as well, exactly where the home view has it, with the one line on what its owner does and is looking for (`profile.tagline`): a visitor may arrive here by a link. Planet labels keep clear of both (`registerByline` in `src/ui/labels.ts`).

Planets may encode meaning:

- size = project scale
- color = category
- rings = featured project
- moons = technologies used

The planets share eight grayscale cube maps in `public/media/planets/`, generated by `tools/art/planets.mjs`. The folds map supplies the fine structure of rock, ice, wind and magma. Each planet still takes its seed and palette from the content studio. The maps load with the 3D scene. If one fails, the planet keeps its colours. Regenerate the one-page planet sheet and the site pictures after material changes.

---

### 4. Cockpit

Selecting **Enter the cockpit** walks the astronaut up to the lander, the hatch slides open on a lit airlock (a small room with an inner pressure door; its light is baked, it is drawn unlit), and the mission computer shows About, Skills, Resume and Contact as tabs. It reopens on the tab last read.

*Exit cockpit* or `Esc` returns to the surface.

---

### 5. Reading a Display

The project display and the mission computer are previews from a distance.

- the first scroll, tap or click **only zooms in**; after that the page scrolls
- `Esc`, a click outside, or scrolling up at the top (pulling down on a phone) zooms out
- there is no zoom button; a status line under each display, on every project and every tab, says what scrolling will do next or how to leave (on a touchscreen the first line is *Tap to read*). The line stands clear of the text: no words show through it. Its wording never changes the height of the display's foot: where it did, the page above changed length and the line flickered between two wordings
- standing on end (phones, tablets held upright) the project display is one column, picture first. On a phone its preview is for the picture and the whole of the summary: only the main link shows, and the caption, the role, the second link and the next project's name come with the zoom
- small text on both displays is the text face, 12 px or more on touch screens, with a contrast of at least 4.5 against what is behind it. `.screen` sets its own brighter `--ink-dim` and `--ink-faint`. `node tools/qa/displays.mjs --size 390x844` checks this and the two points above on every project and tab; run it at a phone's, a tablet's and a desktop's size after any change to the displays or the content
- a project's picture is shown whole in its frame, which keeps the first picture's shape; a picture of another shape stands in it with its own edge, without bars. Dark artwork on a see-through ground (a wordmark) gets a light ground, as on the simple view (`src/ui/pictureGround.ts`)
- once zoomed in, the probe uses the same gallery as the one-page view. Swipe or use the buttons or arrow keys to change pictures. Opening a picture enlarges it. Escape closes the viewer and returns focus to the picture. Check with `node tools/qa/gallery.mjs`.
- the probe's screen is drawn unlit, so the ground under the text is dark from every side

---

### 6. Simple View

The whole portfolio on one page with no 3D, at its own address (`/#simple`). It is for a recruiter with two minutes, a slow device or a screen reader.

Simple does not mean plain. It is bold, and it follows the concept the owner supplied (`docs/concepts/2d-view/bold-reference.webp`) part by part: the name is the largest thing on the page, and the page is drawn (a star in flowing lines, thin orbits, the astronaut on a ridge) rather than photographed. It must stay cheap to draw and must never hide the essentials behind a click:

- bar: the mark, the section links, the resume as a quiet link, and one pill back to the 3D site. It stays put. Over the header it is clear, so the drawing runs up behind it; once the page has scrolled it is solid (solid from the start under 900 px, where the drawing is a band). All five section links are whole beside the way back from 320 px up, and a section link moves the keyboard to its section
- header, about half the window tall so the projects begin in the first screen: the name in a round geometric bold (`--font-poster`, Poppins), a word to a line, the last word half as large again with one orbit drawn across it to a small body; the role; the pitch; two slanted buttons (the resume, the way to the projects). Beside the text (never behind it) the star (`public/media/site/hero-sun.webp`, made by `tools/art/herostar.mjs` from the 3D star) rises behind a ridge with the astronaut seated on it (`hero-ground.webp`: one picture of both. The ridge and the astronaut are two drawings made once to the concept and kept in `tools/art/drawn/`; `hero.mjs` lays them together in the frame the header is measured from, 2200 by 653 with the astronaut's middle 22.5% along, so a new drawing is fitted to that frame and the header is left alone), with two arcs round the star, one of them dotted, and a small body close in. The astronaut is placed from the text and everything else from the astronaut: the star's whole top limb stands just under the bar, and its middle is down at the ridge's foot
- under the header one ruled strip: the degree and when it is finished, from the first entry of `education`. The row of facts (degree, graduation, place, goal) opens About, four in a line or two by two (860 px and under), never one alone
- projects, where the scroll carries the reader (windows at least 1280 px wide and 620 px tall, unless less motion is asked for): the heading, a flat chart of the star system (`src/ui/systemChart.ts`: the same lanes, planet types, colours, rings and moons as the 3D overview) and one project's panel hold still while the page scrolls, and the scroll is the system's clock. Every planet runs along its lane, inner lanes faster, and each project's planet comes round in turn to a reading line up and to the right of the star, where it is ringed and its panel is shown. No other planet stands in that ring (`intoRing`). Between two projects the system turns; at a project it rests: half a window of scroll for each project, at rest for half of it. In the panel the words stand over the picture, which has the panel's whole width; in a window too short for that (a laptop's, with the browser's bars) the picture stands beside them. One panel is up at any moment, the nearest project's, so wherever the scroll stops there is a project to read. A planet, the arrows or the Tab key go to a project
- projects, other wide windows (1180 px and up): the chart stays in view, at rest, while every project scrolls past it as a panel; the chart marks the one being read
- projects, narrower windows: every project as a row with its planet, type, one-line summary and links, so nothing a reader in a hurry needs is behind a tap. The lead projects (`featured`) show their first picture too, in a frame that is there before the picture is: beside the words, or under them on a phone. A row opens in place on its pictures, tools and story: opening one closes no other and moves nothing above it, there is nothing further to open inside it, and *Close* at its foot puts it away with its head still in view. All rows start closed
- a project's planet is a picture of its 3D planet in every form of the projects (`public/media/site/planets.webp`, drawn by `tools/art/planeticons.mjs` with the 3D scene's own material; `src/ui/simple/planetPictures.json` says whose look is in which cell). Its ring and moons are drawn round it. A planet whose type, seed or colours have changed since the sheet was drawn is flat in its colours until the tool is run again, never blank
- experience, where the scroll carries the reader: a flight path flown sideways. The scene holds still and the scroll carries a small craft along the path from job to job, a pixel and a half along for a pixel scrolled. The path is whole behind the craft and dashed ahead; every job is a station on it with its year under the path, and what leaves the scene thins out at the window's edges. Elsewhere experience is a ruled list
- a link to the resume (the header's button, the bar's link or, where the bar has no room for it, the link in Contact, the cockpit's Resume tab) opens the PDF's pages on the site, with the download above them (`src/ui/ResumePreview.tsx`); `Esc`, *Close* or a click beside the page puts them away. On a phone a whole page is too small to read: a tap shows it at its reading size where it was tapped, and a line above it says so. The pages are pictures made from the PDF by `tools/art/resume.mjs`, which the build runs first, so the preview is never an older resume than the PDF. The PDF is printed by `npm run resume` from its sources in `tasks/resume/` (one Letter page, real links, read back before it is written); edit the sources, never the PDF. Without the pictures a link downloads the PDF. The PDF is named last name first (`public/resume/Bahjat_Abdulrahman_Resume.pdf`)
- a chart label never covers another label, a planet or the star. Its side is planned for every rest of the system, from the chart's measured width and label sizes measured on the page (`labelType`, `placeLabels`). A chart under 700 px names its planets without the second line; a label with no clear place is not shown until its planet is pointed at. While the system turns only the project being read is named: its name goes with its planet, on whichever side is clear
- sections are joined by orbit arcs; headings are wide capitals with a rule (the display face is theirs alone: small labels are the text face in spaced capitals); skills are a ruled row for each group, set large; no cards, no made-up numbers, no skill percentages
- on a touch screen whatever is pressed is at least 44 px tall, drawn that large or not, and a style for being pointed at is kept to pointers that can hover (a phone leaves it on after a tap)
- no line or dot of the drawing may cross a line of text: what must keep clear of the text is placed from the text, not from the window (the name's size, the astronaut's place, and how high the buttons stand over the ridge's tail are all measured from the text)
- no canvas, no looping animation. What moves is tied to the scroll position (`src/ui/simple/useScrollFx.ts`): one listener and one frame, in which everything is read first and written after. The two scenes that hold still join that frame as rails (`addRail`). Besides them: the star sinks behind the ridge (the name does nothing of its own: it leaves with the page), a heading's rule is drawn out, a small body rides each arc, the words of About's opening statement light one after another, a line is drawn down the experience list as it is read, a skills row's rule draws in with its tools, and the star comes up again over the page's foot. Transforms and opacity only, nothing that changes a size or a position, each number written on the smallest element that uses it. Under reduced motion nothing moves and no scene is held: the page is the plain one, with everything in place and nothing left hidden. `tools/qa/scrollcost.mjs` fails if an effect lays the page out, and prints what the effects cost

Printed, from this view or the 3D site, the site gives the whole portfolio as plain black text on a few white pages, with every address written out (`src/ui/PrintPage.tsx`, the print rules in `ui.css`). It is a page of its own, so nothing on paper depends on how far the page had scrolled. The page on the screen is left as it was: its layout and the reader's place do not change.

When the window changes (a phone turned, a window resized), the project, job or section being read stays in view, whatever form the projects then take (`src/ui/simple/useKeptPlace.ts`; the held scenes mark their entries down the track with `Stops.tsx`). A page that is loaded again opens where it was left. `tools/qa/reader.mjs` checks this and the resume on a phone.

The concept images the chart was first chosen from are in `docs/concepts/2d-view/`.

`Esc`, the *3D site* pill in its bar or the browser's Back closes it. The 3D scene stops drawing while it is open, and a visitor who arrives on `/#simple` does not load the 3D scene until they leave it. The scene is a download of its own (its code, `src/world/World.tsx` and the libraries only it uses, and its models and textures): `tools/qa/simpleload.mjs` fails if the plain page fetches any of it. What both views need (React, the camera maths' three.js, gsap) stays with the page.

A link to the site is previewed with the simple view's header (`public/media/site/share.jpg`, named in `index.html`). `tools/art/sitepictures.mjs` takes it from the site, and with it the two pictures of the AstroPortfolio project, so none of them can show a design the site no longer has: run it after the home screen, the system view or the header changes.

The keyboard only ever stands on what can be seen: a control of a place the visitor is not in is out of the Tab order, and choosing a cockpit tab with an arrow key moves the keyboard to it. It goes where the visitor goes (`src/ui/PlaceFocus.tsx`): into the new place on arrival, back to the control that led out on return, with no ring drawn for somebody using a mouse (`tools/qa/keyboard.mjs`).

Under reduced motion the 3D scene stands still: the scene's clocks do not run (`CameraRig` in `World.tsx`), except in flight mode and while a cinematic is under way. Anything that moves by itself must read `fx.time` or `fx.orbitTime`, so that it stops too.

If the browser cannot draw the 3D scene (no WebGL 2, or the scene fails while starting), the simple view opens by itself and is the whole site: its ways back to 3D are not shown, one line at its foot says why, and the address is left alone. A visitor must never get an empty page.

---

### Addresses and the Back button

Every place has an address (`src/state/places.ts`): the bare address is the home planet, `#projects` the star system, `#projects/<id>` a project, `#about`, `#skills`, `#resume` and `#contact` the cockpit's tabs, `#simple` the one-page view. Flight mode and the other hidden features have none. The rules:

- one history entry for a step inwards; going from one tab or one project to the next replaces it
- leaving a place by `Esc`, the arrow or a click steps back over the entry the site added, so none is left behind; where there is none (the address was opened directly) the entry is replaced by the place outside
- Back does what the back arrow does. In the middle of a cinematic it ends at the place the address names, by a short dip to black, or by turning round on the way to a planet
- what lies over a place (the resume's pages, an enlarged picture) has an entry of its own, so a phone's Back puts it away

A new place, or a new thing that lies over one, goes through `goTo` or `openLayer`; nothing else writes to the history. `tools/qa/back.mjs` covers it, in Chrome and with `--firefox`.

---

# Development Philosophy

Follow these principles:

### Simplicity First
Prefer simple solutions.

### Minimal Surface Area
Change only what is necessary.

### Clear Naming
Use descriptive variable and function names.

### Motion Should Be Calm
Animations should feel smooth and deliberate.

### Avoid Over-Engineering
Do not introduce complexity without strong reason.

---

# Development Workflow

When performing non-trivial work (3+ steps):

1. Enter **planning mode**
2. Write a clear plan before coding
3. Execute tasks incrementally
4. Verify each step works

If something breaks:

STOP  
Re-evaluate the plan  
Then proceed

---

# Testing and Verification

Never mark a task complete without verifying it works.

Validation steps:

- run `npm run check` (types, lint, unit tests, content), and after a build `npm run smoke`: a pull request must pass both
- run the app
- interact with the UI
- inspect console output
- confirm no runtime errors

Always verify behavior **visually and functionally**.

---

# UI Testing with Playwright MCP

Use the **Playwright MCP server** for interacting with the running app.

This is especially useful for:

- UI verification
- testing navigation
- confirming animations trigger correctly
- capturing screenshots

Preferred tools:

- `browser_take_screenshot`
- `browser_console_messages`
- UI interaction tools

Do not rely on static assumptions when UI behavior can be tested directly.

---

# Debugging Strategy

Debugging is a major part of development.

When something fails:

1. Inspect browser console
2. Identify stack trace
3. Locate the failing component
4. isolate the root cause
5. implement the minimal fix

Avoid speculative fixes.

Always verify the root cause.

---

# Project Content System

Portfolio data is stored in a **single JSON data structure**.

An admin interface allows editing this data and exporting an updated JSON file. Its local draft remembers which published content it was started from (`src/admin/draft.ts`): a draft never hides newer content without asking, and is never deleted without a choice unless it is already published.

The site remains **fully static**.

Agents should preserve this design.

Do not introduce server dependencies.

---

# Optional Visual Modes

The content studio (`/admin/`) includes settings such as:

- schematic grid overlay (default on or off, opacity, density); `Shift` + `G` toggles it on the site
- orbit speed

These features must remain optional and lightweight.

---

# Easter Eggs

Several hidden features exist.

Examples:

### Hidden Flight Mode
Typing `↑ ↑ ↓ ↓ ← →` in the system view lets users pilot a ship through the solar system (WASD, or hold the mouse / touch).

`Shift` boosts and leaves a trail. The star, planets, moons, home planet and station are solid.

The code is typed on a keyboard, so flight mode cannot be unlocked on a phone.

### Death Star Discovery
Flying far beyond the outer orbit reveals a distant Death Star-like station.

Reaching it unlocks a second, **Millennium Falcon style ship** (the freighter).

### Alternate Launch Cutscene
`Alt`- or `Shift`-clicking **Launch** triggers a comedic alternate launch animation: the astronaut is tied to a landing leg.

### Studio Shortcut
Typing `admin` on the site opens the content studio.

These features must **never interfere with the primary portfolio experience.**

---

# Hidden Constellation Signature

The starfield includes a faint constellation forming the letters:

A B

This is a subtle signature and should remain difficult to notice.

---

# What Is Public

This repository is public, and the site links to it. `tasks/` is not part of it: it is a private repository of
its own (plans, lessons, evidence, and the sources of the resume in `tasks/resume/`), and this one ignores it.

- Nothing about the owner as a person goes into a tracked file here: no wishes about what to leave out, no doubts
  about a claim, no grades, addresses or phone numbers. Such notes go into `tasks/` only.
- No invented people, degrees or jobs in sample data, in any file, ever.
- A commit message is public too.

---

# Self-Improvement Loop (Agent Learning)

Agents must maintain a **continuous improvement process.**

Whenever:

- a bug is fixed
- code is corrected
- a design mistake is identified

the agent must update:

```

tasks/lessons.md

```

Each entry should include:

- problem encountered
- root cause
- correct pattern
- rule to avoid repeating the mistake

Example:

```

## Lesson: Animation State Bug

Problem:
Animation triggered repeatedly due to missing state guard.

Root Cause:
Component re-render caused effect to re-execute.

Correct Pattern:
Guard animation triggers with a persistent state flag.

Rule:
Never trigger cinematic sequences inside render cycles.

```

Agents should review this file before starting new work.

---

# Task Management

All significant tasks should be tracked in:

```

tasks/todo.md

```

Workflow:

1. Write task plan
2. Implement steps
3. Mark progress
4. Document results
5. Capture lessons learned

---

# Preferred Code Style

Prefer:

- readable functions
- small focused modules
- self-explanatory names

Avoid:

- heavy comments
- overly abstract architectures
- hidden behavior

Good code should **explain itself.**

---

# Final Guideline

Always ask:

> Would a senior engineer consider this solution clean, stable, and maintainable?

If the answer is no, improve the design before continuing.
