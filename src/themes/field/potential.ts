export type Vec = { x: number; y: number }

export const SURFACE = { width: 377, height: 836 } as const
/** The singularity: the deepest place on the sheet. */
export const CORE: Vec = { x: 214, y: 318 }
/** Where the viewer lands: the camera that falls into the well brings the singularity here. */
export const WORKSPACE: Vec = { x: 188.5, y: 437 }
/** Shore of the singularity's floor: every well is level below it. */
export const HORIZON = 76
/** Radius of the floor on screen once the viewer has fallen to it. */
export const RIM = 150
/** The four modules on one fall line, in the order of the descent: Console lowest, Media highest. */
export const BODY_HOMES: readonly Vec[] = [{ x: 158, y: 456 }, { x: 137, y: 508 }, { x: 107, y: 583 }, { x: 66, y: 684 }]
/** Where each name is set: the point of the ground its line passes through. */
export const NAME_ANCHORS: readonly Vec[] = [{ x: 190, y: 470 }, { x: 110, y: 500 }, { x: 142, y: 604 }, { x: 38, y: 636 }]

const BODY_MASS = [.033, .04, .048, .055]
const BODY_SOFTENING = 11
/** No body may dig deeper than this, whatever its charge or the stress on it: the singularity stays the deepest place. */
const DEEPEST = .9
/** A dragged crater stops this far from the singularity: nearer, the clamp would take all its mass, and the floor its name. */
const WALL = HORIZON / DEEPEST + 2 * BODY_SOFTENING
const PROBE_MASS = .03
const PROBE_SOFTENING = 7
/** The probe is a finger on a rubber sheet: its dent has a rim this many px out, and the ground beyond it does not feel it. */
const PROBE_REACH = 40
export const CELL = 2
export const COLS = Math.ceil(SURFACE.width / CELL) + 1
export const ROWS = Math.ceil(SURFACE.height / CELL) + 1
const FIELD_EXTENT = 560
/** Intermediate contours closer than this many px to the next are left out, as a cartographer drops them on a cliff. */
const MIN_GAP = 2.6
const MAX_LEVELS_PER_CELL = 6
/** The shore's level: just above the floor, so the floor's own grid points, at exactly 1, are under it. */
const SHORE_LEVEL = 1 - 1e-4
/** The most any extreme of the controls has drawn is 16,063 minor segments (Gravity Warp 100, 48 levels, stress). */
const SEGMENT_CAPACITY = 24000
const GRAIN_COUNT = 14
/** Where a swallowed grain is set down again: just beyond the funnel's walls, where it can be seen to fall. */
const RESPAWN = 340
const RIPPLE_LIFE = 1.5
const RIPPLE_SPEED = 430
const RIPPLE_WIDTH = 58
const RIPPLE_WAVELENGTH = 44
/** How far a name line runs each way from its anchor, in px of arc. */
export const NAME_REACH = 80

type Body = { home: Vec; x: number; y: number; vx: number; vy: number; charge: number; mass: number }
/** A grain spiralling down a well, and the TRAIL points it passed through. */
type Grain = { x: number; y: number; seed: Vec & { angle: number }; angle: number; trail: Float32Array }
type Ripple = { age: number; gain: number }
/** Contour segments as x1 y1 x2 y2 quadruples. `dropped` counts segments the last pass could not store. */
type Segments = { data: Float32Array; count: number; dropped: number }

export type FieldState = {
  bodies: Body[]
  /** Where the singularity is on screen, and how near the viewer has fallen to it. */
  core: Vec
  zoom: number
  pointer: Vec
  presence: number
  pointerInside: boolean
  hover: number
  drag: number
  dragTarget: Vec
  selected: number
  open: number
  openVelocity: number
  levels: number
  probeMass: number
  /** What the ground was last sampled from, and a count of the samplings: the painter redraws the relief only when it moves. */
  sampled: string
  version: number
  /** Every how many grid points the ground was last sampled: each one at rest, every other one while the camera falls or climbs. */
  stride: number
  /** The probe the ground was last pressed by, and the cells that pressing changed: [column, row, column, row], or null for all. */
  probed: string
  dirty: number[] | null
  ripples: Ripple[]
  grains: Grain[]
  /** Depth of the ground on the CELL grid: 0 is the plain at infinity, 1 the shore. Above 1 is under the level floor. */
  depth: Float32Array
  major: Segments
  minor: Segments
  shore: Segments
  /** For major, minor and shore: the count before each row of cells, and after the last, as the last pass left them. */
  starts: Int32Array[]
  /** For each module, the level between two contours through its name's anchor, as a point every px of arc. */
  names: Float32Array[]
  /** Every module's x, y and mass, to the bit, when the names were last traced or kept. */
  traced: string
  /** The probe then, as x, y and mass. */
  pressing: number[]
  /** For each name, the box round every point its last tracing read the ground at: left, top, right, bottom. */
  reached: Float64Array[]
}

export type FieldInputs = {
  warp: number
  levels: number
  drift: number
  stress: boolean
  selected: number
}

// Mulberry32: a deterministic generator keeps the static gallery frame identical between renders.
function seeded(seed: number) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

const segments = (size: number): Segments => ({ data: new Float32Array(size), count: 0, dropped: 0 })

export function createField(): FieldState {
  const random = seeded(3000)
  return {
    bodies: BODY_HOMES.map((home) => ({ home, x: home.x, y: home.y, vx: 0, vy: 0, charge: 0, mass: 0 })),
    core: { ...CORE },
    zoom: 1,
    pointer: { ...CORE },
    presence: 0,
    pointerInside: false,
    hover: -1,
    drag: -1,
    dragTarget: { ...CORE },
    selected: -1,
    open: 0,
    openVelocity: 0,
    levels: 0,
    probeMass: 0,
    sampled: '',
    version: 0,
    stride: 1,
    probed: '',
    dirty: null,
    ripples: [],
    grains: Array.from({ length: GRAIN_COUNT }, () => {
      const angle = random() * Math.PI * 2
      const reach = HORIZON + 24 + (RESPAWN - HORIZON - 24) * random()
      const seed = { x: CORE.x + Math.cos(angle) * reach, y: CORE.y + Math.sin(angle) * reach, angle }
      return { ...seed, seed, trail: new Float32Array(TRAIL * 2) }
    }),
    depth: new Float32Array(COLS * ROWS),
    major: segments(SEGMENT_CAPACITY * 4),
    minor: segments(SEGMENT_CAPACITY * 4),
    shore: segments(SEGMENT_CAPACITY),
    starts: [0, 1, 2].map(() => new Int32Array(ROWS)),
    names: NAME_ANCHORS.map(() => new Float32Array((NAME_REACH * 2 + 1) * 2)),
    traced: '',
    pressing: [0, 0, 0],
    reached: NAME_ANCHORS.map(() => new Float64Array(4)),
  }
}

export function emitRipple(state: FieldState, gain: number) {
  state.ripples.push({ age: 0, gain })
}

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
export const smooth = (value: number) => value * value * (3 - 2 * value)

/** Radius of the level floor on screen: the shore at rest, the floor the tool stands on once fallen in. */
export function shoreRadius(state: FieldState) {
  return HORIZON * state.zoom
}

/** A point of the ground on screen. The ground itself never moves when the viewer falls; the camera does. */
export function toScreen(state: FieldState, x: number, y: number): Vec {
  return { x: state.core.x + (x - CORE.x) * state.zoom, y: state.core.y + (y - CORE.y) * state.zoom }
}

function loadMasses(state: FieldState, inputs: FieldInputs, time: number) {
  const settle = (1 - clamp01(state.open)) ** 2
  const throb = inputs.stress ? 1.32 * (1 + .16 * Math.sin(time * .0132)) : 1
  state.bodies.forEach((body, index) => {
    body.mass = BODY_MASS[index] * inputs.warp * throb * (1 + .9 * body.charge) * settle
  })
  // No module digs below DEEPEST, whatever its charge or the stress on it: the singularity stays the deepest place.
  for (const body of state.bodies) body.mass = Math.max(0, body.mass - Math.max(0, HORIZON / equivalentRadius(state, body.x, body.y) - DEEPEST) / HORIZON * BODY_SOFTENING)
  state.probeMass = PROBE_MASS * inputs.warp * state.presence * settle
}

/**
 * Equivalent radius U = 1 / Φ at a point of the ground: the distance at which the bare singularity
 * alone would produce the same potential. With every other mass at zero U is the plain distance to the
 * core, so every level of the ground is a circle; added mass can only pull those circles inward.
 */
export function equivalentRadius(state: FieldState, x: number, y: number) {
  let phi = 1 / Math.max(1, Math.hypot(x - CORE.x, y - CORE.y))
  for (const body of state.bodies) {
    if (body.mass) phi += body.mass / Math.sqrt((x - body.x) ** 2 + (y - body.y) ** 2 + BODY_SOFTENING ** 2)
  }
  return 1 / (phi + pressed(state, x, y))
}

/** Depth of the ground under a point on screen: the potential scaled so that the shore is 1 and the plain at infinity 0. */
export function depthAt(state: FieldState, x: number, y: number) {
  return HORIZON / Math.max(HORIZON, equivalentRadius(state, CORE.x + (x - state.core.x) / state.zoom, CORE.y + (y - state.core.y) / state.zoom))
}

const gradient = { u: 0, x: 0, y: 0 }
function equivalentGradient(state: FieldState, x: number, y: number) {
  const dx = x - CORE.x
  const dy = y - CORE.y
  const distance = Math.max(1, Math.hypot(dx, dy))
  let phi = 1 / distance
  let gx = -dx / distance ** 3
  let gy = -dy / distance ** 3
  for (const { mass, x: sx, y: sy } of state.bodies) {
    if (!mass) continue
    const square = (x - sx) ** 2 + (y - sy) ** 2 + BODY_SOFTENING ** 2
    const root = Math.sqrt(square)
    phi += mass / root
    gx -= mass * (x - sx) / (square * root)
    gy -= mass * (y - sy) / (square * root)
  }
  const reach = 1 - ((x - state.pointer.x) ** 2 + (y - state.pointer.y) ** 2) / PROBE_REACH ** 2
  if (state.probeMass && reach > 0) {
    phi += state.probeMass / PROBE_SOFTENING * reach * reach
    gx -= 4 * state.probeMass / PROBE_SOFTENING * reach * (x - state.pointer.x) / PROBE_REACH ** 2
    gy -= 4 * state.probeMass / PROBE_SOFTENING * reach * (y - state.pointer.y) / PROBE_REACH ** 2
  }
  gradient.u = 1 / phi
  gradient.x = -gx / (phi * phi)
  gradient.y = -gy / (phi * phi)
  return gradient
}

/** The probe's own potential at a point: a smooth dent PROBE_SOFTENING deep in the bare singularity's measure, nothing past PROBE_REACH. */
function pressed(state: FieldState, x: number, y: number) {
  const reach = 1 - ((x - state.pointer.x) ** 2 + (y - state.pointer.y) ** 2) / PROBE_REACH ** 2
  return reach > 0 ? state.probeMass / PROBE_SOFTENING * reach * reach : 0
}

/**
 * Samples the ground in a box of grid points, every `stride`th of them. A probe that moved alone asks only for the box
 * round where it was and where it is: everything there is summed again, the same way as a whole sampling sums it.
 */
function sampleDepth(state: FieldState, [first, top, last, bottom]: number[]) {
  const { depth, ripples, core, zoom, stride } = state
  for (let row = top; row <= bottom; row += stride) {
    const y = CORE.y + (row * CELL - core.y) / zoom
    for (let column = first, index = row * COLS + first; column <= last; column += stride, index += stride) {
      const x = CORE.x + (column * CELL - core.x) / zoom
      let u = equivalentRadius(state, x, y)
      if (ripples.length) {
        const distance = Math.hypot(x - CORE.x, y - CORE.y)
        for (const ripple of ripples) {
          const offset = distance - ripple.age * RIPPLE_SPEED
          u += ripple.gain * (1 - ripple.age / RIPPLE_LIFE) * Math.sin(offset * (Math.PI * 2 / RIPPLE_WAVELENGTH)) * Math.exp(-((offset / RIPPLE_WIDTH) ** 2))
        }
      }
      // A ripple's trough can carry the ground near the singularity past any depth: it is floor, as deep as can be.
      depth[index] = u > 0 ? HORIZON / u : 1e9
    }
  }
}

function push(segments: Segments, x1: number, y1: number, x2: number, y2: number) {
  // A full buffer keeps what it has and counts the rest, so a truncated field is measurable, not silent.
  if (segments.count * 4 >= segments.data.length) {
    segments.dropped++
    return
  }
  const offset = segments.count++ * 4
  segments.data[offset] = x1
  segments.data[offset + 1] = y1
  segments.data[offset + 2] = x2
  segments.data[offset + 3] = y2
}

/** Spacing of the contour levels in depth: `levels` steps from the shore out to the edge of the field. */
export function interval(state: FieldState) {
  return (1 - HORIZON / FIELD_EXTENT) / state.levels
}

/**
 * Marching squares over the depth for the levels 1 − k · interval, k = 0 … levels. Level 0 is the
 * shore and every fifth is an index contour; an intermediate one stops where, round the bare
 * singularity, it would come nearer than MIN_GAP to the next, so a cliff shows its index contours and no black band.
 * After a probe that moved alone (`dirty`, at rest) only the rows of cells with a corner in its box are marched again:
 * they are set back between the rows before them and the rows after, so every set holds what a whole pass would, in
 * the same order.
 */
function contour(state: FieldState, dirty: number[] | null) {
  // A probe off the sheet has a box that holds no grid point: no depth moved, so neither did a contour.
  if (dirty && (dirty[0] > dirty[2] || dirty[1] > dirty[3])) return
  const { depth, major, minor, shore, stride, starts } = state
  const sets = [major, minor, shore]
  const step = interval(state)
  // Round a bare singularity the gap between levels near depth d is step · shore / d²: below this depth it is under MIN_GAP.
  const steepest = Math.sqrt(step * shoreRadius(state) / MIN_GAP)
  // A pass that had to drop segments is followed by a whole one: what it dropped is not there to set back.
  const box = sets.some((set) => set.dropped) ? null : dirty
  const [from, to] = box ? [Math.max(0, box[1] - 1), Math.min(ROWS - 2, box[3])] : [0, ROWS]
  const after = sets.map((set, at) => set.data.slice(box ? starts[at][to + 1] * 4 : 0, box ? set.count * 4 : 0))
  sets.forEach((set, at) => [set.count, set.dropped] = [box ? starts[at][from] : 0, 0])
  // Each cell spans `stride` grid points; at a stride of 2 the last column is left out, under the sheet's masked edge.
  const size = CELL * stride
  for (let row = from; row + stride < ROWS && row <= to; row += stride) {
    sets.forEach((set, at) => starts[at][row] = set.count)
    const top = row * CELL
    for (let column = 0; column + stride < COLS; column += stride) {
      const index = row * COLS + column
      const a = depth[index]
      const b = depth[index + stride]
      const c = depth[index + COLS * stride + stride]
      const d = depth[index + COLS * stride]
      // The shore is drawn a ten-thousandth up from the floor: a cell whose highest corner is above it holds it.
      const deepest = Math.max(a, b, c, d)
      const first = deepest > SHORE_LEVEL ? 0 : Math.max(1, Math.ceil((1 - deepest) / step - 1e-4))
      let last = Math.min(state.levels, Math.floor((1 - Math.min(a, b, c, d)) / step))
      // A cell holding more levels than it can show is a cliff: it keeps the shore, if it holds it, and nothing else, so
      // the shore stays closed for the floor to be filled from (`last = first` is 0 then, so the cell is kept with ring 0
      // alone; otherwise it is skipped). A cell `stride` points wide holds as many levels per px as one a point wide.
      if (last < first || last - first >= MAX_LEVELS_PER_CELL * stride && (last = first)) continue
      const left = column * CELL
      for (let ring = first; ring <= last; ring++) {
        const target = ring ? ring % 5 ? minor : major : shore
        const level = ring ? 1 - ring * step : SHORE_LEVEL
        if (target === minor && level > steepest) continue
        const mask = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)
        if (mask === 0 || mask === 15) continue
        const topX = left + size * (level - a) / (b - a)
        const bottomX = left + size * (level - d) / (c - d)
        const leftY = top + size * (level - a) / (d - a)
        const rightY = top + size * (level - b) / (c - b)
        const right = left + size
        const bottom = top + size
        switch (mask) {
          case 1: case 14: push(target, left, leftY, bottomX, bottom); break
          case 2: case 13: push(target, bottomX, bottom, right, rightY); break
          case 3: case 12: push(target, left, leftY, right, rightY); break
          case 4: case 11: push(target, topX, top, right, rightY); break
          case 6: case 9: push(target, topX, top, bottomX, bottom); break
          case 7: case 8: push(target, left, leftY, topX, top); break
          default: {
            // Saddle: the cell centre decides which pair of corners the level separates.
            const joined = (a + b + c + d) / 4 > level === (mask === 5)
            if (joined) {
              push(target, left, leftY, topX, top)
              push(target, bottomX, bottom, right, rightY)
            } else {
              push(target, left, leftY, bottomX, bottom)
              push(target, topX, top, right, rightY)
            }
          }
        }
      }
    }
  }
  for (const [at, set] of sets.entries()) {
    const shift = set.count - starts[at][box ? to + 1 : ROWS - 1]
    // The rows after the box would not fit after it: what a whole pass would drop is counted by a whole pass.
    if (set.count * 4 + after[at].length > set.data.length) return contour(state, null)
    set.data.set(after[at], set.count * 4)
    set.count += after[at].length / 4
    for (let row = box ? to + 1 : ROWS - 1; row < ROWS; row++) starts[at][row] += shift
  }
}

/**
 * A name's line: the level halfway between the two contours on either side of its anchor, traced NAME_REACH
 * px of arc each way, reading left to right. A contour never crosses it, so a name set on it is never threaded
 * by a line; as the ground deepens or flattens, the name bends with it.
 */
function traceName(state: FieldState, anchor: Vec, line: Float32Array, reached: Float64Array) {
  const step = interval(state)
  reached.set([Infinity, Infinity, -Infinity, -Infinity])
  // Depth and its gradient on the ground at rest: names are only drawn before the viewer falls. `reached` keeps the box
  // round every point read.
  const at = (x: number, y: number) => {
    reached[0] = Math.min(reached[0], x)
    reached[1] = Math.min(reached[1], y)
    reached[2] = Math.max(reached[2], x)
    reached[3] = Math.max(reached[3], y)
    const field = equivalentGradient(state, x, y)
    const scale = -HORIZON / (field.u * field.u)
    return [HORIZON / field.u, field.x * scale, field.y * scale]
  }
  // Never on the floor, nor on the shore's own band: a name is at least a tenth of the well's depth up its wall.
  const level = 1 - (Math.max(Math.floor((1 - at(anchor.x, anchor.y)[0]) / step), Math.ceil(.1 / step - .5)) + .5) * step
  const settle = (x: number, y: number) => {
    for (let pass = 0; pass < 3; pass++) {
      const [depth, gx, gy] = at(x, y)
      const pull = (level - depth) / (gx * gx + gy * gy || 1)
      x += gx * pull
      y += gy * pull
    }
    return [x, y]
  }
  const [x0, y0] = settle(anchor.x, anchor.y)
  for (const way of [1, -1]) {
    let [x, y] = [x0, y0]
    let [tx, ty] = [way, -.6 * way]
    for (let point = 0; point <= NAME_REACH; point++) {
      const offset = (NAME_REACH + way * point) * 2
      line[offset] = x
      line[offset + 1] = y
      const [, gx, gy] = at(x, y)
      const length = Math.hypot(gx, gy) || 1
      // Along the level, the way the line was already going: the first step reads left to right.
      const turn = -gy * tx + gx * ty < 0 ? -1 : 1;
      [tx, ty] = [-gy / length * turn, gx / length * turn];
      [x, y] = settle(x + tx, y + ty)
    }
  }
}

/** The pitch of a grain's spiral: how far its path turns from the level toward the fall line. */
const PITCH = .3
const TRAIL = 13
/** Seconds of travel between the points of a trail: a still frame is an exposure of about half a second. */
const EXPOSURE = .1

/** Velocity of a free grain at a point: round the level at PITCH toward the fall line, faster the deeper. */
function flow(state: FieldState, x: number, y: number, drift: number) {
  const field = equivalentGradient(state, x, y)
  const speed = drift * (24 + 110 * HORIZON / field.u) / (Math.hypot(field.x, field.y) || 1)
  return [(-field.y * Math.cos(PITCH) - field.x * Math.sin(PITCH)) * speed, (field.x * Math.cos(PITCH) - field.y * Math.sin(PITCH)) * speed, field.u]
}

/**
 * Grains roll round the wells and spiral down into them, faster the deeper they are: coins in a
 * funnel. One that reaches the shore, or the floor of a module's well, is swallowed and set down
 * again at the edge of the field.
 * Each carries the path it came along, traced back through the field, so a still frame shows how
 * far it travels. Orbit Drift is their speed; at 0 every grain is at rest and has no trail.
 */
function stepGrains(state: FieldState, drift: number, seconds: number) {
  for (const grain of state.grains) {
    const here = flow(state, grain.x, grain.y, drift)
    let [vx, vy] = here
    // A grain that would climb has reached the floor of a well: the well swallows it.
    if (seconds && (here[2] < HORIZON + 2 || flow(state, grain.x + vx * seconds, grain.y + vy * seconds, drift)[2] > here[2])) {
      grain.angle += 2.4
      grain.x = CORE.x + Math.cos(grain.angle) * RESPAWN
      grain.y = CORE.y + Math.sin(grain.angle) * RESPAWN;
      [vx, vy] = flow(state, grain.x, grain.y, drift)
    }
    grain.x += vx * seconds
    grain.y += vy * seconds
    let { x, y } = grain
    for (let point = 0; point < TRAIL * 2; point += 2) {
      grain.trail[point] = x
      grain.trail[point + 1] = y;
      [vx, vy] = flow(state, x, y, drift)
      x -= vx * EXPOSURE
      y -= vy * EXPOSURE
    }
  }
}

function stepBodies(state: FieldState, inputs: FieldInputs, seconds: number) {
  const { bodies } = state
  const excite = 1 - Math.exp(-seconds / .11)
  bodies.forEach((body, index) => {
    const excited = state.selected < 0 && (index === state.drag || index === state.hover)
    body.charge += ((excited ? 1 : 0) - body.charge) * excite
  })
  bodies.forEach((body, index) => {
    const dragged = index === state.drag
    let target = dragged ? state.dragTarget : index === state.selected ? CORE : body.home
    const reach = Math.hypot(target.x - CORE.x, target.y - CORE.y)
    if (dragged && reach < WALL) {
      // Dragged at the funnel, a crater stops on its wall, on the line from the singularity to the finger.
      const [dx, dy] = reach ? [target.x - CORE.x, target.y - CORE.y] : [body.x - CORE.x, body.y - CORE.y]
      const out = WALL / Math.hypot(dx, dy)
      target = { x: CORE.x + dx * out, y: CORE.y + dy * out }
    }
    const stiffness = dragged ? 320 : 118
    const damping = dragged ? 27 : 13.5
    let ax = stiffness * (target.x - body.x) - damping * body.vx
    let ay = stiffness * (target.y - body.y) - damping * body.vy
    if (!dragged && state.selected < 0) {
      bodies.forEach((other, otherIndex) => {
        if (otherIndex === index || !other.charge) return
        const dx = body.x - other.x
        const dy = body.y - other.y
        const distance = Math.hypot(dx, dy) || 1
        const range = 90 + 90 * other.charge
        if (distance >= range) return
        const force = 9600 * inputs.warp * other.charge * (1 - distance / range) ** 2
        ax += dx / distance * force
        ay += dy / distance * force
      })
    }
    body.vx += ax * seconds
    body.vy += ay * seconds
    body.x += body.vx * seconds
    body.y += body.vy * seconds
  })
}

/** The camera falls with the opening: toward the singularity, which comes to rest at WORKSPACE with its shore at RIM. */
function placeCamera(state: FieldState) {
  const travel = smooth(clamp01(state.open))
  state.core.x = CORE.x + (WORKSPACE.x - CORE.x) * travel
  state.core.y = CORE.y + (WORKSPACE.y - CORE.y) * travel
  state.zoom = 1 + (RIM / HORIZON - 1) * travel
}

function select(state: FieldState, inputs: FieldInputs, animate: boolean) {
  if (inputs.selected === state.selected) return
  if (inputs.selected < 0 && animate) {
    // Climbing out: every body comes back up out of the floor and springs home.
    for (const body of state.bodies) {
      body.x = CORE.x
      body.y = CORE.y
      body.vx = 0
      body.vy = 0
    }
  }
  state.selected = inputs.selected
}

/**
 * Samples and contours the ground again only when something that shapes it has moved by a hundredth
 * of a pixel: an idle plain with grains rolling over it costs the grains alone.
 */
function resample(state: FieldState, always: unknown) {
  // A body with no mass shapes nothing but its name, and names are only set before the viewer falls.
  const shape = [state.open * 1e3, state.levels, ...state.ripples.map((ripple) => ripple.age), ...state.bodies.flatMap((body) => body.mass || state.open < .2 ? [body.x, body.y, body.mass * 1e4] : [0])]
    .map((value) => value.toFixed(2)).join()
  const probe = [state.probeMass * 1e4, state.pointer.x, state.pointer.y].map((value) => value.toFixed(2)).join()
  if (!always && shape === state.sampled && (probe === state.probed || !state.probeMass && !+state.probed.split(',')[0])) {
    state.probed = probe
    return
  }
  // Only the probe moved: the ground changes inside its reach, where it was and where it is, and nowhere else.
  const [mass, ...was] = state.probed.split(',').map(Number)
  const near = state.zoom * PROBE_REACH + CELL
  const is = [state.pointer.x, state.pointer.y]
  // Each side of the box round where the probe was, if it pressed, and where it is: left, top, right, bottom.
  state.dirty = always || shape !== state.sampled ? null : [0, 1, 0, 1].map((axis, side) => {
    const ends = [mass ? was[axis] : is[axis], is[axis]]
    return side < 2 ? Math.max(0, Math.floor((Math.min(...ends) - near) / CELL)) : Math.min((axis ? ROWS : COLS) - 1, Math.ceil((Math.max(...ends) + near) / CELL))
  })
  state.sampled = shape
  state.probed = probe
  state.version++
  // While the camera falls or climbs the ground is sampled at every other grid point: it lands sharp.
  state.stride = state.open % 1 ? 2 : 1
  sampleDepth(state, state.dirty ?? [0, 0, COLS - 1, ROWS - 1])
  contour(state, state.dirty)
  if (state.selected < 0 && state.open < .2) {
    // A probe that moved alone, with every module where it was to the bit, bends only the names it reaches. A name is kept
    // if neither the probe it was last traced or kept under nor this one comes within PROBE_REACH of any point its
    // tracing read the ground at: those points are just as they were, so tracing it again would find every point where it is.
    const traced = state.bodies.flatMap((body) => [body.x, body.y, body.mass]).join()
    const probes = [state.pressing, [state.pointer.x, state.pointer.y, state.probeMass]]
    const keep = state.dirty && traced === state.traced
    NAME_ANCHORS.forEach((anchor, index) => {
      const [left, top, right, bottom] = state.reached[index]
      // A px past the reach, for the rounding of the probe's own test.
      if (keep && !probes.some(([x, y, mass]) => mass && Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) < PROBE_REACH + 1)) return
      traceName(state, { x: anchor.x + state.bodies[index].x - BODY_HOMES[index].x, y: anchor.y + state.bodies[index].y - BODY_HOMES[index].y }, state.names[index], state.reached[index])
    })
    state.traced = traced
    state.pressing = probes[1]
  }
}

export function stepField(state: FieldState, inputs: FieldInputs, time: number, delta: number) {
  const seconds = delta / 1000
  state.levels = inputs.levels
  select(state, inputs, true)

  const target = state.selected >= 0 ? 1 : 0
  state.openVelocity += (34 * (target - state.open) - 9.5 * state.openVelocity) * seconds
  state.open += state.openVelocity * seconds
  // Landed, or out: the last thousandth of the spring is not drawn, so the ground is not sampled again for it.
  if (Math.abs(target - state.open) < 1e-3 && Math.abs(state.openVelocity) < .01) [state.open, state.openVelocity] = [target, 0]
  placeCamera(state)

  const present = state.pointerInside && state.selected < 0 && state.hover < 0 && state.drag < 0 ? 1 : 0
  state.presence += (present - state.presence) * (1 - Math.exp(-seconds / .14))
  stepBodies(state, inputs, seconds)

  for (const ripple of state.ripples) ripple.age += seconds
  state.ripples = state.ripples.filter((ripple) => ripple.age < RIPPLE_LIFE)

  loadMasses(state, inputs, time)
  stepGrains(state, inputs.drift * (inputs.stress ? 2.3 : 1), seconds)
  // In flight, and on the frame that lands, the ground is sampled whole: the probe alone never re-samples it then, and
  // a frame that lands is never taken for one where nothing moved.
  resample(state, state.open % 1 || state.stride > 1)
}

/** Settled state for a still frame: no springs in flight, no transient waves, every grain where its seed put it. */
export function settleField(state: FieldState, inputs: FieldInputs, time: number) {
  state.levels = inputs.levels
  select(state, inputs, false)
  state.open = state.selected >= 0 ? 1 : 0
  state.openVelocity = 0
  state.presence = 0
  state.ripples = []
  placeCamera(state)
  state.bodies.forEach((body, index) => {
    const target = index === state.selected ? CORE : body.home
    body.x = target.x
    body.y = target.y
    body.vx = 0
    body.vy = 0
    body.charge = state.selected < 0 && index === state.hover ? 1 : 0
  })
  loadMasses(state, inputs, time)
  for (const grain of state.grains) Object.assign(grain, grain.seed)
  stepGrains(state, inputs.drift, 0)
  resample(state, true)
}

/** The potential under the probe, in hundredths of the bare singularity's at unit distance. */
export function probeReading(state: FieldState) {
  return 100 / equivalentRadius(state, state.pointer.x, state.pointer.y)
}

/** Contour segments the latest frame had to drop because a buffer was full. Zero in a healthy field. */
export function droppedSegments(state: FieldState) {
  return state.major.dropped + state.minor.dropped + state.shore.dropped
}

export function totalMass(state: FieldState) {
  return state.bodies.reduce((sum, body) => sum + body.mass, 0)
}
