export type ParadigmProps = { interactive: boolean }

/** The native surface every paradigm fills, in CSS pixels. Each engine's own SURFACE must match it. */
export const SURFACE = { width: 377, height: 836 } as const

type EngineControl = {
  label: string
  min: number
  max: number
  initial: number
  unit?: string
  effect: string
}

export type ParadigmSpec = {
  name: string
  domain: string
  accent: string
  statusBar: 'bone' | 'ink'
  summary: string
  lineage: string
  geometry: string
  polarity: string
  navigation: string
  rules: [string, string, string]
  bans: [string, string] | [string, string, string]
  controls: [EngineControl, EngineControl, EngineControl]
  /** From base to accent: four, or three where the plate holds no more (WetwareOS: the ground, then its silver by density). */
  colors: [string, string, string, string] | [string, string, string]
  type: [string, string]
  grammar: string
}

export const paradigms = {
  field: {
    name: 'FieldOS',
    domain: 'Potential & Relief',
    accent: '#E8603A',
    statusBar: 'ink',
    summary: 'The potential as a relief map. The core is the one deep well, the modules are craters down a fall line into it. Select one and fall: the tool stands on the floor.',
    lineage: 'Eduard Imhof · Kitiro Tanaka · potential theory',
    geometry: 'One funnel, four craters down a fall line, contours at one equidistance',
    polarity: 'Cream plain, violet shadow, a black floor',
    navigation: 'Probe, drag a crater, fall to the floor, climb out',
    rules: ['Height is the potential', 'One lamp, upper left', 'Names between contours'],
    bans: ['Rectangular containers', 'Glow', 'Labels stuck on the map'],
    controls: [
      { label: 'Gravity Warp', min: 0, max: 100, initial: 58, effect: 'Mass of the modules and the probe against the core. At 0 every contour is a circle about it.' },
      { label: 'Contour Levels', min: 8, max: 48, initial: 30, effect: 'Levels from the edge of the field to the shore, at one equidistance.' },
      { label: 'Orbit Drift', min: 0, max: 100, initial: 28, effect: 'Speed of the grains that spiral down the wells. At 0 none moves.' },
    ],
    colors: ['#EAE4CE', '#E8603A', '#161E26', '#5C3D22'],
    type: ['Inter', 'System monospace'],
    grammar: 'Shade a real potential as relief: one singularity, four softened point masses, height the potential and nothing else. One lamp, upper left: funnel walls turned away go violet, flat ground keeps the cream of the sheet, the floor is black. Sepia contours at one equidistance, heavier in shadow. Four craters down one fall line, each name between two contours, alternating sides. Select one and fall into the well.',
  },
  wetware: {
    name: 'WetwareOS',
    domain: 'Wetware & Neurohistology',
    accent: '#C27D26',
    statusBar: 'ink',
    summary: 'A slice of cortex under the black reaction of Golgi. The silver takes one cell whole, the Agent Core, and only touches the rest. A selected cell takes the silver and is drawn alone, magnified, its tool set below as the legend of its figure.',
    lineage: 'Santiago Ramón y Cajal · Camillo Golgi · Wilfrid Rall',
    geometry: 'Arbors grown by a branching law, one soma per letter, a legend below the figure',
    polarity: 'Dichromate amber, silver black and its latent brown',
    navigation: 'Impregnate a cell, work in its legend, give the silver back to the core',
    rules: ['One cell black and whole at a time', 'Diameters by the 3/2 rule of Rall', 'Arrows from dendrite to soma to axon'],
    bans: ['Boxes and cards', 'An ink the silver does not make', 'Glow, gradient or blur'],
    controls: [
      { label: 'Impregnation', min: 0, max: 100, initial: 44, unit: '%', effect: 'How far the silver reaches into the cells it only touches, in a brown that breaks up where it stops. At 0 only the cell taken whole is stained.' },
      { label: 'Arborisation', min: 18, max: 100, initial: 65, effect: 'The finest diameter the branching law resolves. Forks split by the 3/2 rule of Rall, so a higher value grows finer orders of the same arbor.' },
      { label: 'Conduction Velocity', min: 15, max: 100, initial: 53, effect: 'Arrows stand one isochrone apart, the distance an impulse covers in a fixed time: faster conduction sets them farther apart and moves them faster.' },
    ],
    colors: ['#C27D26', '#8C5A1C', '#160D06'],
    type: ['Fraunces', 'Fraunces italic'],
    grammar: 'Grow every neuron by one seeded law: dendrites taper, fork by the 3/2 rule of Rall and carry spines; the axon keeps its calibre and its collaterals swell into varicosities. Trace each process as a filled outline of free width. On flat dichromate amber draw the black reaction of Golgi: one cell whole in silver black, the rest only touched, in a brown that breaks up where it stopped. Cut each process where it leaves the section. Letter the cells A to E as Ramón y Cajal did, caption the figure, and set small arrows from dendrite to soma to axon. A chosen cell takes the silver and is drawn alone, magnified, its tool set below as the legend of its figure.',
  },
  quantum: {
    name: 'QuantumOS',
    domain: 'Quantum & Point Cloud',
    accent: '#FFFFFF',
    statusBar: 'bone',
    summary: 'The system exists as a probability cloud until observed. Hover, focus or select a coordinate to collapse its samples into a registration mark, then type at the cursor.',
    lineage: 'Ryoji Ikeda · John Maeda · quantum measurement',
    geometry: 'Probability cloud, perimeter rulers, registration marks',
    polarity: 'Absolute black, white, spectral red and cyan',
    navigation: 'Observe a coordinate, type at the cursor, release',
    rules: ['Pitch-black canvas', 'Particle registration', 'Typographic coordinates'],
    bans: ['Filled cards', 'Solid panel borders'],
    controls: [
      { label: 'Particle Count', min: 600, max: 4200, initial: 2600, effect: 'Samples drawn from the probability cloud on every frame.' },
      { label: 'Collapse Force', min: 15, max: 100, initial: 67, effect: 'Rate at which observed samples converge on their registration mark.' },
      { label: 'RGB Dispersion', min: 0, max: 5, initial: 1, unit: 'px', effect: 'Red and cyan wavelength separation per particle, scaled by its energy.' },
    ],
    colors: ['#000000', '#FFFFFF', '#24E9FF', '#FF4057'],
    type: ['Inter Light', 'System monospace'],
    grammar: 'Render the system as samples of a probability density on absolute black. Place controls as typographic coordinates referenced to perimeter rulers. Observation collapses nearby samples into bracket-shaped registration marks; release lets them decohere. Encode live state as data: a barcode of the last command, digit columns, point plots. No surface is ever filled or outlined.',
  },
  telemetry: {
    name: 'TelemetryOS',
    domain: 'Sub-Atomic Telemetry',
    accent: '#FF3B00',
    statusBar: 'ink',
    summary: 'A scanning instrument on paper. The beam re-acquires the specimen on every pass; select a row or press a key to open an inspection bay inside the grid.',
    lineage: 'Teenage Engineering · Dieter Rams · SEM instrumentation',
    geometry: 'Edge-to-edge hairline grid, ridged scan, tabular traces',
    polarity: 'Alabaster paper, carbon ink, thermal orange and blue',
    navigation: 'Select a row or key, inspect, close the bay',
    rules: ['0px radius', '1px hairlines', 'Live tabular readings'],
    bans: ['Dark Bento', 'Floating dock'],
    controls: [
      { label: 'Scan Sweep Rate', min: 15, max: 100, initial: 45, effect: 'Beam velocity across the specimen. Each pass re-acquires the surface.' },
      { label: 'Signal Noise', min: 0, max: 100, initial: 26, effect: 'Shot noise added to acquired lines and the oscilloscope trace.' },
      { label: 'Thermal Gain', min: 0, max: 100, initial: 58, effect: 'Detector gain: trace amplitude, phosphor persistence and hotspot contrast.' },
    ],
    colors: ['#EAEAE5', '#0D0D0D', '#FF3B00', '#0047FF'],
    type: ['System monospace', 'Tabular numerals'],
    grammar: 'Build a light-mode scientific instrument from square cells and 1px rules. A beam sweeps a ridged specimen and redraws each line as it passes; older lines decay. Pair it with a graticule oscilloscope, a module table with live traces and a flush key strip. Tools open as an inspection bay that steps into the grid like a drawer, never as an overlay.',
  },
  spatial: {
    name: 'SpatialOS',
    domain: 'Non-Euclidean Spatial',
    accent: '#8CBEC8',
    statusBar: 'bone',
    summary: 'A concrete corridor holds four apertures of light at staggered depths. Select one and the camera travels through it into the chamber behind.',
    lineage: 'James Turrell · Tadao Ando · Monument Valley',
    geometry: 'One-point corridor, four recessed apertures, inner chambers',
    polarity: 'Petrol concrete, aqua light, amber under load',
    navigation: 'Tilt, enter through an aperture, exit along Z',
    rules: ['Preserved 3D depth', 'Recessed apertures', 'Camera fly-through'],
    bans: ['Flat stacks', 'Opaque metal plates'],
    controls: [
      { label: 'Perspective Depth', min: 500, max: 1450, initial: 900, unit: 'px', effect: 'Focal distance of the corridor camera and of every nested aperture.' },
      { label: 'Parallax Tilt', min: 0, max: 16, initial: 5, unit: '°', effect: 'Maximum camera rotation following the pointer. Each change previews the sweep.' },
      { label: 'Chamber Fog', min: 0, max: 100, initial: 35, effect: 'Density of the haze accumulated per unit of depth.' },
    ],
    colors: ['#071418', '#173641', '#8CBEC8', '#E0F1F2'],
    type: ['Barlow Condensed', 'System monospace'],
    grammar: 'Construct a concrete corridor in true one-point perspective with formwork seams and tie holes. Cut four apertures at staggered depths; each is a recess with its own vanishing point, lit from behind and carrying a live preview. Selecting one moves the camera through the opening into a chamber where the back wall is the display and a plinth holds the controls. Light shifts from aqua to amber under load.',
  },
  strata: {
    name: 'StrataOS',
    domain: 'Deep Time & Sediment',
    accent: '#B8401E',
    statusBar: 'ink',
    summary: 'Time is laid down as sediment. Each tool is a formation in the section: drill to it and the overburden lifts to open a gallery. Every command lands a fresh layer and sends a shear wave down the column.',
    lineage: 'Robert Smithson · Hiroshi Sugimoto · stratigraphic core logs',
    geometry: 'Full-width sediment beds, one drilled core, fold and fault traces',
    polarity: 'Sand above, umber below, one oxide-red core',
    navigation: 'Drill to a formation, excavate it, backfill to the surface',
    rules: ['Full-width horizontal beds', 'Depth is time', 'One vertical core'],
    bans: ['Floating panels', 'Radial menus'],
    controls: [
      { label: 'Deposition Rate', min: 6, max: 30, initial: 16, effect: 'Beds laid down over the 120 ka the section records. Each bed is one stratum between the surface and bedrock.' },
      { label: 'Compaction', min: 0, max: 100, initial: 45, effect: 'Overburden thins each bed by the weight above it. At 0 every bed keeps its deposited thickness.' },
      { label: 'Tectonic Fold', min: 0, max: 100, initial: 32, effect: 'Amplitude of the anticline and syncline bending every horizon, growing with age. At 0 the beds lie level.' },
    ],
    colors: ['#E9DFC9', '#8A6F52', '#2B1E15', '#B8401E'],
    type: ['Iowan Old Style / Georgia', 'System monospace'],
    grammar: 'Draw the interface as a geological section. Full-width sediment beds fill the screen below a pale water column, their thickness set by deposition and compaction, sand at the surface darkening to umber at bedrock, each patterned with its lithology symbol. One oxide-red core descends on the right with a depth scale in metres. Tools are formations: selecting one drills the core to its depth, lifts the overburden and presses the beds below toward bedrock, opening a gallery whose walls are the cut horizons. Commands land fresh sediment and send a shear wave down the column; under load the section faults.',
  },
  infinity: {
    name: 'InfinityOS',
    domain: 'Infinite Dots & Obliteration',
    accent: '#E60012',
    statusBar: 'ink',
    summary: 'Space repeats itself into oblivion. A floor of polka dots runs to a vanishing point and four dotted orbs float above it. Touch one and it swells until you are inside it, and every surface in the room is dots.',
    lineage: 'Yayoi Kusama · Infinity Mirror Rooms · surrealist accumulation',
    geometry: 'Perspective dot floor to one vanishing point, four floating dotted orbs',
    polarity: 'Infinity white, saturated multi-hue dots, one black horizon',
    navigation: 'Touch an orb, be swallowed by it, step back out to the field',
    rules: ['Every surface is dots', 'Repetition to the horizon', 'One vanishing point'],
    bans: ['Bare undecorated surfaces', 'Rectangular cards', 'A second horizon'],
    controls: [
      { label: 'Proliferation', min: 200, max: 2400, initial: 900, effect: 'Dots seeded on the floor plane. Each command adds more; the field accumulates instead of resetting.' },
      { label: 'Obliteration', min: 0, max: 100, initial: 35, effect: 'How far every dot grows toward its neighbours. At 100 the dots touch and the field dissolves into solid colour.' },
      { label: 'Infinity Depth', min: 4, max: 24, initial: 12, effect: 'Rows of dots receding to the vanishing point. More rows, deeper room.' },
    ],
    colors: ['#FFFFFF', '#FFD400', '#E60012', '#0057FF'],
    type: ['Futura / Avenir Next Heavy', 'System monospace'],
    grammar: 'Draw the interface as an infinity room skinned in polka dots. A white floor of dots in saturated red, yellow, blue, green and pink recedes in true perspective to a single vanishing point, dots shrinking and crowding as they near the horizon. Four spheres float at staggered depths, each skinned in dots of one hue laid over its surface on a Fibonacci lattice, slowly turning. Selecting a sphere swells it until it fills the screen: inside, the walls carry the same dots at room scale and the tool is furniture in that room. Every command lands as a burst of new dots around the point of action, and under load the whole field pulses outward from the horizon. Nothing is bare, nothing is a rectangle, and no dot is ever square.',
  },
  aero: {
    name: 'AeroOS',
    domain: 'Daylight & Refraction',
    accent: '#2AB0FB',
    statusBar: 'ink',
    summary: 'Sunlit water seen in section, as a camera half under the surface sees it. Four orbs hold their depth. Release one and it rises to float on the waterline; the other three take on the index of water and are gone, and the tool is set in the clear water below.',
    lineage: 'David Doubilet · David Hockney · geometrical optics',
    geometry: 'A waterline, four orbs at even depths, a lit floor',
    polarity: 'Rayleigh blue over absorption cyan, clipped white, a green shore',
    navigation: 'Release an orb, work in the clear water, sink it back',
    rules: ['One sun, one exposure', 'A highlight is an image of a light', 'White only where light clips'],
    bans: ['Painted gloss', 'Backdrop blur', 'White type'],
    controls: [
      { label: 'Surface Tension', min: 0, max: 100, initial: 40, effect: 'Restoring force of the short waves. It sets the ripple length, the width of the caustic cells and the height of the meniscus; a change re-seats the meniscus on both walls.' },
      { label: 'Refraction Index', min: 75, max: 114, initial: 75, effect: 'Index of the orbs against water, in hundredths. At 75 they are air, with a mirror rim. At 100 they are water and are gone. At 114 they are crown glass and barely bend anything. While a tool is open the others hold the index of water.' },
      { label: 'Sun Altitude', min: 0, max: 90, initial: 52, unit: '°', effect: 'Height of the sun. It moves the disc and its image on every orb, reddens the light through the air mass, slants the shafts and sets how much light enters the water.' },
    ],
    colors: ['#8CBAFF', '#2AB0FB', '#569F3A', '#FFFFFF'],
    type: ['Hind', 'System monospace'],
    grammar: 'Draw the interface as sunlit water in section, seen by a camera half under the surface. Sky fills the upper third, coloured by Rayleigh scattering and ozone along the air mass and exposed once for the whole frame, so the horizon and the sun clip to white. A green shore, a single arc, stands against it. Under a dark meniscus the water takes its cyan from absorption alone and darkens with depth. Refract a sun ray through every sample of the moving surface: where the rays land is the caustic on the floor, and the shafts are the same rays met on the way down. Four spheres hold station at even depths with nothing inside them: air shows a mirror rim of total reflection, glass barely bends, and at the index of water a sphere is not there. Selecting one empties it to air and it rises in its own column to float on the waterline; the other three take on the index of water and vanish where they stand, and the tool is set in ink in the clear water beneath the float. Paint no gloss, blur nothing, and let white mean only clipped light.',
  },
} as const satisfies Record<string, ParadigmSpec>

export type ParadigmId = keyof typeof paradigms
export type EngineParams = [number, number, number]
export type EngineSlot = 0 | 1 | 2

export const paradigmIds = Object.keys(paradigms) as ParadigmId[]

function defaults(id: ParadigmId): EngineParams {
  const [a, b, c] = paradigms[id].controls
  return [a.initial, b.initial, c.initial]
}

// Object.fromEntries widens keys to string; the ids come from the checked registry above.
export const initialParams = Object.fromEntries(paradigmIds.map((id) => [id, defaults(id)])) as Record<ParadigmId, EngineParams>

export function paradigmPrompt(id: ParadigmId, values: EngineParams) {
  const spec = paradigms[id]
  const engine = spec.controls.map((control, index) => `${control.label} ${values[index]}${'unit' in control ? control.unit : ''}`).join(', ')
  return [
    `You are designing ${spec.name}, an interactive ${SURFACE.width} × ${SURFACE.height} mobile computing interface.`,
    spec.grammar,
    `Palette in order from base to accent: ${spec.colors.join(', ')}. Typography: ${spec.type.join(' and ')}.`,
    `Required rules: ${spec.rules.join(', ')}. Explicitly banned: ${spec.bans.join(', ')}.`,
    `Current engine settings: ${engine}.`,
    'Provide Console, Telemetry, Neural Search, and Media in the native geometry. Keep navigation keyboard-accessible, support reduced motion, and render visuals using CSS, inline SVG, and Canvas.',
  ].join('\n\n')
}
