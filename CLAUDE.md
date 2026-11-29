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

A short approach to the planet plays first (any key or *Skip* ends it).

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

Simple does not mean plain. It is themed like the rest of the site and may be interactive, but it must stay cheap to draw and must never hide the essentials behind a click:

- header: the name, role and resume and contact buttons beside a still of the home scene (`public/media/site/home-still.webp`, made with `tools/qa/still.mjs`); under it one row of facts (degree, graduation, place, goal)
- background: a painted starfield that does not move
- projects, wide windows (1180 px and up): a flat chart of the star system (`src/ui/systemChart.ts`: the same lanes and places as the 3D overview, same planet type, colours, ring and moons). Picking a planet shows its project beside the chart; one project is open from the start
- projects, narrower windows: every project as a row with its planet, type and one-line summary; a row opens in place
- the bar at the top stays put: section links, the resume, and the way back to the 3D site
- no canvas, no looping animation

The concept images it was chosen from are in `docs/concepts/2d-view/`.

`Esc`, its *Back* button or the browser's Back closes it. The 3D scene stops drawing while it is open, and a visitor who arrives on `/#simple` does not load the 3D scene until they leave it.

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
