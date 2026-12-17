<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme-hero-dark.svg">
    <img src="docs/readme-hero.svg" width="100%" alt="broke-glass. 08 paradigms. Broke as in shattered. Broke as in creatively bankrupt.">
  </picture>
</p>

<p align="center"><strong>Broke as in shattered. Broke as in creatively bankrupt.</strong></p>

<p align="center">
  <a href="https://rockaneroll.github.io/broke-glass/"><img src="docs/badge-live-demo.svg" height="26" alt="Live demo"></a>
  <img src="docs/badge-paradigms.svg" height="26" alt="8 paradigms">
  <img src="docs/badge-shared-cards.svg" height="26" alt="0 shared cards">
  <a href="LICENSE"><img src="docs/badge-license.svg" height="26" alt="MIT license"></a>
</p>

## Why we broke the glass

I dropped my glass. Let's move on.

Mobile OS design is broke. It has lived paycheck to paycheck off Frutiger Aero's 2007 homework, and the latest loan is called Liquid Glass. Same gloss, heavier GPU tax. Under it sits a fifteen-year-old grid held together with duct tape, Bento cards and the purple-to-cyan gradient every model reaches for. Slop with rounded corners. That is not bespoke. That is broke.

So this repo keeps one core and throws out the layout. Eight mobile operating systems, one session state, zero shared cards. Subjective human taste is the absolute truth here. Never let a machine decide what looks right. A model optimizes for the statistical average, and the average is boring. Tools execute. Taste decides.

<p align="center">
  <a href="https://rockaneroll.github.io/broke-glass/"><img src="docs/gallery-overview.png" width="100%" alt="The plate index: FieldOS, WetwareOS, QuantumOS, TelemetryOS, SpatialOS, StrataOS, InfinityOS and AeroOS as numbered halftone silhouettes, with plate 09 open."></a>
</p>

## Specimen sheet

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/paradigm-silhouettes-dark.svg">
    <img src="docs/paradigm-silhouettes.svg" width="100%" alt="Silhouette test: FieldOS, WetwareOS, QuantumOS, TelemetryOS, SpatialOS, StrataOS, InfinityOS and AeroOS under a 12px grayscale blur, printed as eight halftone plates with their color chips.">
  </picture>
</p>

Eight home screens under `grayscale(1) blur(12px)`, measured from the running app and printed as a halftone. Blur it, drain the color, and see if it is still itself. A plate that could be mistaken for its neighbour is a theme. Themes are not accepted.

| Paradigm | Design lineage | Spatial geometry | Color polarity | Navigation | Explicitly banned |
| --- | --- | --- | --- | --- | --- |
| **01&nbsp;FieldOS** | Eduard Imhof · Kitiro Tanaka · potential theory | One funnel, four craters down a fall line, contours at one equidistance | Cream plain, violet shadow, a black floor | Probe, drag a crater, fall to the floor, climb out | Rectangular containers · Glow · Labels stuck on the map |
| **02&nbsp;WetwareOS** | Santiago Ramón y Cajal · Camillo Golgi · Wilfrid Rall | Arbors grown by a branching law, one soma per letter, a legend below the figure | Dichromate amber, silver black and its latent brown | Impregnate a cell, work in its legend, give the silver back to the core | Boxes and cards · An ink the silver does not make · Glow, gradient or blur |
| **03&nbsp;QuantumOS** | Ryoji Ikeda · John Maeda · quantum measurement | Probability cloud, perimeter rulers, registration marks | Absolute black, white, spectral red and cyan | Observe a coordinate, type at the cursor, release | Filled cards · Solid panel borders |
| **04&nbsp;TelemetryOS** | Teenage Engineering · Dieter Rams · SEM instrumentation | Edge-to-edge hairline grid, ridged scan, tabular traces | Alabaster paper, carbon ink, thermal orange and blue | Select a row or key, inspect, close the bay | Dark Bento · Floating dock |
| **05&nbsp;SpatialOS** | James Turrell · Tadao Ando · Monument Valley | One-point corridor, four recessed apertures, inner chambers | Petrol concrete, aqua light, amber under load | Tilt, enter through an aperture, exit along Z | Flat stacks · Opaque metal plates |
| **06&nbsp;StrataOS** | Robert Smithson · Hiroshi Sugimoto · stratigraphic core logs | Full-width sediment beds, one drilled core, fold and fault traces | Sand above, umber below, one oxide-red core | Drill to a formation, excavate it, backfill to the surface | Floating panels · Radial menus |
| **07&nbsp;InfinityOS** | Yayoi Kusama · Infinity Mirror Rooms · surrealist accumulation | Perspective dot floor to one vanishing point, four floating dotted orbs | Infinity white, saturated multi-hue dots, one black horizon | Touch an orb, be swallowed by it, step back out to the field | Bare undecorated surfaces · Rectangular cards · A second horizon |
| **08&nbsp;AeroOS** | David Doubilet · David Hockney · geometrical optics | A waterline, four orbs at even depths, a lit floor | Rayleigh blue over absorption cyan, clipped white, a green shore | Release an orb, work in the clear water, sink it back | Painted gloss · Backdrop blur · White type |

## System architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
    <img src="docs/architecture.svg" width="100%" alt="One live core, src/state/osStore.tsx with src/data, feeds eight engines: potential.ts, tissue.ts, cloud.ts, signal.ts, camera.ts, sediment.ts, dots.ts and water.ts. A ninth slot is open.">
  </picture>
</p>

One store, eight engines, nothing in between. A paradigm imports `src/state`, `src/data` and its own folder. There is no shared card, modal, dock or grid, so there is nothing to converge on. Each engine is a physical model stepped by pure functions and drawn to a canvas. StrataOS, plate 06, InfinityOS, plate 07, and AeroOS, plate 08, were contributed through the contract below without touching the chrome. Slot 09 is open.

## Lab controls

The lab inside is called Next-Era Y3K. Open it and pick a plate.

| Control | What it does |
| --- | --- |
| **Cross-paradigm sync** | Console, Telemetry, Neural Search and Media exist in all eight, each in its own geometry. Run `spike` in one console, switch paradigm, and the same timestamped event is in the log while that engine takes the load. Also: `help` `status` `scan` `clear`. |
| **Music** | Media plays three pieces that are written as scores in `src/audio/score.ts` and synthesised in the page by `src/audio/music.ts`. No recording is played and no audio file is fetched. SUB-HARMONIC DRIFT moves through four chords of the undertone series on 43 Hz. XENO-SYNAPSE fires Euclidean spikes over a kick and a minor-pentatonic bass on 65 Hz. PLANCK NOISE scatters grains of noise on the harmonics of 87 Hz round a chord of glass that collapses every eighth of the track. **Play** is heard and **Sound** mutes. The tracks run on into one another, also in a tab in the background. Where the browser puts a page's sound in its own media controls (a notification, the media keys, the lock screen), the track is named there, and pausing there pauses the lab. The music loads with the first sound, so it is not part of the first script. |
| **Design DNA** | Three live sliders per paradigm. Each one changes what the engine draws. The release suite fails if one stops. Settings survive a reload. |
| **Copy Paradigm Prompt** | Copies the paradigm's grammar, palette and current slider values as a prompt. |
| **Native fullscreen** | On a desktop or a tablet, edge to edge and uniformly scaled, with the plate number and a switcher in one capsule. |
| **On a phone** | A touch screen whose short side is 520 px or less. No device is drawn: no frame, no clock, no island, no home bar. A plate opens as the specimen itself, on its own ground and at its own size, as an OS is on its screen: a shorter screen scrolls, and on a screen at least 377 px wide every control works at the size it was designed for. A narrower one (a 360 px Android phone) draws it at its width. The lab's strip lies in the band the paradigm keeps clear, in its status ink on a scrim of its ground: back to the index, the plates either side, and the Design DNA, printed below like the label under an object. A tablet, or a narrow or zoomed desktop window, keeps the device. |
| **Home screen** | Installs as an app: **Add to Home Screen** in Safari on an iPhone or iPad, **Install app** or **Add to Home screen** in Chrome, Edge, Samsung Internet or Firefox on Android. It opens without the browser around it, on the lab's ink. Once opened it also starts offline: a service worker (`src/sw.js`) keeps the page and its build, and a new deploy shows on the next launch. Wherever the browser can install a page, the index offers it with **Install the lab** (`src/components/Install.tsx`). Chrome, Edge and Samsung Internet have a prompt of their own: the lab's sheet says what installing gives, then hands that prompt on. Safari on an iPhone, iPad or Mac and Firefox on Android get the steps in their own menus. The sheet also opens by itself once, when you come back to the index from a plate, and not again once it has been answered. Opened from the Home Screen, the lab does not offer itself. |
| **Plate index** | The home page is the silhouette test. Each paradigm is shown as it was measured, a 13 × 29 halftone of its home screen in grey under the blur, with a plate number and no name. Choose by mass. A plate flies to the device and develops into its paradigm; <kbd>Esc</kbd> screens it back onto its plate. |
| **Core migration** | Switching paradigm passes through the bare core: the 48 latency samples leave the first geometry, line up as the raw trace with the last log line and the playhead, and seat in the next. It is the one thing all eight share, shown once with nothing around it. |
| **Keys** | <kbd>1</kbd>–<kbd>8</kbd> open a plate from the index, or switch paradigm · <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> console · <kbd>↑</kbd> <kbd>↓</kbd> command history · <kbd>Esc</kbd> close the tool, then fullscreen, then back to the index · on Android, Back closes the tool and fullscreen as <kbd>Esc</kbd> does, and Back to the index leaves no tool open |

<details>
<summary><strong>Contribute Paradigm #09</strong></summary>

<br>

A paradigm is one folder, two registry entries and its rows in this README. The showcase chrome is not edited.

**File contract**

```text
src/data/paradigms.ts     one ParadigmSpec entry: metadata, grammar, 3 controls, tokens
src/themes/<id>/
  <model>.ts              pure state: create, step, settle
  renderer.ts             canvas painter; any cache it keeps is rebuilt from the model
  <Name>OS.tsx            default export, props { interactive: boolean }
  <Tools>.tsx             the four tools, in your geometry
  <id>.css                every selector prefixed, tokens on the root element
src/themes/index.ts       one line in `surfaces`
README.md                 a row in the specimen sheet (lineage, geometry, polarity, navigation, bans)
                          and in the engine table; tests/docs.spec.mjs names every other mention
```

`surfaces` is typed `Record<ParadigmId, …>`. The build fails until every registered specification has a surface. Index order, the switcher, the fullscreen selector, the phone strip and the number keys follow the registry.

**Rules**

1. Import `src/data/*`, `src/state/*` and your own folder. Nothing from another theme. Nothing from `src/components`. `npm run check:boundaries` enforces this with dependency-cruiser (`.dependency-cruiser.cjs`); `tests/unit/contract.test.ts` fails any selector or `@keyframes` in your CSS that does not start from a class prefixed with your id or an abbreviation of it (`tel-` for `telemetry`), any CSS `@import`, and any `import.meta.glob` or `new URL(…, import.meta.url)` that reaches outside your folder.
2. Fill the 377 × 836 surface. The top 44 px are drawn over in your `statusBar` ink: by the status bar in the device, and on a phone by the lab's strip, on a scrim of your first colour. On a phone that colour is also the ground around the surface. The device's home indicator is drawn over the bottom 12 px.
3. Drive the engine with `useFrameLoop(host, interactive, draw)`. A frame with `still: true` must render the settled state: it is issued for non-interactive mounts, hidden tabs, off-screen hosts and `prefers-reduced-motion`, and it is the frame `npm run silhouettes` measures.
4. Read state with `useOS(selector, interactive)` and, inside a frame loop, `useOSSnapshot(interactive)`. Select the smallest slice. With `interactive` false neither subscribes.
5. `state.impulse` increments on every command, scan, spike and inspection. Give it a physical response.
6. Three controls. Each must change the settled frame or start a visible response.
7. Console, Telemetry, Neural Search and Media, with these accessible names:

| Tool | Names the release suite uses |
| --- | --- |
| Console | log `Console logs` · textbox `Console command` with `data-os-command` · buttons `help` `scan` `spike` `status` `clear` |
| Telemetry | buttons `Core` `Field` `Link` `Audio` · a stress toggle |
| Neural Search | textbox `Search nodes` · result buttons with `aria-expanded` · an action that calls `inspectNode` |
| Media | slider `Playback position` · buttons `Play` `Pause` `Previous track` `Next track` `Sound` |

8. Keep the keyboard contract with `useToolFocus(host, active, interactive, { tool, launchers })` from `src/state/toolFocus`: opening a tool moves focus into it, closing it returns focus to the control it was opened from or to that module's launcher. Give each launcher `aria-label={module.label}`, and mark readouts that change on their own `aria-live="off"` or `aria-hidden`: the console log is the one channel that announces.

**The silhouette rule**

Under `grayscale(1) blur(12px)` the home screen must be identifiable by its distribution of mass alone, beside the other eight. The index shows nothing else, so measure your plate and look at it there, then print the sheet:

```sh
npm run silhouettes   # measure every registered plate from the running app
npm run posters       # redraw the specimen sheet, the diagram and the posters
```

If the new column reads as one of the existing eight, it is not a new paradigm.

**Gates**

1. Add the three controls to `all twenty-four engine controls change what their engine draws` (and update the count), and the new launcher to the console and search loops, in `tests/release.spec.mjs`.
2. Add at least one invariant of the model to `tests/unit/physics.test.ts`. `tests/unit/registry.test.ts` checks the specification itself. Every `src/themes/*/*.ts` model file must keep 90 % line, statement and function coverage and 75 % branch coverage on its own; an engine without tests fails the gate.
3. Measure your plate with `npm run silhouettes` and commit `scripts/silhouettes.json`: `tests/unit/silhouette.test.ts` fails any two plates nearer than the floor in its header. Add your canvas to `engines` in `tests/settled.spec.mjs` and record it once with `UPDATE_BASELINES=1 npx playwright test tests/settled.spec.mjs`; every settled frame is then compared with `tests/baselines/settled-samples.json`. Re-record an existing engine only for an intended change to its renderer.
4. `npm run typecheck && npm run build && npm test`. No errors. No warnings. `npm test` runs the linter, the import boundaries, the unit suite and the browser suite. CI runs the same gates before anything is deployed.
5. `npm run build && npm run check:bundle`. Every engine ships in the largest script, and at eight paradigms the room left under its budget is far less than a paradigm adds (the comment on `largestScriptBytes` in `tests/perf-budgets.mjs` keeps the measured figure), so a ninth needs a measured raise of that budget, stated in its comment.

</details>

<details>
<summary><strong>What each engine computes</strong></summary>

<br>

| Paradigm | Model | Module | Try |
| --- | --- | --- | --- |
| FieldOS | Depth is the potential of one singularity, four softened point masses and a pointer probe, sampled on a 2 px grid and only round the probe when it alone moves. The funnel alone is shaded, from one lamp at the upper left; the whole ground is contoured at one equidistance, each line weighted by how it faces the lamp. Each name runs on the level halfway between two contours, so no contour crosses it. Selecting a module drops the camera into the well, and only the index contours stay on its walls. | `field/potential.ts` | Set Gravity Warp to 0. Every contour becomes a circle about the core, and every name follows one. |
| WetwareOS | Every neuron grows from one seeded law: a branch runs a length set by its own diameter and forks by Rall's 3/2 power rule while both daughters stay above the finest diameter Arborisation resolves. The silver takes one cell whole, from the soma out, and gives it back from the tips; a chosen cell is drawn alone at its own magnification. Arrows stand one isochrone apart; each impulse moves them on by one. | `wetware/tissue.ts` | Set Arborisation to 18, then to 100. The same cell keeps every branch and grows finer ones. |
| QuantumOS | Up to 4,200 seeded samples, each blended between two states. Observation moves a coordinate's samples onto bracket marks. Tools re-form the cloud: a barcode of the last command, the latency trace, a standing wave, one cluster per search node. | `quantum/cloud.ts` | Hover a coordinate. A cyan reticle runs out to the rulers. |
| TelemetryOS | A relief function of position, depth and pass number. The beam re-acquires the specimen on every pass. The oscilloscope plots the selected depth line and a peak finder tracks its maximum. | `telemetry/signal.ts` | Switch channel. Scan band, trace, peak marker and SEM number follow. |
| SpatialOS | A camera that reproduces the CSS transform order, so the canvas corridor and the DOM slabs share one projection. A dive aligns the camera with an aperture, then pushes through it into a lit room. | `spatial/camera.ts` | Select an aperture. The camera goes through it. |
| StrataOS | Bed boundaries laid down by deposition, thinned by compaction and bent by a fold. Every deformation is a map of depth onto depth with slope below one, so no horizon can cross another. Excavating a formation lifts the overburden and presses the beds below toward bedrock with one shared time constant. | `strata/sediment.ts` | Run `spike`. The block beyond the fault drops and the column keeps trembling. |
| InfinityOS | A pinhole camera over a floor of dots in rows to one vanishing point; every radius falls strictly with depth. Proliferation caps the dots and sets the lattice spacing, Infinity Depth how far the rows reach toward the horizon, and Obliteration grows each dot toward its neighbours until they merge. Four Fibonacci-lattice spheres turn above it; a selected one swells around the eye into a room skinned in its own hue. | `infinity/dots.ts` | Run `spike` inside an orb. New dots land around it and stay. |
| AeroOS | A waterline of 48 cosine sloshing modes, each a damped oscillator stepped in closed form. One sun ray per surface sample is refracted by Snell's law and landed at four depths; each depth's bins sum to the flux that entered; the shafts read every depth on the way down, and the deepest is also the floor. Sky is Rayleigh scattering and ozone along the air mass, water is Beer–Lambert absorption, and one exposure clips both. Each orb is a sphere of one relative index: Fresnel reflection, total reflection past the critical impact parameter, and a ball lens. | `aero/water.ts` | Set Refraction Index to 100. The orbs match the water and are gone; the captions stay. |

All eight draw to Canvas 2D. SpatialOS adds CSS 3D for its slabs. Readouts describe a local simulation. Design DNA settings are saved to `localStorage` under a versioned key (`src/state/persist.ts`) and restored on reload; a value that fails validation falls back to its default. Logs, tools, telemetry and media live in memory until reload, and the index plates are the measured defaults.

</details>

<details>
<summary><strong>Local dev / GitHub Pages deploy</strong></summary>

<br>

Node **22.13+**, **24** or **26+**: the releases Vite, Vitest, ESLint and dependency-cruiser all support.

```sh
npm install
npm run dev
```

```sh
npm run typecheck   # strict TypeScript, no unused locals or parameters
npm run build       # typecheck, then a production bundle in dist/
npm run preview     # serve dist/
```

```sh
npx playwright install chromium
npm test            # lint, check:boundaries, test:unit, then test:e2e
npm run lint        # ESLint: TypeScript and hook rules, and the house style (single quotes, no semicolons, 2-space indent)
npm run check:boundaries   # dependency-cruiser: paradigm, core and chrome import rules
npm run test:unit   # Vitest: engine invariants and registry, with model coverage in coverage.local/
npm run test:e2e    # Playwright: the browser release suite, settled-frame samples and the README checks
npm run check:bundle   # after a build: dist/ and its largest script against their byte budgets
npm run test:perf   # after a build: long tasks on the index and frame times in focus, on the production bundle
```

Every performance budget is in `tests/perf-budgets.mjs`, with the measurement it was set from.

Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome. Set `SHOWCASE_URL` to a deployed URL, including the repository subpath and trailing slash, to run the browser suite against it.

**Posters and screens**

Every graphic on this page is generated. Nothing is drawn by hand and nothing is fetched.

```sh
npm run silhouettes   # scripts/silhouettes.json: luminance of each plate under the blur
npm run posters       # docs/*.svg and public/og-preview.svg, light and dark
npm run og            # posters, then public/og-preview.png rasterized from the SVG
npm run icons         # public/apple-touch-icon.png and the manifest's icons, rasterized from public/favicon.svg
npm run screens -- <dir>   # 2× PNGs: index, eight focus views, a phone's index and specimen, each paradigm at rest and under load
```

The index capture above is `00-gallery-overview@2x.png` from `npm run screens`. The social tags point at the PNG. Crawlers do not render SVG.

**Deploy**

1. In **Settings → Pages → Build and deployment**, select **GitHub Actions**.
2. Push to `main`, or run the **GitHub Pages** workflow. It installs the locked dependencies, then typechecks, lints, checks the import boundaries, runs the unit tests with the coverage floor, builds and checks the bundle size budget, installs Chromium, runs the browser release suite twice, on the dev server and on the production bundle (`PLAYWRIGHT_PREVIEW=1`), and then the performance budgets. Only when every gate passes does it build `dist/` for Pages and deploy it. Pull requests run the gates without deploying.
3. The workflow passes the Pages URL to the build as `VITE_SITE_URL`, which makes the social image URL absolute and adds `og:url`. For a manual build, set `VITE_SITE_URL=https://<account>.github.io/broke-glass/`.

Assets use a relative base and routes are hashes, so project subpaths and links such as `/#quantum` work without configuration. Fonts ship with the bundle.

</details>

## License

[MIT](LICENSE). Notices for bundled libraries, icons and fonts are in [`public/third-party-licenses.txt`](public/third-party-licenses.txt).
