export const SURFACE = { width: 377, height: 836 } as const
/** The still waterline and the floor of the tank, in surface pixels. One pixel is one centimetre. */
export const LEVEL = 257
export const FLOOR = 772
/** Where the zenith sits on the surface (the horizon is the waterline), and the sun's column. */
export const ZENITH = 56
export const SUN_X = 283
export const MODES = 48
/** Surface samples across the tank, at midpoints, and one sun ray through each and through its mirror image. */
export const RAYS = 192
/** Bins across the tank at each landing depth; the mirror image doubles them. */
export const BINS = 96
/** Landing depths, evenly spaced; the last is the floor. */
export const DEPTHS = 4
export const BEADS = 16
/** Index of water against air. Every orb index is relative to this. */
export const WATER = 1.333
export const MIN_INDEX = .75
export const MAX_INDEX = 1.14
export const RADIUS = 40
/** x and y of each orb's station, in module order. */
export const STATIONS = [94, 354, 283, 450, 94, 547, 283, 643] as const
/** The camera's one authored constant: it spreads a point of light as GLARE / r², in px². */
export const GLARE = 10
/**
 * The renderer's authored constants, named so nothing on screen is unexplained. Light coming back up out of the tank is
 * a fifth of its deepest water: the meniscus, and an orb's mirror where it looks down, show this unlit depth.
 */
export const UNLIT = .2
/** The shafts scatter this much of the sunlight left at their depth toward the camera, and are opaque at five times flat water's flux. */
export const SCATTER = 1.4
export const SATURATE = 5
/** A water film's reflectance near its silhouette, where the incidence is grazing: a floating bubble's dome. */
export const DOME = .4
/** The furthest a transient can lift or drop the waterline anywhere, in px: a larger slosh spills over the walls. */
export const SPILL = 40

const W = SURFACE.width
const DEPTH = FLOOR - LEVEL
const PITCH = W / RAYS
const RAD = Math.PI / 180
const GRAVITY = 981
/** Rayleigh optical depth of the air, the ozone that only absorbs, and pure water's absorption per metre, at 650, 550 and 450 nm. */
const RAYLEIGH = [.049, .097, .221]
const OZONE = [.021, .03, .003]
const ABSORB = [.34, .0565, .0092]
const WAVE = [650, 550, 450]
/** The scene: how much sky lights the water beside the sun, how pale the far wall and the sand are, how far the wall is. */
const SKYLIGHT = 4
const WALL = .1
const SAND = .16
const VIEW = 800
/** Reflectance of the shore's leaves. */
const LEAF = [.15, .46, .04]
/** Rain of capillary drops on calm and on rough water. */
const CALM = .045
const BOIL = .11

/** cos(k_n x_j), n = 1..48: the sloshing modes of a tank with walls, sampled once for every instance. */
const SHAPES = new Float32Array(MODES * RAYS)
for (let i = 0; i < SHAPES.length; i++) SHAPES[i] = Math.cos(Math.PI * (1 + (i / RAYS | 0)) * (i % RAYS + .5) / RAYS)
const VIEWED = new Float64Array(5)
const frac = (value: number) => value - Math.floor(value)

export type AeroInputs = {
  /** Surface Tension, 0 to 100. */
  tension: number
  /** Index of the orbs relative to water, .75 to 1.14. */
  index: number
  /** Sun altitude in degrees. */
  altitude: number
  stress: boolean
  /** Released orb, or -1. */
  selected: number
  /** Latency trace the waterline takes while Telemetry is open. */
  trace?: readonly number[]
}

export type Water = {
  tension: number
  /** Share of a capillary drop's momentum the rain puts in every mode. */
  rain: number
  selected: number
  /** Releases so far: the sequence of the latest. */
  seq: number
  /** Flux that entered the water, and the root mean square slope of the surface. */
  flux: number
  rough: number
  /** Transient position and velocity of each mode. */
  modes: Float64Array
  /** Phase of each mode's calm swell. */
  phase: Float64Array
  /** Where each mode rests: zero, or the trace. */
  rest: Float32Array
  /** Angular frequency, damping, amplitude per unit of rain and seed phase of each mode. */
  tuning: Float32Array
  /** Height of the waterline at each sample, up positive. */
  eta: Float32Array
  /** Four blocks of bins, one per depth: block k - 1 lies 128.75 k below the still waterline, block 3 on the floor. */
  floor: Float32Array
  /** Lift and its velocity for each orb, then the flood and its velocity. */
  orbs: Float64Array
  /** x, radius, depth of the head of its bubble string and birth sequence of each bead. */
  beads: Float32Array
}

/**
 * One exact step of x'' + 2 gamma x' + omega^2 (x - rest) = 0, whatever the time step. Position and
 * velocity sit in two adjacent slots. An overdamped step uses two decaying exponentials, never cosh times e^-gamma t.
 */
export function oscillate(state: Float64Array, at: number, rest: number, omega: number, gamma: number, seconds: number) {
  const x = state[at] - rest
  const v = state[at + 1]
  const square = omega * omega - gamma * gamma
  const rate = Math.sqrt(Math.abs(square))
  const phase = rate * seconds
  let even = Math.exp(-gamma * seconds)
  let odd = even * (square > 0 && phase > 1e-6 ? Math.sin(phase) / rate : seconds)
  if (square < 0 && phase > 1e-6) {
    const slow = Math.exp((rate - gamma) * seconds)
    const fast = Math.exp(-(rate + gamma) * seconds)
    even = (slow + fast) / 2
    odd = (slow - fast) / (2 * rate)
  } else if (square > 0) even *= Math.cos(phase)
  state[at] = rest + x * even + (v + gamma * x) * odd
  state[at + 1] = v * even - (omega * omega * x + gamma * v) * odd
}

/** Capillary length in pixels for a Surface Tension of 0 to 100. */
export const capillary = (tension: number) => 6 + .18 * tension

/** Height of the meniscus on the glass: a contact angle of 25 degrees. */
export const meniscus = (tension: number) => capillary(tension) * Math.sqrt(2 * (1 - Math.sin(25 * RAD)))

/** Angular frequency of mode n: gravity-capillary waves in water 515 px deep. */
export function dispersion(mode: number, length: number) {
  const k = Math.PI * mode / W
  return Math.sqrt(GRAVITY * k * (1 + k * k * length * length) * Math.tanh(k * DEPTH))
}

/** Unpolarised Fresnel reflectance at relative index n. Beyond the critical angle everything reflects. */
export function fresnel(cosine: number, n: number) {
  const sine = (1 - cosine * cosine) / (n * n)
  if (sine > 1) return 1
  const inside = Math.sqrt(1 - sine)
  const s = (cosine - n * inside) / (cosine + n * inside || 1)
  const p = (n * cosine - inside) / (n * cosine + inside || 1)
  return (s * s + p * p) / 2
}

/** Kasten and Young: the air a ray crosses at this altitude, in zenith atmospheres. */
export const airMass = (altitude: number) => 1 / (Math.sin(altitude * RAD) + .50572 * (altitude + 6.07995) ** -1.6364)

/** Sunlight left after Rayleigh scattering and ozone, one channel. */
export const sunlight = (altitude: number, channel: number) => Math.exp(-(RAYLEIGH[channel] + OZONE[channel]) * airMass(altitude))

/** Single-scattered sky radiance toward `view` degrees of elevation, plane-parallel air; ozone only absorbs. */
export function skylight(altitude: number, view: number, channel: number) {
  const a = airMass(altitude)
  const b = airMass(view)
  const scatter = RAYLEIGH[channel]
  const t = scatter + OZONE[channel]
  return Math.abs(b - a) < 1e-3 ? scatter * a * Math.exp(-t * a) : scatter / t * b / (b - a) * (Math.exp(-t * a) - Math.exp(-t * b))
}

/** The one exposure of the frame: the zenith's brightest channel is exactly white. */
export const exposure = (altitude: number) => 1 / Math.max(skylight(altitude, 90, 0), skylight(altitude, 90, 1), skylight(altitude, 90, 2))

/** Share of the sun's flux that enters flat water. */
export const transmittance = (altitude: number) => 1 - fresnel(Math.sin(altitude * RAD), WATER)

/** Angle of the refracted sun from the vertical, in radians. */
export const refraction = (altitude: number) => Math.asin(Math.cos(altitude * RAD) / WATER)

/** The far wall in air, lit by the sun through `t` of its flux and by the sky. */
const lit = (altitude: number, channel: number, t: number) =>
  exposure(altitude) * WALL * (t * Math.sin(altitude * RAD) * sunlight(altitude, channel) + SKYLIGHT * skylight(altitude, 30, channel))

/** Exposed radiance of the sky at an elevation. Values above 1 are clipped light. */
export const sky = (altitude: number, view: number, channel: number) => exposure(altitude) * skylight(altitude, view, channel)

/** The far wall with no water in front of it: the light that entered the water. */
export const air = (altitude: number, channel: number) => lit(altitude, channel, transmittance(altitude))

/** Share of the light under water that came straight from the sun, in green. */
export const sunshare = (altitude: number) => 1 - lit(altitude, 1, 0) / air(altitude, 1)

/** The shore stands in air: leaves under the whole sun, with no Fresnel loss. */
export const shore = (altitude: number, channel: number) => LEAF[channel] * lit(altitude, channel, 1)

/** Beer-Lambert: the share of a ray's light left after it has come `depth` pixels down along the sun refracted at this altitude. */
export const descent = (altitude: number, depth: number, channel: number) => Math.exp(-ABSORB[channel] * depth / Math.cos(refraction(altitude)) / 100)

/** The wall through the sight path, lit down a slanted path `depth` pixels deep. */
export const sea = (altitude: number, depth: number, channel: number) =>
  air(altitude, channel) * descent(altitude, depth, channel) * Math.exp(-ABSORB[channel] * VIEW / 100)

/** The lit floor, before the caustic: paler than the wall, and seen through the same water. */
export const bed = (altitude: number, channel: number) => sea(altitude, DEPTH, channel) * SAND / WALL

/** sRGB encoding of a linear value, clipped: 0 to 255. */
export function encode(light: number) {
  light = Math.min(1, Math.max(0, light))
  return Math.round(255 * (light > .0031308 ? 1.055 * light ** (1 / 2.4) - .055 : 12.92 * light))
}

/** A ball lens magnifies what lies one radius behind its centre by this. At index 1 it is 1. */
export const magnification = (index: number) => index / (2 - index)

/**
 * Past the critical impact parameter the skin of a sphere below index 1 is a mirror. A level sight ray that meets it
 * at `impact`, a share of the radius, turns through 180° − 2i and leaves with a vertical direction cosine of this many
 * times its height on the disc, in radii: level at the silhouette, sin 2i at the top of its ring.
 */
export const mirrorTurn = (impact: number) => 2 * Math.sqrt(1 - impact * impact)

/** Radius in px of the clipped core of the sun's image after a reflectance R, the camera spreading it as GLARE / r². */
export const glare = (altitude: number, reflectance: number) => Math.sqrt(GLARE * exposure(altitude) * sunlight(altitude, 1) * reflectance)

/** Reflectance of a water film `nanometres` thick, band-averaged: black at zero thickness. */
export function film(nanometres: number, channel: number) {
  const q = 4 * Math.PI * WATER * nanometres / WAVE[channel]
  return .0402 * (1 - Math.cos(q) * Math.exp(-.5 * (q * 35 / WAVE[channel]) ** 2))
}

export function createWater(): Water {
  const water: Water = {
    tension: -1, rain: CALM, selected: -1, seq: 0, flux: 0, rough: 0,
    modes: new Float64Array(MODES * 2),
    phase: new Float64Array(MODES),
    rest: new Float32Array(MODES),
    tuning: new Float32Array(MODES * 4),
    eta: new Float32Array(RAYS),
    floor: new Float32Array(RAYS * DEPTHS),
    orbs: new Float64Array(10),
    beads: new Float32Array(BEADS * 4),
  }
  for (let mode = 0; mode < MODES; mode++) {
    water.tuning[mode * 4 + 3] = 6.2832 * frac(Math.sin((mode + 1) * 12.9898) * 43758.5453)
    water.phase[mode] = water.tuning[mode * 4 + 3]
  }
  return water
}

/** A drop of capillary size lands at x: every mode takes its share of the momentum, which points down. */
export function plunk(water: Water, x: number, gain: number) {
  const { modes, tuning } = water
  for (let mode = 0; mode < MODES; mode++) modes[mode * 2 + 1] -= gain * tuning[mode * 4 + 2] * tuning[mode * 4] * Math.cos(Math.PI * (mode + 1) * x / W)
}

/** An impulse nucleates a string of bubbles on the floor; it rises and surfaces as one bead. Each release is the next in sequence. */
export function release(water: Water, gain: number) {
  const seq = ++water.seq
  water.beads.set([W * frac(seq * .618034), 2 + 4 * gain, DEPTH, seq], seq % BEADS * 4)
}

/** Height of the waterline at x, between samples, flat to the walls. */
export function heightAt(water: Water, x: number) {
  const { eta } = water
  const at = Math.min(RAYS - 2, Math.max(0, x / PITCH - .5 | 0))
  return eta[at] + (eta[at + 1] - eta[at]) * Math.min(1, Math.max(0, x / PITCH - .5 - at))
}

/** Thickness in nanometres of a bead's film: every later impulse drains a fifth of it. Under 30 it has burst. */
export const beadFilm = (water: Water, bead: number) => water.beads[bead * 4 + 1] ? 800 * .8 ** (water.seq - water.beads[bead * 4 + 3]) : 0

/**
 * x, y, clear radius, index and lift of an orb as it is drawn. The released orb empties to air and floats with
 * its centre on the surface; the flood gives the others the index of water. The result is shared: read it at once.
 */
export function orbView(water: Water, inputs: AeroInputs, orb: number) {
  const { orbs } = water
  const lift = orbs[orb * 2]
  const base = inputs.index + (1 - inputs.index) * orbs[8]
  const index = base + (MIN_INDEX - base) * lift
  const x = STATIONS[orb * 2]
  const y = STATIONS[orb * 2 + 1]
  VIEWED[0] = x
  // Buoyancy is vertical: it rises in its own column and rides the real surface.
  VIEWED[1] = y + (LEVEL - heightAt(water, x) - y) * lift
  VIEWED[2] = RADIUS * Math.min(1, index)
  VIEWED[3] = index
  VIEWED[4] = lift
  return VIEWED
}

/** Energy of the transient part of one mode, about its rest. */
export const modeEnergy = (water: Water, mode: number) =>
  (water.modes[mode * 2 + 1] ** 2 + (water.tuning[mode * 4] * (water.modes[mode * 2] - water.rest[mode])) ** 2) / 2

function tune(water: Water, inputs: AeroInputs) {
  const { tuning, rest } = water
  const { tension, trace } = inputs
  if (water.tension !== tension) {
    const length = capillary(tension)
    for (let mode = 0; mode < MODES; mode++) {
      const k = Math.PI * (mode + 1) / W
      const omega = dispersion(mode + 1, length)
      tuning[mode * 4] = omega
      // Wall friction plus viscosity.
      tuning[mode * 4 + 1] = .35 + 80 * k * k
      // Rain of capillary-size drops: the curvature spectrum peaks at k = 1 / length.
      tuning[mode * 4 + 2] = length * length * Math.exp(-.5 * (k * length) ** 2) / omega
    }
    // The meniscus on each wall holds length² of water: a new length takes it from, or gives it back to, the tank.
    if (water.tension >= 0) {
      const gain = .1 * (length * length - capillary(water.tension) ** 2) / 540
      plunk(water, 0, gain)
      plunk(water, W, gain)
    }
    water.tension = tension
  }
  // The trace as a cosine series about its own mean, ranged to ±16 px: the waterline is the oscilloscope and keeps its volume.
  rest.fill(0)
  if (!trace) return
  const count = trace.length
  let mean = 0
  let spread = 0
  for (const sample of trace) mean += sample / count
  for (const sample of trace) spread = Math.max(spread, Math.abs(sample - mean))
  const gain = 2 * Math.min(2, 16 / spread) / count
  for (let mode = 0; mode < Math.min(MODES, count - 1); mode++) {
    let sum = 0
    for (let i = 0; i < count; i++) sum += (trace[i] - mean) * Math.cos(Math.PI * (mode + 1) * (i + .5) / count)
    rest[mode] = gain * sum
  }
}

/** Index of a surface sample in the tank folded out with its mirror image. */
function mirrored(ray: number) {
  ray = (ray + RAYS * 2) % (RAYS * 2)
  return ray < RAYS ? ray : RAYS * 2 - 1 - ray
}

/**
 * Sums the modes and the swell into the waterline, then sends one sun ray through every sample of the tank and of
 * its mirror image: Snell at the local normal, Fresnel for what gets in, and each ray's flux shared between the two
 * bins it lands between at every depth. Each depth's bins sum to the flux that entered.
 */
function light(water: Water, inputs: AeroInputs) {
  const { modes, tuning, phase, eta, floor } = water
  eta.fill(0)
  for (let mode = 0; mode < MODES; mode++) {
    const height = modes[mode * 2] + water.rain * tuning[mode * 4 + 2] * Math.cos(phase[mode])
    for (let ray = 0; ray < RAYS; ray++) eta[ray] += height * SHAPES[mode * RAYS + ray]
  }
  floor.fill(0)
  const dx = -Math.cos(inputs.altitude * RAD)
  const dy = Math.sin(inputs.altitude * RAD)
  let flux = 0
  let rough = 0
  for (let ray = 0; ray < RAYS * 2; ray++) {
    const slope = (eta[mirrored(ray + 1)] - eta[mirrored(ray - 1)]) / (2 * PITCH)
    const tilt = Math.hypot(slope, 1)
    const cosine = (dy + dx * slope) / tilt
    rough += slope * slope
    // A ray that meets the back of a wave never enters.
    if (cosine <= 0) continue
    const bend = cosine / WATER - Math.sqrt(1 - (1 - cosine * cosine) / (WATER * WATER))
    const strip = cosine * tilt * PITCH * (1 - fresnel(cosine, WATER))
    const drift = (dx / WATER - bend * slope / tilt) / (dy / WATER - bend / tilt)
    const height = eta[mirrored(ray)]
    flux += strip
    for (let depth = 0; depth < DEPTHS; depth++) {
      const u = ((ray + .5) * PITCH + drift * (DEPTH * (depth + 1) / DEPTHS + height)) / W * BINS - .5
      // A floored modulo on whole bins: the share stays exact and the bin stays in range, whatever the sign.
      let bin = Math.floor(u)
      const share = u - bin
      bin -= RAYS * Math.floor(bin / RAYS)
      floor[depth * RAYS + bin] += strip * (1 - share)
      floor[depth * RAYS + (bin + 1) % RAYS] += strip * share
    }
  }
  water.flux = flux
  water.rough = Math.sqrt(rough / (RAYS * 2))
}

function move(water: Water, inputs: AeroInputs, seconds: number, still: boolean) {
  const { modes, phase, tuning, rest, orbs, beads } = water
  const { selected } = inputs
  tune(water, inputs)
  for (let at = 0; at < BEADS * 4; at += 4) {
    const radius = beads[at + 1]
    if (!radius) continue
    // The string ends when its tail, 36 (r - 2) px behind the head, has surfaced.
    const end = -36 * (radius - 2)
    // Davies and Taylor: a bubble rises at two thirds of the root of g r.
    const head = still ? end : Math.max(end, beads[at + 2] - 2 / 3 * Math.sqrt(GRAVITY * radius) * seconds)
    if (!still && beads[at + 2] > 0 && head <= 0) plunk(water, beads[at], .02 * radius)
    beads[at + 2] = head
  }
  // The tank stills to take a reading.
  const target = inputs.trace ? 0 : inputs.stress ? BOIL : CALM
  water.rain = still ? target : water.rain + (target - water.rain) * (1 - Math.exp(-seconds / .6))
  for (let mode = 0; mode < MODES; mode++) {
    if (still) {
      modes[mode * 2] = rest[mode]
      modes[mode * 2 + 1] = 0
      phase[mode] = tuning[mode * 4 + 3]
    } else {
      oscillate(modes, mode * 2, rest[mode], tuning[mode * 4], tuning[mode * 4 + 1], seconds)
      // A new frequency changes only the future of the swell.
      phase[mode] = (phase[mode] + tuning[mode * 4] * seconds) % (2 * Math.PI)
    }
  }
  // A slosh spills over the walls before any point of the waterline moves SPILL px: the sum of the modes' amplitudes
  // bounds every point, and scaling them all keeps the volume and only ever takes energy away.
  let reach = 0
  for (let mode = 0; mode < MODES; mode++) reach += Math.sqrt(2 * modeEnergy(water, mode)) / tuning[mode * 4]
  if (reach > SPILL) {
    for (let mode = 0; mode < MODES; mode++) {
      modes[mode * 2] = rest[mode] + (modes[mode * 2] - rest[mode]) * SPILL / reach
      modes[mode * 2 + 1] *= SPILL / reach
    }
  }
  light(water, inputs)
  // Four lifts, then the flood, each critically damped and snapped once it is within reach of its target.
  for (let at = 0; at < 10; at += 2) {
    const goal = +(at < 8 ? selected === at / 2 : selected >= 0)
    if (!still) oscillate(orbs, at, goal, 9, 9, seconds)
    if (still || Math.abs(orbs[at] - goal) < 1e-4 && Math.abs(orbs[at + 1]) < 1e-3) {
      orbs[at] = goal
      orbs[at + 1] = 0
    }
  }
  water.selected = selected
}

export function stepWater(water: Water, inputs: AeroInputs, seconds: number) {
  move(water, inputs, seconds, false)
}

/** The fixed point: the rain at its target, the swell at its seeds, modes at rest, orbs at their targets, every string surfaced. */
export function settleWater(water: Water, inputs: AeroInputs) {
  move(water, inputs, 0, true)
}
