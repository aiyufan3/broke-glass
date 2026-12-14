export type Vec = { x: number; y: number }

export const SURFACE = { width: 377, height: 836 } as const
/** The Agent Core, the fifth cell. */
export const CORE = 4
/** The pial surface. Only a branch of an apical tuft turns under it; every other process is cut there. */
export const PIA = 58
/** Below this line lies the white matter. A module cell never grows into it; its tool is set there. */
export const WHITE = 446
/** The Agent Core's axon leaves the plane of the section here, above the caption. */
export const FOOT = 716
/** The section's margin: no process comes nearer the edge of the slide, and one that reaches it is cut. */
export const EDGE = 24
/** Length of one straight piece of a process, in pixels. */
export const STEP = 3
/** Depth of the front of the black reaction: within it the silver is thrown down grain by grain, never in a half tone. */
export const FADE = 28
/** Density of silver in a cell the reaction has only touched. */
export const LATENT = .3
/** Speed of the black reaction along a process, in pixels a second. */
const REACTION = 560
/** Time for an impulse to cover one isochrone, in seconds: arrows stand one interval of conduction apart. */
export const ISOCHRONE_S = .46
/** A still frame shows an impulse half way between two isochrones for this long after it was fired. */
export const HOLD_MS = 480
const TAU = Math.PI * 2

/**
 * A cell: soma at x, y and primary processes as [angle in degrees, diameter, kind]. Kind 0 is an apical
 * dendrite, 1 a basal or radial dendrite, 2 the axon, whose second number is its length.
 */
type Spec = { x: number; y: number; r: number; seed: number; letter: Vec; stems: number[][] }

const specs: readonly Spec[] = [
  { x: 100, y: 236, r: 7.6, seed: 11, letter: { x: 66, y: 254 }, stems: [[-92, 3.4, 0], [166, 2, 1], [128, 2.3, 1], [64, 2.3, 1], [22, 1.9, 1], [96, 150, 2]] },
  { x: 300, y: 194, r: 7.2, seed: 23, letter: { x: 334, y: 212 }, stems: [[-88, 3.2, 0], [-170, 2, 1], [146, 2.2, 1], [104, 1.8, 1], [56, 2.2, 1], [-30, 1.6, 1], [90, 160, 2]] },
  { x: 108, y: 344, r: 5.6, seed: 37, letter: { x: 70, y: 362 }, stems: [[-96, 1.3, 1], [-58, 1.2, 1], [-22, 1.1, 1], [-132, 1.2, 1], [-170, 1.1, 1], [150, 1.2, 1], [112, 1.3, 1], [70, 1.1, 1], [26, 1.2, 1], [88, 70, 2]] },
  { x: 262, y: 306, r: 7.4, seed: 41, letter: { x: 298, y: 322 }, stems: [[-94, 3.2, 0], [-164, 1.9, 1], [150, 2.2, 1], [112, 1.8, 1], [62, 2.2, 1], [94, 90, 2]] },
  { x: 192, y: 410, r: 14.5, seed: 19, letter: { x: 236, y: 438 }, stems: [[-90, 7.2, 0], [184, 3.3, 1], [152, 3.6, 1], [122, 2.9, 1], [-28, 1.5, 1], [52, 3, 1], [30, 3.6, 1], [-4, 3.2, 1], [90, 300, 2]] },
]

/** The capitals the cells are lettered with, A to E, the core last. */
export const LETTER = 'ABCDE'
export const SOMATA: readonly Vec[] = specs.map(({ x, y }) => ({ x, y }))
export const LETTERS: readonly Vec[] = specs.map(({ letter }) => letter)

/**
 * A grown cell. `pieces` holds seven numbers per straight piece of process: its two ends, its diameter as
 * drawn, the path distance from the soma at its far end, and a flag (1 axon, 2 a main track the impulse
 * is drawn on). `spines` holds six per spine: base, tip, path distance, and 1 if it carries a head.
 * `forks` keeps every branch point as [parent, daughter, daughter] diameters; `soma` is its outline.
 */
export type Cell = {
  spec: Spec
  soma: number[]
  pieces: number[]
  spines: number[]
  forks: number[][]
  reach: number
  /** Path distance the black reaction has reached: -FADE is none, reach + FADE the whole cell. */
  front: number
  /** Path distance the latent silver has reached. */
  extent: number
  /** How far the arrows have travelled from their isochrones, and how far they still have to go. */
  phase: number
  march: number
  /** Drawn alone at its own magnification, as the figure of its tool, until it has given its silver back. */
  lens: boolean
}

export type Tissue = { cells: Cell[]; crystals: number[]; arbor: number; idle: number; heldUntil: number; black: number }

export type TissueInputs = {
  /** The module selected, or -1. */
  selected: number
  /** Impregnation, 0 to 100: how far the silver reaches into the cells it has only touched. */
  impregnation: number
  /** Conduction velocity, 15 to 100: the spacing of the isochrones and the speed of the impulse. */
  velocity: number
  stress: boolean
  /** Impulses a second while a track plays in the Media cell, or 0. */
  firing: number
}

// Mulberry32. Every branch draws from its own stream, keyed by its place in the tree, so a branch keeps
// its shape when Arborisation adds or removes the branches beyond it.
function seeded(seed: number) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

/** The finest diameter a branch may fork into, from Arborisation (18 to 100). */
export function finest(arbor: number) {
  return .3 + (100 - arbor) ** 2 * 1.6e-4
}

/**
 * Rall's 3/2 power rule: at a fork, d^3/2 of the parent equals the sum over its daughters, so a daughter
 * that takes a share q of the parent's d^3/2 has diameter d · q^2/3.
 */
export function rall(diameter: number, share: number) {
  return diameter * share ** (2 / 3)
}

/**
 * Discs a process must not enter: every soma but its own, and every letter, so lettering sits on bare
 * ground. The core keeps a wide field clear around its soma, so nothing tangles with the subject.
 */
function obstacles(own: number) {
  const discs: number[][] = []
  specs.forEach((spec, index) => {
    if (index !== own) discs.push([spec.x, spec.y, index === CORE ? 62 : 22])
    discs.push([spec.letter.x, spec.letter.y, 15])
  })
  return discs
}

/**
 * The outline of a soma. A cell with an apical dendrite is a pyramid: the apex runs on into the trunk,
 * two basal corners give off the basal dendrites, the sides are drawn a little in and the base out.
 * Any other cell is round, swelling a little toward each process.
 */
function somaOf({ x, y, r, stems }: Spec) {
  const points: number[] = []
  const [degrees, trunk, kind] = stems[0]
  const a = degrees * Math.PI / 180
  if (kind) {
    for (let point = 0; point < 48; point++) {
      const theta = -point / 48 * TAU
      let radius = r
      for (const [angle] of stems) radius += r * .6 * Math.max(0, Math.cos(theta - angle * Math.PI / 180)) ** 9
      points.push(x + Math.cos(theta) * radius, y + Math.sin(theta) * radius)
    }
    return points
  }
  // s runs along the apical axis, t across it; each side and the base is a quadratic curve.
  const at = (s: number, t: number) => points.push(x + Math.cos(a) * s - Math.sin(a) * t, y + Math.sin(a) * s + Math.cos(a) * t)
  const curve = (s0: number, t0: number, s1: number, t1: number, s2: number, t2: number) => {
    for (let k = 0; k < 10; k++) {
      const u = k / 10
      at((1 - u) ** 2 * s0 + 2 * u * (1 - u) * s1 + u * u * s2, (1 - u) ** 2 * t0 + 2 * u * (1 - u) * t1 + u * u * t2)
    }
  }
  const apex = r * 2.3
  const neck = trunk * .5 + .3
  curve(apex, -neck, r * .7, -r * .62, -r * .55, -r * 1.28)
  curve(-r * .55, -r * 1.28, -r * 1.55, 0, -r * .55, r * 1.28)
  curve(-r * .55, r * 1.28, r * .7, r * .62, apex, neck)
  return points
}

function growCell(spec: Spec, index: number, arbor: number, field?: Figure): Cell {
  const cell: Cell = { spec, soma: somaOf(spec), pieces: [], spines: [], forks: [], reach: 0, front: 0, extent: 0, phase: 0, march: 0, lens: false }
  const discs = obstacles(index)
  // The core's axon leaves the base of its pyramid alone: its first stretch is kept clear of dendrites.
  const hillock = index === CORE ? [20, 32, 44].map((below) => [spec.x, spec.y + below, 3]) : []
  const floor = index === CORE ? FOOT : WHITE - 10
  const least = finest(arbor)
  // The two heaviest basal stems carry arrows, with the apical trunk and the axon.
  const heavy = spec.stems.filter(([, , kind]) => kind === 1).map(([, d]) => d).sort((a, b) => b - a)[1]

  function grow(x: number, y: number, angle: number, d: number, kind: number, id: number, p: number, main: number, length: number) {
    const random = seeded(spec.seed * 7919 + id * 104729)
    const axon = kind > 1
    const avoid = axon ? discs : discs.concat(hillock)
    // The core steers round the cells and letters it shares the slide with. A module cell steers round
    // nothing: it is cut where it meets another soma or a letter, so in its figure, where nothing else is
    // drawn, no process bends without a cause, and no two are herded along one arc into a braid.
    const steer = index === CORE ? avoid : []
    // A dendrite tapers between forks and forks while both daughters stay above the finest diameter
    // the law resolves; an axon keeps its calibre, and a collateral forks once.
    // The main path of an apical dendrite is its trunk: it runs on toward the pia, tapering slowly and
    // giving off thin obliques, and opens into a tuft near the pia.
    const trunk = kind === 0 && main > 0 && y > PIA + 90
    const end = axon ? d : d * (trunk ? .97 : .86)
    const share = trunk ? .82 + .06 * random() : .38 + .24 * random()
    const first = axon ? end : rall(end, share)
    const second = axon ? end : rall(end, 1 - share)
    // A branch's length depends on its own diameter, never on whether it forks, so a finer Arborisation
    // adds branches to the arbor and never moves one. Fine branches run longest, as terminal ones do.
    const forks = kind === 3 ? random() < .6 : kind < 2 && second >= least
    const run = axon ? length : (trunk ? 26 : 10) + d * (12 + 18 * random()) + Math.max(0, 1.2 - d) * (30 + 30 * random())
    const steps = Math.ceil(run / STEP)
    const origin = p
    let heading = angle
    let collateral = 30 + 40 * random()
    let beat = 5 + 2 * random() | 0
    let fat = 2.1
    let width = d
    let bend = 5
    // Each process leaves the plane of the section at its own depth near the pia, the white matter or
    // the edge of the section, so cut ends never line up along a boundary.
    const top = PIA + 24 * random()
    const bottom = floor - 40 * random()
    const side = EDGE + 8 + 8 * random()
    let step = 0
    for (; step < steps; step++) {
      // Apical dendrites are drawn up toward the pia, every other process holds its own course.
      const course = trunk ? -Math.PI / 2 : angle
      heading += (random() - .5) * (kind === 2 || trunk ? .16 : .36) + Math.sin(course - heading) * (trunk ? .16 : kind > 2 ? .03 : .1)
      let nx = x + Math.cos(heading) * STEP
      let ny = y + Math.sin(heading) * STEP
      // A tuft branch turns under the pia for a few steps.
      if (!kind && !trunk && ny < top + 16 && bend-- > 0) heading += Math.sin((Math.cos(heading) < 0 ? Math.PI : 0) - heading) * .3
      for (const [cx, cy, radius] of steer) {
        if (Math.hypot(nx - cx, ny - cy) < radius + 20) heading += (nx - cx) * Math.sin(heading) - (ny - cy) * Math.cos(heading) > 0 ? -.2 : .2
      }
      nx = x + Math.cos(heading) * STEP
      ny = y + Math.sin(heading) * STEP
      // A process that meets the pia, the white matter, the edge of the section, a soma or a letter is cut
      // there, as the knife cuts it, and ends. Magnified as a figure, one that leaves the field is cut at
      // its edge, as deep as it would be at the edge of the section: 32 to 40 px in, 8 to 16 px above the floor.
      const [u, v] = field ? [field.s * nx + field.x, field.s * ny + field.y] : [nx, PIA]
      if (ny < top || ny > bottom || nx < side || nx > SURFACE.width - side || u < side || u > SURFACE.width - side || v < PIA || v > FLOOR[index] + 24 - side
        || avoid.some(([cx, cy, radius]) => Math.hypot(nx - cx, ny - cy) < radius)) {
        cell.reach = Math.max(cell.reach, p)
        return
      }
      // Every process leaves the soma in a cone (at the axon, the hillock), and a dendrite tapers to its
      // fork. The pen's pressure swells and eases slowly along a dendrite, as in a camera lucida drawing,
      // and a terminal branch thins to its tip. A collateral is a thread that swells into a varicosity
      // every 12 to 15 px, a bead two px across: wide enough to read at the distance a phone is held.
      const root = !origin && kind && step < 5 ? (1 - step / 5) * (kind === 2 ? 2.6 - d : d * .6) : 0
      width = axon ? d : d + (end - d) * (step + 1) / steps
      const tip = forks || axon || trunk ? 1 : .4 + .6 * Math.min(1, (steps - step - 1) / 6)
      if (kind > 2 && --beat < 0) {
        beat = 3 + 2 * random() | 0
        fat = 1.9 + .5 * random()
      }
      p += STEP
      cell.pieces.push(x, y, nx, ny, kind > 2 ? beat === 1 ? fat : beat > 2 ? .55 : .8 : root + width * tip * (axon ? 1 : 1 + .07 * Math.sin(p * .06 + spec.seed)), p, (axon ? 1 : 0) | main)
      // Spines stand along a dendrite past its first stretch, leaning away from the soma; some carry a head.
      if (!axon && random() < (width > 2.4 ? .3 : .62) * Math.min(1, (p - origin) / 24) && p > 14) {
        const tilt = heading + (random() < .5 ? 1 : -1) * (.6 + .8 * random())
        const reach = .8 + 1.8 * random() + width / 2
        cell.spines.push(nx, ny, nx + Math.cos(tilt) * reach, ny + Math.sin(tilt) * reach, p, random() < .34 ? 1 : 0)
      }
      if (kind === 2 && (collateral -= STEP) < 0) {
        collateral = 40 + 50 * random()
        grow(nx, ny, heading + (random() < .5 ? 1 : -1) * (.6 + .6 * random()), .6, 3, id * 64 + step, p, 0, 30 + 70 * random())
      }
      x = nx
      y = ny
      if (trunk && y < PIA + 90) break
    }
    cell.reach = Math.max(cell.reach, p)
    const spread = trunk ? 1 + .4 * random() : .5 + .3 * random()
    const turn = (random() < .5 ? 1 : -1) * spread
    if (trunk && step < steps) {
      // The trunk opens into a tuft of three under the pia; the three still obey Rall's rule.
      const a = .26 + .12 * random()
      const b = .26 + .12 * random()
      const shares = [a, 1 - a - b, b]
      cell.forks.push([width, ...shares.map((part) => rall(width, part))])
      shares.forEach((part, index) => grow(x, y, heading + (index - 1) * (.55 + .3 * random()), rall(width, part), 0, id * 4 + index + 1, p, index === 1 ? main : 0, 0))
      return
    }
    // A trunk whose oblique is finer than the law resolves runs on as if the oblique were there.
    if (!forks && trunk) return grow(x, y, heading + turn * (1 - share), first, 0, id * 2 + 1, p, main, 0)
    if (!forks) return
    if (!axon) cell.forks.push([end, first, second])
    const next = kind > 2 ? 4 : kind
    grow(x, y, heading + turn * (1 - share), first, next, id * 2 + 1, p, main, length * .6)
    grow(x, y, heading - turn * share, second, next, id * 2 + 2, p, 0, length * .6)
  }

  spec.stems.forEach(([degrees, size, kind], stem) => {
    const angle = degrees * Math.PI / 180
    // The apical trunk leaves from the apex of the pyramid, every other process from inside the soma.
    const start = spec.r * (kind ? .8 : 2.2)
    grow(spec.x + Math.cos(angle) * start, spec.y + Math.sin(angle) * start, angle, kind > 1 ? .8 : size, kind, stem + 1, 0, kind === 1 && size < heavy ? 0 : 2, kind > 1 ? size : 0)
  })
  return cell
}

/**
 * Silver chromate thrown down where the reaction runs too long: a crust on the surfaces of the block, the pia
 * and the two cut edges down to the white matter. Needles are rooted in it a px or so apart and point in,
 * within 40° of the surface's normal; most are short, packed into a ragged skin, and a few run long. The crust
 * deepens and fails slowly along the surface. Five numbers a needle: centre, angle, length and width.
 */
function growCrystals() {
  const random = seeded(1873)
  const crystals: number[] = []
  // Every letter and soma, where the slide sets it and where its figure does: no needle comes within 24 px.
  const clear = specs.flatMap((spec, index) => [FIGURES[CORE], FIGURES[index]].flatMap(({ s, x, y }) => [[s * spec.letter.x + x, s * spec.letter.y + y], [s * spec.x + x, s * spec.y + y]]))
  const side = WHITE - 30 - PIA
  const across = SURFACE.width - 2 * EDGE
  // Up the left edge, across the pia and down the right edge, `along` the surface; on the pia `run` runs
  // from 0 to `across`. The crust thins out toward the white matter at both ends.
  for (let along = 0; along < 2 * side + across; along += 1.1) {
    const run = along - side
    const normal = Math.PI / 4 * (Math.sign(run) + Math.sign(run - across) + 2)
    const depth = Math.min(1, along / 60, (side + across - run) / 60, .2 + .7 * Math.sin(along / 37 + 1.3) + .35 * Math.sin(along / 11))
    const angle = normal + (random() - .5) * 1.4
    const reach = (3 + 26 * random() ** 4) * depth
    const sink = random() * 3 * depth
    const dx = Math.cos(angle) * reach / 2
    const dy = Math.sin(angle) * reach / 2
    const x = Math.min(across, Math.max(0, run)) + EDGE + dx + Math.cos(normal) * sink
    const y = Math.max(0, -run, run - across) + PIA + dy + Math.sin(normal) * sink
    if (depth > 0 && clear.every(([cx, cy]) => Math.hypot(x - cx, y - cy) > 24 && Math.hypot(x + dx - cx, y + dy - cy) > 24)) crystals.push(x, y, angle, reach, 1 + .6 * random())
  }
  return crystals
}

export function createTissue(arbor = 65): Tissue {
  return { cells: specs.map((spec, index) => growCell(spec, index, arbor)), crystals: growCrystals(), arbor, idle: 2, heldUntil: 0, black: CORE }
}

/** Grows every cell again at a new Arborisation, keeping where the reaction and the impulses stand. */
export function regrow(tissue: Tissue, arbor: number) {
  if (tissue.arbor === arbor) return
  tissue.arbor = arbor
  tissue.cells = tissue.cells.map((old, index) => {
    const cell = growCell(old.spec, index, arbor)
    cell.front = old.front >= old.reach ? cell.reach + FADE : Math.min(old.front, cell.reach + FADE)
    cell.extent = old.extent
    cell.phase = old.phase
    cell.march = old.march
    cell.lens = old.lens
    return cell
  })
}

/** The isochrone interval, in pixels of process: the distance an impulse covers in ISOCHRONE_S. */
export function interval(velocity: number) {
  return 30 + velocity * .9
}

/** Which cell the silver has taken whole: the selected module, or the Agent Core. */
function blackOf(inputs: TissueInputs) {
  return inputs.selected >= 0 ? inputs.selected : CORE
}

function targets(tissue: Tissue, cell: Cell, index: number, inputs: TissueInputs, settled?: boolean) {
  // At rest the module cells hold the silver Impregnation lets in. Once one is taken whole, every other
  // cell gives its silver back entirely: one cell on bare ground. The latent silver comes back only once
  // the cell that was magnified has given all of its silver back, so no cell is ever drawn at two scales.
  const extent = inputs.selected < 0 && index !== CORE && !tissue.cells.some((other) => other.lens) ? cell.reach * (inputs.impregnation / 100) ** 1.3 : 0
  // The silver moves: the cell that held it gives it back into its soma before the next takes it up from its own.
  const waits = !settled && tissue.cells.some((other) => other !== cell && other.front > FADE)
  return { front: index === blackOf(inputs) && !waits ? cell.reach + FADE : -FADE, extent }
}

/** Impulses a cell holds in reserve: no more than a spike sends. */
const BACKLOG = 3

/** Adds impulses to a cell, keeping its arrows bound to end on an isochrone. */
function charge(cell: Cell, count: number) {
  cell.march = Math.min(cell.march + count, cell.march % 1 + BACKLOG)
}

/** Sends one impulse through the cell the silver has taken: every arrow moves on by one isochrone. */
export function fire(tissue: Tissue, now: number, count = 1) {
  charge(tissue.cells[tissue.black], count)
  tissue.heldUntil = now + HOLD_MS
}

/** Advances the reaction and the impulses. Returns whether anything on the slide moved. */
export function stepTissue(tissue: Tissue, inputs: TissueInputs, seconds: number) {
  tissue.black = blackOf(inputs)
  const spacing = interval(inputs.velocity)
  // An impulse covers an isochrone in ISOCHRONE_S, or faster while a track drives the cell faster than that.
  const rate = Math.max(1 / ISOCHRONE_S, inputs.firing)
  let moved = false
  tissue.cells.forEach((cell, index) => {
    // A cell that has given its silver back carries no impulse.
    if (index !== tissue.black) cell.march = cell.phase = 0
    // The cell taking the silver is drawn at its magnification from the first frame, and the latent silver
    // it held at home goes at once; a cell giving the silver back keeps its scale until the last grain has gone.
    if (index === inputs.selected) {
      if (!cell.lens) cell.extent = 0
      cell.lens = true
    } else if (cell.front <= -FADE) cell.lens = false
    const goal = targets(tissue, cell, index, inputs)
    moved ||= cell.march > 0 || cell.front !== goal.front || cell.extent !== goal.extent
    // Silver given back goes from the tips inward, faster than it is taken up.
    const reaction = REACTION * seconds
    cell.front += Math.max(-reaction * 2, Math.min(reaction, goal.front - cell.front))
    cell.extent += Math.max(-reaction, Math.min(reaction, goal.extent - cell.extent))
    if (cell.march > 0) {
      // A faster conduction velocity sets the isochrones farther apart, so it moves the arrows faster.
      const travel = Math.min(cell.march, seconds * rate)
      cell.march -= travel
      cell.phase = (cell.phase + travel * spacing) % spacing
      if (cell.march < 1e-6) cell.march = cell.phase = 0
    }
  })
  // The cell fires on its own now and then, at its rate while a track plays, and fast under load.
  tissue.idle -= seconds
  if (tissue.idle <= 0) {
    charge(tissue.cells[tissue.black], 1)
    tissue.idle = inputs.firing ? 1 / inputs.firing : inputs.stress ? .7 : 3.2
    moved = true
  }
  return moved
}

/** The settled frame. An impulse fired within the hold is shown half way to the next isochrone. */
export function settleTissue(tissue: Tissue, inputs: TissueInputs, now: number) {
  tissue.black = blackOf(inputs)
  const held = now < tissue.heldUntil
  tissue.cells.forEach((cell, index) => { cell.lens = index === inputs.selected })
  tissue.cells.forEach((cell, index) => {
    const goal = targets(tissue, cell, index, inputs, true)
    cell.front = goal.front
    cell.extent = goal.extent
    cell.march = 0
    cell.phase = held && index === tissue.black ? interval(inputs.velocity) / 2 : 0
  })
}

/**
 * Whether the slide holds only the silver its view settles on: no other cell's, at any scale, and at a tool
 * no latent silver. Until it does, no letter and no legend is set, so no word ever lies over silver.
 */
export function cleared(tissue: Tissue) {
  return tissue.cells.every((cell, index) => index === tissue.black || cell.front <= -FADE && (tissue.black === CORE || !cell.extent))
}

/**
 * The silver at path distance `p`: 1, LATENT or 0, never a tone between. Silver chromate is a precipitate,
 * so within FADE of the front a grain of the process (0 to 1, from the renderer) is black or bare: the
 * nearer the front has come, the more of them are black. Where the silver has only touched the cell it is
 * one latent density. The soma, at grain .5, is black once the front is FADE / 2 past it.
 */
export function silver(cell: Cell, p: number, grain = .5) {
  return (cell.front - p) / FADE > grain ? 1 : p < cell.extent ? LATENT : 0
}

/** Where a cell is drawn: x' = s x0 + x, y' = s y0 + y. */
export type Figure = { s: number; x: number; y: number }

/**
 * The floor of each module's figure in its tool view: its legend is set 24 px below it. Every process of
 * the magnified cell stops above it.
 */
export const FLOOR = [578, 606, 446, 632]

/**
 * Each module's figure in its tool view, drawn alone at its own magnification as Ramón y Cajal drew a single
 * cell: the arbor it has at Arborisation 65, scaled by 1.3 to 1.7 to fill the field 15 px inside the pia and
 * its floor, and centred on the slide. The core, and any cell at home, is drawn as grown. Measured once from
 * the law and kept here; a unit test measures every figure again from its arbor. The magnification does not
 * change with Arborisation, so a finer setting still never moves a branch.
 */
const FIGURES: readonly Figure[] = [
  { s: 1.496, x: -35.4, y: -24.7 },
  { s: 1.641, x: -208.2, y: -36.9 },
  { s: 1.7, x: -16.4, y: -321.3 },
  { s: 1.491, x: -155.3, y: -26.8 },
  { s: 1, x: 0, y: 0 },
]

export function figure(index: number): Figure {
  return FIGURES[index]
}

/** A stable number from 0 to 1 for the branch that starts at x, y: it keeps its value at any Arborisation. */
export function hash(x: number, y: number) {
  const h = Math.sin(x * 12.99 + y * 78.23) * 4e4
  return h - Math.floor(h)
}

const figured = new WeakMap<Cell, Cell>()

/**
 * The arbor a magnified cell is drawn with: the same cell grown again by the same law, cut where it leaves
 * the field of its figure, so nothing beyond a cut is drawn and no branch moves.
 */
export function framed(cell: Cell, index: number, arbor: number) {
  return figured.get(cell) ?? figured.set(cell, growCell(cell.spec, index, arbor, figure(index))).get(cell)!
}

/**
 * The arrows of dynamic polarisation on a cell's main tracks: one per isochrone, pointing from the
 * dendrites toward the soma and from the soma out along the axon. Four numbers each: point and direction.
 */
export function arrows(cell: Cell, spacing: number, pieces = cell.pieces) {
  const out: number[] = []
  for (let index = 0; index < pieces.length; index += 7) {
    const flag = pieces[index + 6]
    const p = pieces[index + 5]
    if (!(flag & 2) || p < 22 || silver(cell, p) < 1) continue
    const axon = flag & 1
    // Isochrones fixed in the tissue, shifted by the impulse: toward the soma on a dendrite, away on an axon.
    const shift = axon ? -cell.phase : cell.phase
    if (Math.floor((p + shift) / spacing) === Math.floor((p - STEP + shift) / spacing)) continue
    // No arrow stands within 12 px of where its process ends or is cut.
    let on = index
    while (on < index + 28 && pieces[on + 7] === pieces[on + 2] && pieces[on + 8] === pieces[on + 3]) on += 7
    if (on < index + 28) continue
    const [ax, ay, bx, by] = pieces.slice(index, index + 4)
    const length = Math.hypot(bx - ax, by - ay) || 1
    const sign = axon ? 1 : -1
    // Where two tracks run close, one arrow stands for both.
    if (out.some((_, at) => at % 4 === 0 && Math.hypot(out[at] - bx, out[at + 1] - by) < 18)) continue
    out.push(bx, by, sign * (bx - ax) / length, sign * (by - ay) / length)
  }
  return out
}
