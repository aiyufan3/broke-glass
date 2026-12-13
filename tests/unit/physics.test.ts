import { expect, test } from 'vitest'
import { BODY_HOMES, CORE, HORIZON, createField, probeReading, settleField, stepField } from '../../src/themes/field/potential'
import type { FieldInputs } from '../../src/themes/field/potential'
import { COORDINATES, createCloud, encodeBits, settleCloud } from '../../src/themes/quantum/cloud'
import { APERTURE, EYE, SLAB, SLABS, SURFACE, createFlight, settleFlight, toScreen, toView } from '../../src/themes/spatial/camera'
import { acquiredPass, advanceSweep, createSweep, sweepSeconds } from '../../src/themes/telemetry/signal'
import { createTissue, membranePoint, stepTissue, vesselCurve } from '../../src/themes/wetware/tissue'
import type { Cell, Vec } from '../../src/themes/wetware/tissue'
import { MAX_BEDS, MIN_BEDS, boundaryAt, createStrata, deposit, settleStrata, stepStrata } from '../../src/themes/strata/sediment'
import type { Strata } from '../../src/themes/strata/sediment'
import { MAX_DOTS, MAX_ROWS, MIN_DOTS, MIN_ROWS, burst, createDots, dotCount, pulseGains, settleDots, stepDots } from '../../src/themes/infinity/dots'
import {
  DEPTHS, LEVEL, MAX_INDEX, MIN_INDEX, MODES, RAYS, SPILL, SURFACE as TANK, bed, capillary, createWater, encode, exposure, film, fresnel, glare, magnification, meniscus,
  mirrorTurn, modeEnergy, orbView, oscillate, plunk, refraction, release, sea, settleWater, shore, sky, skylight, stepWater, sunlight, transmittance,
} from '../../src/themes/aero/water'
import type { AeroInputs, Water } from '../../src/themes/aero/water'
import { contrast } from '../../src/data/contrast'
import { paradigms } from '../../src/data/paradigms'

const FRAME_MS = 1000 / 60
const rest: FieldInputs = { warp: .58, levels: 30, drift: 0, stress: false, selected: -1 }

test('with no mass every equipotential is a circle around the singularity', () => {
  const field = createField()
  settleField(field, { ...rest, warp: 0 }, 0)
  let worst = 0
  for (const { data, count } of [field.major, field.minor]) {
    for (let index = 0; index < count * 4; index += 2) {
      const radius = Math.hypot(data[index] - CORE.x, data[index + 1] - CORE.y)
      const ring = Math.round((radius - HORIZON) / field.spacing)
      worst = Math.max(worst, Math.abs(radius - HORIZON - ring * field.spacing))
    }
  }
  expect(field.major.count + field.minor.count).toBeGreaterThan(2000)
  expect(worst).toBeLessThan(.5)
})

test('Gravity Warp raises the probed potential monotonically from the bare singularity', () => {
  const probe = { x: 150, y: 300 }
  const readings = [0, .25, .5, .75, 1].map((warp) => {
    const field = createField()
    field.pointer = probe
    settleField(field, { ...rest, warp }, 0)
    return probeReading(field).potential
  })
  expect(readings[0]).toBeCloseTo(100 / Math.hypot(probe.x - CORE.x, probe.y - CORE.y), 6)
  readings.slice(1).forEach((value, index) => expect(value).toBeGreaterThan(readings[index]))
})

test('an excited body repels its neighbours at short range, and nothing moves without mass', () => {
  const displacement = (warp: number) => {
    const field = createField()
    settleField(field, { ...rest, warp }, 0)
    field.hover = 0
    for (let step = 0; step < 120; step++) stepField(field, { ...rest, warp }, step * FRAME_MS, FRAME_MS)
    const neighbour = field.bodies[1]
    const away = { x: BODY_HOMES[1].x - BODY_HOMES[0].x, y: BODY_HOMES[1].y - BODY_HOMES[0].y }
    return ((neighbour.x - BODY_HOMES[1].x) * away.x + (neighbour.y - BODY_HOMES[1].y) * away.y) / Math.hypot(away.x, away.y)
  }
  expect(displacement(.58)).toBeGreaterThan(2)
  expect(displacement(1)).toBeGreaterThan(displacement(.58))
  expect(Math.abs(displacement(0))).toBeLessThan(1e-6)
})

function gapToMembrane(cell: Cell, point: Vec, breath: number) {
  let nearest = Infinity
  for (let step = 0; step < 2880; step++) {
    const sample = membranePoint(cell, step / 2880 * Math.PI * 2, breath)
    nearest = Math.min(nearest, Math.hypot(sample.x - point.x, sample.y - point.y))
  }
  return nearest
}

test('every vessel stays attached to both membranes while a cell differentiates', () => {
  const tissue = createTissue()
  const inputs = { selected: 2, pulse: 44, speed: 53, stress: false }
  const initial = vesselCurve(tissue, 2)
  let worst = 0
  for (let step = 0; step < 150; step++) {
    stepTissue(tissue, inputs, 1 / 60)
    tissue.vessels.forEach((vessel, index) => {
      const curve = vesselCurve(tissue, index)
      worst = Math.max(worst, gapToMembrane(tissue.cells[vessel.from], curve[0], tissue.breath), gapToMembrane(tissue.cells[vessel.to], curve[3], tissue.breath))
    })
  }
  const final = vesselCurve(tissue, 2)
  expect(tissue.swell).toBeGreaterThan(.95)
  expect(worst).toBeLessThan(.6)
  expect(Math.hypot(final[3].x - initial[3].x, final[3].y - initial[3].y)).toBeGreaterThan(40)
})

test('observation moves a coordinate\'s samples onto its bracket marks', () => {
  const inside = (observed: number) => {
    const cloud = createCloud()
    settleCloud(cloud, { count: 2600, force: 1, observed, calibrating: false, formation: null, stress: false }, 0)
    const centre = COORDINATES[2]
    let count = 0
    for (let index = 0; index < 2600; index++) {
      const dx = Math.abs(cloud.x[index] - centre.x)
      if (dx >= 56 && dx <= 67 && Math.abs(cloud.y[index] - centre.y) <= 24) count++
    }
    return count
  }
  expect(inside(2)).toBeGreaterThan(inside(-1) + 200)
})

test('the barcode encodes text bytes most significant bit first', () => {
  expect(encodeBits('A', 8)).toEqual([false, true, false, false, false, false, false, true])
  expect(encodeBits('', 8)).toEqual(Array(8).fill(false))
})

test('the sweep period falls with rate and each wrap starts a new pass', () => {
  expect(sweepSeconds(100, false)).toBeLessThan(sweepSeconds(15, false))
  expect(sweepSeconds(45, true)).toBeLessThan(sweepSeconds(45, false))
  const sweep = createSweep()
  const period = sweepSeconds(100, false)
  advanceSweep(sweep, period * .75, period)
  expect(sweep.pass).toBe(1)
  expect(sweep.beam).toBeCloseTo(.25, 6)
  expect(acquiredPass(.1, sweep)).toBe(1)
  expect(acquiredPass(.9, sweep)).toBe(0)
})

test('the resting camera matches CSS perspective and every dive centres its aperture on the eye', () => {
  const focal = 900
  const inputs = { entered: -1, focal, lookX: 0, lookY: 0, tilt: 5, stress: false }
  const flight = createFlight()
  settleFlight(flight, inputs)
  const projected = toScreen(toView(flight.camera, { x: 100, y: -50, z: -400 }), focal)
  expect(projected.x).toBeCloseTo(EYE.x + 100 * focal / (focal + 400), 6)
  expect(projected.y).toBeCloseTo(EYE.y - 50 * focal / (focal + 400), 6)

  SLABS.forEach((slab, index) => {
    settleFlight(flight, { ...inputs, entered: index })
    const lift = (APERTURE.top + APERTURE.height / 2 - SLAB.height / 2) * slab.scale
    const centre = { x: slab.x - EYE.x, y: slab.y + lift - EYE.y, z: slab.z }
    const yaw = slab.yaw * Math.PI / 180
    const half = APERTURE.width / 2 * slab.scale
    const edge = { x: centre.x + Math.cos(yaw) * half, y: centre.y, z: centre.z - Math.sin(yaw) * half }
    const eye = toScreen(toView(flight.camera, centre), focal)
    const rim = toScreen(toView(flight.camera, edge), focal)
    expect(eye.x).toBeCloseTo(EYE.x, 4)
    expect(eye.y).toBeCloseTo(EYE.y, 4)
    expect(rim.x - eye.x).toBeCloseTo(SURFACE.width * 1.42 / 2, 2)
  })
})

test('no horizon ever crosses another: beds stay in order through folding, faulting, waves and excavation', () => {
  const xs = Array.from({ length: 96 }, (_, index) => index * SURFACE.width / 95)
  let thinnest = Infinity
  const check = (strata: Strata) => {
    for (const x of xs) {
      for (let index = 0; index < strata.beds; index++) {
        thinnest = Math.min(thinnest, boundaryAt(strata, index + 1, x) - boundaryAt(strata, index, x))
      }
    }
  }
  for (const beds of [MIN_BEDS, 16, MAX_BEDS]) {
    for (const compaction of [0, .45, 1]) {
      for (const fold of [0, 1]) {
        const strata = createStrata()
        settleStrata(strata, { beds, compaction, fold, stress: true, selected: -1 })
        check(strata)
        // Excavate each formation in turn, with fresh sediment and two shear waves crossing the column.
        for (const selected of [0, 3, 1, -1, 2]) {
          deposit(strata, 1.25)
          for (let step = 0; step < 30; step++) {
            stepStrata(strata, { beds, compaction, fold, stress: true, selected }, FRAME_MS / 1000)
            if (step === 6) deposit(strata, 1)
            check(strata)
          }
        }
      }
    }
  }
  expect(thinnest).toBeGreaterThan(1)
})

test('every dot the floor draws shrinks with depth and the floor never holds more than Proliferation, whatever the field does', () => {
  // The controls move between and during runs, so the lattice is laid out again, bursts are shed and the
  // load pulse sweeps every row while orbs are entered and left.
  const settings = [
    [900, .35, 12], [MIN_DOTS, 0, MIN_ROWS], [MAX_DOTS, 1, MAX_ROWS], [1600, .7, 7], [300, .1, 20], [MAX_DOTS, .5, MIN_ROWS],
  ] as const
  const field = createDots()
  settleDots(field, { proliferation: 900, obliteration: .35, rows: 12, stress: true, selected: -1 })
  let checked = 0
  for (const [index, [proliferation, obliteration, rows]] of settings.entries()) {
    for (const selected of [index % 4, -1]) {
      burst(field, 1.3)
      for (let step = 0; step < 24; step++) {
        stepDots(field, { proliferation, obliteration, rows, stress: step % 12 < 9, selected }, FRAME_MS / 1000)
        const { floor } = field
        const gains = pulseGains(field)
        for (let row = 1; row < floor.rows; row++) {
          const near = floor.rowStart[row - 1]
          const far = floor.rowStart[row]
          expect(floor.rx[far] * gains[row]).toBeLessThan(floor.rx[near] * gains[row - 1])
          expect(floor.ry[far] * gains[row]).toBeLessThan(floor.ry[near] * gains[row - 1])
          checked++
        }
        expect(floor.rows).toBe(rows)
        expect(dotCount(field)).toBeLessThanOrEqual(proliferation)
      }
    }
  }
  expect(checked).toBeGreaterThan(3000)
})

// AeroOS: one invariant per law of the water, swept over Surface Tension 0 and 100, the index of air, water and
// crown glass, and the sun from the horizon to the zenith.
const TENSIONS = [0, 100]
const INDICES = [MIN_INDEX, 1, MAX_INDEX]
const calm: AeroInputs = { tension: 40, index: MIN_INDEX, altitude: 52, stress: false, selected: -1 }
const INK = '#0D0D0D'
/** colors[0..2] of the registry entry: sky(52, 90), sea(52, 151) and shore(52). */
const AERO_COLOURS = paradigms.aero.colors.slice(0, 3)
const colour = (light: (channel: number) => number) => `#${[0, 1, 2].map((channel) => encode(light(channel)).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const rgb = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
/** Park and Miller: the fuzz is the same on every run. */
const lcg = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647
/** Thirty nominal samples of the core's latency, then a spike: the ramp it leaves in the trace. */
const ramp = Array.from({ length: 48 }, (_, index) => index < 30 ? 12 + 1.15 * Math.sin(index * .49) : 44 + 9 * Math.sin(index * .85))
const meanHeight = (water: Water) => water.eta.reduce((sum, height) => sum + height, 0) / RAYS

test('the waterline keeps its volume through drops, re-seats, a trace and stress', () => {
  let checked = 0
  let worst = 0
  for (const tension of TENSIONS) {
    for (const index of INDICES) {
      for (const altitude of [0, 30, 60, 90]) {
        const water = createWater()
        settleWater(water, { ...calm, tension, index, altitude })
        for (let step = 0; step < 150; step++) {
          // A drop every sixth of a second, a drag across the whole range, then rough water, then a reading.
          if (step % 10 === 0) plunk(water, step * 37 % TANK.width, .15)
          const dragged = Math.round(tension + (100 - 2 * tension) * Math.min(1, step / 60))
          stepWater(water, { tension: dragged, index, altitude, stress: step >= 60, selected: step % 5 - 1, trace: step >= 100 ? ramp : undefined }, FRAME_MS / 1000)
          worst = Math.max(worst, Math.abs(meanHeight(water)))
          checked++
        }
      }
    }
  }
  expect(checked).toBeGreaterThan(3000)
  expect(worst).toBeLessThan(1e-5)
})

test('a slosh spills over the walls before the waterline reaches the tool, however fast the taps come', () => {
  // Ten taps a second at a wall, where every mode is in phase, in rough water: the worst a pointer can do. Each tap
  // adds momentum and only damping took it away, so at full tension the trough once reached y 543.
  for (const tension of [40, 100]) {
    const water = createWater()
    const inputs = { ...calm, tension, stress: true }
    settleWater(water, inputs)
    let lowest = 0
    for (let step = 0; step < 180; step++) {
      if (step % 6 === 0) plunk(water, 0, .15)
      stepWater(water, inputs, FRAME_MS / 1000)
      // The sum of the modes' amplitudes bounds the transient at every point of the waterline.
      let reach = 0
      for (let mode = 0; mode < MODES; mode++) reach += Math.sqrt(2 * modeEnergy(water, mode)) / water.tuning[mode * 4]
      expect(reach).toBeLessThanOrEqual(SPILL * (1 + 1e-9))
      lowest = Math.min(lowest, ...water.eta)
    }
    // The tool is set from y 334: the waterline, and the meniscus standing on it, stay above.
    expect(LEVEL - lowest).toBeLessThan(334)
  }
})

test('a mode loses energy only to damping, whatever the step', () => {
  const state = new Float64Array(2)
  // Undamped, the energy about rest is constant at any step.
  for (const seconds of [.001, .5, 7, 50]) {
    state.set([2, -3])
    const energy = () => (state[1] ** 2 + (4 * (state[0] - .5)) ** 2) / 2
    const start = energy()
    for (let step = 0; step < 200; step++) {
      oscillate(state, 0, .5, 4, 0, seconds)
      expect(Math.abs(energy() / start - 1)).toBeLessThan(1e-9)
    }
  }
  // Overdamped and critical steps match the closed form, with no 0 · ∞ however long the step.
  for (const [omega, gamma] of [[2, 5], [2, 2]]) {
    const root = Math.sqrt(gamma * gamma - omega * omega)
    for (const seconds of [1e-9, .001, .5, 7, 50, 200]) {
      state.set([2, -3])
      oscillate(state, 0, .5, omega, gamma, seconds)
      const slow = -gamma + root
      const fast = -gamma - root
      const share = root ? (-3 - 1.5 * fast) / (slow - fast) : 0
      const decay = Math.exp(-gamma * seconds)
      const [x, v] = root
        ? [share * Math.exp(slow * seconds) + (1.5 - share) * Math.exp(fast * seconds), slow * share * Math.exp(slow * seconds) + fast * (1.5 - share) * Math.exp(fast * seconds)]
        : [decay * (1.5 + (gamma * 1.5 - 3) * seconds), decay * (-3 - gamma * (gamma * 1.5 - 3) * seconds)]
      expect(Math.abs(state[0] - .5 - x)).toBeLessThan(1e-12)
      expect(Math.abs(state[1] - v)).toBeLessThan(1e-12)
    }
  }
  // After a drop every mode's energy about its rest only falls, with or without a trace to rest on. The floor of
  // 1e-20 is rounding: a position held to the last bit about a rest of up to 16 px, at up to 191 rad/s.
  let checked = 0
  for (const tension of TENSIONS) {
    for (const trace of [undefined, ramp]) {
      const water = createWater()
      const inputs = { ...calm, tension, trace }
      settleWater(water, inputs)
      plunk(water, 120, .3)
      const last = Array.from({ length: MODES }, (_, mode) => modeEnergy(water, mode))
      expect(Math.min(...last)).toBeGreaterThan(0)
      for (let step = 0; step < 120; step++) {
        stepWater(water, inputs, FRAME_MS / 1000)
        for (let mode = 0; mode < MODES; mode++) {
          expect(modeEnergy(water, mode)).toBeLessThanOrEqual(last[mode] * (1 + 1e-9) + 1e-20)
          last[mode] = modeEnergy(water, mode)
          checked++
        }
      }
    }
  }
  expect(checked).toBeGreaterThan(3000)
})

test('capillary rain peaks the curvature of the surface at the capillary length', () => {
  for (const tension of [0, 40, 100]) {
    const water = createWater()
    settleWater(water, { ...calm, tension })
    let peak = 0
    let most = 0
    for (let mode = 0; mode < MODES; mode++) {
      const k = Math.PI * (mode + 1) / TANK.width
      const curvature = (k * k * water.tuning[mode * 4 + 2]) ** 2
      if (curvature > most) [most, peak] = [curvature, mode + 1]
    }
    expect(Math.abs(peak - Math.round(TANK.width / (Math.PI * capillary(tension))))).toBeLessThanOrEqual(1)
  }
})

test('every depth holds every ray that entered, whatever the surface does', () => {
  let worst = 0
  let negative = 0
  let frames = 0
  const check = (water: Water) => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      let sum = 0
      for (let bin = 0; bin < RAYS; bin++) {
        const share = water.floor[depth * RAYS + bin]
        sum += share
        if (share < 0) negative++
      }
      worst = Math.max(worst, Math.abs(sum - water.flux) / (water.flux || 1))
    }
    frames++
  }
  // Every control moves now and then, the sun a fifth of the time within ten degrees of the horizon, with four taps a
  // second, impulses and frames of up to 50 ms.
  const random = lcg(8)
  const water = createWater()
  let inputs = calm
  let taps = 0
  settleWater(water, inputs)
  for (let frame = 0; frame < 60000; frame++) {
    if (random() < .05) {
      const altitude = random() < .2 ? 10 * random() : 90 * random()
      inputs = { tension: Math.round(100 * random()), index: MIN_INDEX + (MAX_INDEX - MIN_INDEX) * random(), altitude, stress: random() < .5, selected: Math.floor(5 * random()) - 1, trace: random() < .3 ? ramp : undefined }
    }
    const seconds = .05 * random()
    for (taps += 4 * seconds; taps >= 1; taps--) plunk(water, TANK.width * random(), .15)
    if (random() < .01) release(water, 1.3 * random())
    stepWater(water, inputs, seconds)
    check(water)
  }
  // A low sun on rough water, at both ends of Surface Tension.
  for (const tension of TENSIONS) {
    for (let altitude = 0; altitude <= 10; altitude++) {
      const low = createWater()
      settleWater(low, { ...calm, tension, altitude, stress: true })
      for (let step = 0; step < 60; step++) {
        if (step % 15 === 0) plunk(low, 40 + step * 53 % 300, .15)
        stepWater(low, { ...calm, tension, altitude, stress: true }, FRAME_MS / 1000)
        check(low)
      }
    }
  }
  expect(frames).toBeGreaterThan(60000)
  expect(negative).toBe(0)
  expect(worst).toBeLessThan(1e-6)
  // Flat water lands an even sheet: every bin holds the same share of what entered.
  for (const altitude of [0, 5, 30, 52, 90]) {
    const flat = createWater()
    settleWater(flat, { ...calm, altitude, trace: Array(48).fill(12) })
    expect(flat.flux).toBeCloseTo(2 * TANK.width * Math.sin(altitude * Math.PI / 180) * transmittance(altitude), 9)
    for (const share of flat.floor) expect(Math.abs(share - flat.flux / RAYS)).toBeLessThanOrEqual(1e-6 * flat.flux)
  }
  expect(refraction(0) * 180 / Math.PI).toBeCloseTo(48.61, 2)
  expect(transmittance(0)).toBe(0)
  expect(transmittance(90)).toBeCloseTo(.98, 3)
  // 61,320 frames of the ray pass: about 1.5 s locally, about 7 s under coverage beside the other files.
}, 60_000)

test('a sphere at the index of water is not there', () => {
  expect(magnification(1)).toBe(1)
  let previous = 0
  for (let index = MIN_INDEX; index <= MAX_INDEX + 1e-9; index += .01) {
    expect(magnification(index)).toBeGreaterThan(previous)
    previous = magnification(index)
  }
  for (let cosine = 0; cosine <= 1; cosine += .05) expect(fresnel(cosine, 1)).toBeCloseTo(0, 12)
  // Past the critical impact parameter the skin of a sphere below the index of water is a mirror.
  for (const index of [MIN_INDEX, .8, .9, .97]) {
    for (let impact = index + .001; impact <= 1; impact += .01) expect(fresnel(Math.sqrt(1 - impact * impact), index)).toBe(1)
  }
  // A level sight ray reflects there as d − 2(d·n)n and leaves with a vertical cosine of mirrorTurn times its height on
  // the disc: level at the silhouette, and at the top of each ring steepest at the critical impact, where it is sin 2i.
  for (const index of [MIN_INDEX, .8, .9, .97]) {
    let steepest = Infinity
    for (let impact = index; impact < 1; impact += .01) {
      for (let azimuth = 0; azimuth < 2 * Math.PI; azimuth += Math.PI / 6) {
        const normal = [impact * Math.cos(azimuth), impact * Math.sin(azimuth), -Math.sqrt(1 - impact * impact)]
        expect(-2 * normal[2] * normal[1]).toBeCloseTo(mirrorTurn(impact) * normal[1], 12)
      }
      expect(mirrorTurn(impact) * impact).toBeLessThan(steepest)
      steepest = mirrorTurn(impact) * impact
    }
    expect(mirrorTurn(index) * index).toBeCloseTo(Math.sin(2 * Math.asin(index)), 12)
  }
  expect(mirrorTurn(1)).toBe(0)
  for (let altitude = 0; altitude <= 90; altitude += 10) expect(glare(altitude, 0)).toBe(0)
  expect(glare(52, fresnel(Math.SQRT1_2, 1) * transmittance(52))).toBeCloseTo(0, 6)
  // Air keeps a rim a quarter of the radius wide; water and glass are clear to the edge.
  for (const [index, clear] of [[MIN_INDEX, 30], [1, 40], [MAX_INDEX, 40]]) {
    for (const altitude of [0, 90]) {
      const water = createWater()
      const inputs = { ...calm, index, altitude }
      settleWater(water, inputs)
      for (let orb = 0; orb < 4; orb++) expect(orbView(water, inputs, orb)[2]).toBe(clear)
    }
  }
})

test('the sun reddens through the air, and one exposure keeps ink legible on sky, water and sand', () => {
  let reddening = 0
  let checked = 0
  for (let altitude = 0; altitude <= 90; altitude++) {
    const ratio = sunlight(altitude, 2) / sunlight(altitude, 0)
    expect(ratio).toBeGreaterThan(reddening)
    reddening = ratio
    const zenith = [0, 1, 2].map((channel) => skylight(altitude, 90, channel))
    expect(exposure(altitude) * Math.max(...zenith)).toBeCloseTo(1, 12)
    // White only where light clips: the zenith's brightest channel is just white.
    expect(Math.max(...[0, 1, 2].map((channel) => encode(sky(altitude, 90, channel))))).toBe(255)
    expect(contrast(INK, colour((channel) => sky(altitude, 90, channel)))).toBeGreaterThanOrEqual(7)
    for (let depth = 77; depth <= 447; depth += 10) {
      expect(contrast(INK, colour((channel) => sea(altitude, depth, channel)))).toBeGreaterThanOrEqual(4.5)
      checked++
    }
    expect(contrast(INK, colour((channel) => bed(altitude, channel)))).toBeGreaterThanOrEqual(4.5)
  }
  expect(checked).toBe(91 * 38)
  // Ozone keeps twilight blue.
  expect(sky(0, 90, 2)).toBeGreaterThanOrEqual(sky(0, 90, 1))
  // The sky is continuous where the view meets the sun.
  for (let channel = 0; channel < 3; channel++) expect(skylight(30, 30, channel)).toBeCloseTo((skylight(30, 29.8, channel) + skylight(30, 30.2, channel)) / 2, 4)
  expect([-1, 0, .002, 1, 3].map(encode)).toEqual([0, 0, 7, 255, 255])
  const computed = [colour((channel) => sky(52, 90, channel)), colour((channel) => sea(52, 151, channel)), colour((channel) => shore(52, channel))]
  computed.forEach((hex, index) => rgb(hex).forEach((value, channel) => expect(Math.abs(value - rgb(AERO_COLOURS[index])[channel])).toBeLessThanOrEqual(1)))
})

test('a film is black at zero thickness and first brightens at a quarter wave', () => {
  for (const [channel, wave] of [650, 550, 450].entries()) {
    expect(film(0, channel)).toBe(0)
    let thickness = 0
    while (film(thickness + .1, channel) > film(thickness, channel)) thickness += .1
    expect(Math.abs(thickness - wave / 5.332)).toBeLessThanOrEqual(3)
    let peak = 0
    for (let nanometres = 0; nanometres <= 3000; nanometres += .5) peak = Math.max(peak, film(nanometres, channel))
    expect(peak).toBeLessThanOrEqual(.0804)
  }
})

test('a meniscus climbs the glass by the capillary length', () => {
  for (let tension = 0; tension <= 100; tension++) expect(meniscus(tension) / capillary(tension)).toBeCloseTo(1.0746, 4)
  expect([0, 40, 100].map((tension) => +meniscus(tension).toFixed(1))).toEqual([6.4, 14.2, 25.8])
})
