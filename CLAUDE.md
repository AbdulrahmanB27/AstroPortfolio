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

A short approach to the planet plays first (any key or *Skip* ends it). The name stands top-left from the first moment and stays there; it never travels across the window.

The star is one star in both views, after the owner's concept: a burnt orange ball, lit from the upper left, crossed by bundles of fine marbled lines with dotted lines in the open between them. The simple view shows it as a picture drawn once (`tools/art/hero.mjs`). The 3D scene draws the same recipe as a shader (`src/world/StarBody.tsx`, fed by two small textures from `src/world/starNoise.ts`), and there it moves, slowly: the swirls that fold the lines drift, so the lines flow like ink, and the whole star turns once in about six and a half minutes. Far off, where its lines would touch, the shader lets the fine ones go and keeps every fourth, then every sixteenth, in wider bundles, and eases out the folds too small to draw.

The menu has two buttons, **one per place, sized by weight**:

- **Launch** → the projects (stages 2 and 3). The largest thing in the menu.
- **Enter the cockpit** → About, Skills, Resume and Contact (stage 4). Smaller, directly under it.

The two labels are set in capitals in the heading face (`--font-heading`, Aldrich): squared like the name's face, but narrower and sturdier, so *Launch* can be large. The second label is cut to the same width as *Launch*, so the two read as one sign.

What a button leads to is a line of small text that shows **only while the button is pointed at or focused**. It appears in the gap under its label and moves nothing.

**Simple view** (stage 6) is not a menu button. It is a line of small text in a corner, away from the menu, with nothing drawn round it (no pill, no border).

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

---

### 3. Solar System Navigation

The solar system contains:

- central star
- orbit rings
- project planets
- the home planet

Interactions:

- click planet (or its label) → a survey probe brings up the project display
- click empty space, the *Back* pill or `Esc` → back to the system view
- click the home planet or the star → return to the surface
- drag turns the system, wheel or pinch zooms

There is no "Home" button in this view. A tip in the hint line says how to get back; prefer a gesture plus a short tip over an extra button.

Planets may encode meaning:

- size = project scale
- color = category
- rings = featured project
- moons = technologies used

A planet's surface is read from seven shared grey maps (`public/media/planets/`, drawn once by `tools/art/planets.mjs`). Each planet turns the maps by its own seed and colours them with its own three colours (`src/world/planetMaterial.ts`), so the content studio still decides the look. The maps load only with the 3D scene; a planet whose maps do not arrive is drawn plainly in its colours, never black.

---

### 4. Cockpit

Selecting **Enter the cockpit** walks the astronaut up to the lander, the hatch slides open on a lit airlock (a small room with an inner pressure door; its light is baked, it is drawn unlit), and the mission computer shows About, Skills, Resume and Contact as tabs. It reopens on the tab last read.

*Exit cockpit* or `Esc` returns to the surface.

---

### 5. Reading a Display

The project display and the mission computer are previews from a distance.

- the first scroll, tap or click **only zooms in**; after that the page scrolls
- `Esc`, a click outside, or scrolling up at the top (pulling down on a phone) zooms out
- there is no zoom button; a status line under each display says what scrolling will do next

---

### 6. Simple View

The whole portfolio on one page with no 3D, at its own address (`/#simple`). It is for a recruiter with two minutes, a slow device or a screen reader.

Simple does not mean plain. It is bold, and it follows the concept the owner supplied (`docs/concepts/2d-view/bold-reference.webp`) part by part: the name is the largest thing on the page, and the page is drawn (a star in flowing lines, thin orbits, the astronaut on a ridge) rather than photographed. It must stay cheap to draw and must never hide the essentials behind a click:

- bar: the mark, the section links, the resume as a quiet link, and one pill back to the 3D site. It stays put. Over the header it is clear, so the drawing runs up behind it; once the page has scrolled it is solid (solid from the start under 900 px, where the drawing is a band)
- header, about half the window tall so the projects begin in the first screen: the name in a round geometric bold (`--font-poster`, Poppins), a word to a line, the last word half as large again with one orbit drawn across it to a small body; the role; the pitch; two slanted buttons (the resume, the way to the projects). Beside the text (never behind it) the drawn star (`public/media/site/hero-sun.webp`, made by `tools/art/hero.mjs`) rises behind a ridge with the astronaut seated on it (`hero-ground.webp`: one picture of both. The ridge and the astronaut are two drawings made once to the concept and kept in `tools/art/drawn/`; `hero.mjs` lays them together in the frame the header is measured from, 2200 by 653 with the astronaut's middle 22.5% along, so a new drawing is fitted to that frame and the header is left alone), with two arcs round the star, one of them dotted, and a small body close in. The astronaut is placed from the text and everything else from the astronaut: the star's whole top limb stands just under the bar, and its middle is down at the ridge's foot
- under the header one ruled strip: what this is, and the coordinates from the content (`profile.coordinates`; left empty, they are left out). The row of facts (degree, graduation, place, goal) opens About
- projects, where the scroll carries the reader (windows at least 1280 px wide and 620 px tall, unless less motion is asked for): the heading, a flat chart of the star system (`src/ui/systemChart.ts`: the same lanes, planet types, colours, rings and moons as the 3D overview) and one project's panel hold still while the page scrolls, and the scroll is the system's clock. Every planet runs along its lane, inner lanes faster, and each project's planet comes round in turn to a reading line up and to the right of the star, where it is ringed and its panel is shown. Between two projects the system turns; at a project it rests. One panel is up at any moment, the nearest project's, so wherever the scroll stops there is a project to read. A planet, the arrows or the Tab key go to a project
- projects, other wide windows (1180 px and up): the chart stays in view, at rest, while every project scrolls past it as a panel; the chart marks the one being read
- projects, narrower windows: every project as a row with its planet, type, one-line summary and links, so nothing a reader in a hurry needs is behind a tap. A row opens in place on its picture, tools and story: opening one closes no other and moves nothing above it, there is nothing further to open inside it, and *Close* at its foot puts it away with its head still in view. All rows start closed
- a project's planet is a picture of its 3D planet in every form of the projects (`public/media/site/planets.webp`, drawn by `tools/art/planeticons.mjs` with the 3D scene's own material; `src/ui/simple/planetPictures.json` says whose look is in which cell). Its ring and moons are drawn round it. A planet whose type, seed or colours have changed since the sheet was drawn is flat in its colours until the tool is run again, never blank
- experience, where the scroll carries the reader: a flight path flown sideways. The scene holds still and the scroll carries a small craft along the path from job to job, a pixel along for a pixel scrolled. The path is whole behind the craft and dashed ahead; every job is a station on it with its year under the path, and what leaves the scene thins out at the window's edges. Elsewhere experience is a ruled list
- a link to the resume (the header's button, the bar's link, the cockpit's Resume tab) opens the PDF's pages on the site, with the download above them (`src/ui/ResumePreview.tsx`); `Esc`, *Close* or a click beside the page puts them away. The pages are pictures made from the PDF by `tools/art/resume.mjs`, which the build runs first, so the preview is never an older resume than the PDF. Without the pictures a link downloads the PDF. The PDF is named last name first (`public/resume/Bahjat_Abdulrahman_Resume.pdf`)
- a chart label never covers another label, a planet or the star. Its side is planned for every rest of the system, from the chart's measured width and label sizes measured on the page (`labelType`, `placeLabels`). A chart under 640 px names its planets without the second line; a label with no clear place is not shown until its planet is pointed at
- sections are joined by orbit arcs; headings are wide capitals with a rule (the display face is theirs alone: small labels are the text face in spaced capitals); skills are a ruled row for each group, set large; no cards, no made-up numbers, no skill percentages
- no line or dot of the drawing may cross a line of text: what must keep clear of the text is placed from the text, not from the window (the name's size, the astronaut's place, and how high the buttons stand over the ridge's tail are all measured from the text)
- no canvas, no looping animation. What moves is tied to the scroll position (`src/ui/simple/useScrollFx.ts`): one listener and one frame, in which everything is read first and written after. The two scenes that hold still join that frame as rails (`addRail`). Besides them: the star sinks behind the ridge (the name does nothing of its own: it leaves with the page), a heading's rule is drawn out, a small body rides each arc, the words of About's opening statement light one after another, a line is drawn down the experience list as it is read, a skills row's rule draws in with its tools, and the star comes up again over the page's foot. Transforms and opacity only, nothing that changes a size or a position, each number written on the smallest element that uses it. Under reduced motion nothing moves and no scene is held: the page is the plain one, with everything in place and nothing left hidden. `tools/qa/scrollcost.mjs` fails if an effect lays the page out, and prints what the effects cost

The concept images the chart was first chosen from are in `docs/concepts/2d-view/`.

`Esc`, the *3D site* pill in its bar or the browser's Back closes it. The 3D scene stops drawing while it is open, and a visitor who arrives on `/#simple` does not load the 3D scene until they leave it.

If the browser cannot draw the 3D scene (no WebGL 2, or the scene fails while starting), the simple view opens by itself and is the whole site: its ways back to 3D are not shown, one line at its foot says why, and the address is left alone. A visitor must never get an empty page.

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

An admin interface allows editing this data and exporting an updated JSON file.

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
