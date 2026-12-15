import { expect, test } from 'vitest'
import { BODY_HOMES, CELL, COLS, CORE, HORIZON, NAME_REACH, createField, depthAt, emitRipple, interval, probeReading, settleField, shoreRadius, stepField } from '../../src/themes/field/potential'
import type { FieldInputs } from '../../src/themes/field/potential'
import { COORDINATES, createCloud, encodeBits, settleCloud } from '../../src/themes/quantum/cloud'
import { APERTURE, EYE, SLAB, SLABS, SURFACE, createFlight, settleFlight, toScreen, toView } from '../../src/themes/spatial/camera'
import { acquiredPass, advanceSweep, createSweep, sweepSeconds } from '../../src/themes/telemetry/signal'
import { CORE as AGENT, EDGE, FOOT, LETTERS, PIA, SOMATA, STEP, SURFACE as SECTION, WHITE, arrows, createTissue, interval as isochrone, settleTissue } from '../../src/themes/wetware/tissue'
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

test('with no mass every contour is a circle round the singularity, at the radius its depth puts it', () => {
  const field = createField()
  settleField(field, { ...rest, warp: 0 }, 0)
  const step = interval(field)
  let worst = 0
  for (const { data, count } of [field.major, field.minor, field.shore]) {
    for (let index = 0; index < count * 4; index += 2) {
      const radius = Math.hypot(data[index] - CORE.x, data[index + 1] - CORE.y)
      // Depth is shore / radius, so the level k · interval below the shore is the circle of radius shore / (1 − k · interval).
      const ring = Math.max(1e-4, Math.round((1 - HORIZON / radius) / step) * step)
      worst = Math.max(worst, Math.abs(radius - HORIZON / (1 - ring)))
    }
  }
  expect(field.major.count + field.minor.count + field.shore.count).toBeGreaterThan(2000)
  expect(worst).toBeLessThan(.5)
})

test('Gravity Warp raises the probed potential monotonically from the bare singularity', () => {
  const probe = { x: 150, y: 300 }
  const readings = [0, .25, .5, .75, 1].map((warp) => {
    const field = createField()
    field.pointer = probe
    settleField(field, { ...rest, warp }, 0)
    return probeReading(field)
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
  // Every frame re-samples the whole field: about 1.7 s locally under coverage, 9 to 11 s on a slow CI runner.
}, 60_000)

test('a grain only ever falls: along its path the ground under it never rises until the shore swallows it', () => {
  let checked = 0
  for (const drift of [.28, 1]) {
    for (const warp of [0, 1]) {
      const field = createField()
      const inputs = { ...rest, warp, drift }
      settleField(field, inputs, 0)
      let depths = field.grains.map((grain) => depthAt(field, grain.x, grain.y))
      for (let step = 0; step < 150; step++) {
        stepField(field, inputs, step * FRAME_MS, FRAME_MS)
        const next = field.grains.map((grain) => depthAt(field, grain.x, grain.y))
        next.forEach((depth, index) => {
          // A swallowed grain is set down again out on the plain, 340 px from the core: the only way its ground can rise is by a jump to the edge.
          const { x, y } = field.grains[index]
          if (depth < depths[index] - 1e-6) expect(Math.hypot(x - CORE.x, y - CORE.y), `grain ${index} rose at drift ${drift}, warp ${warp}`).toBeGreaterThan(330)
          checked++
        })
        depths = next
      }
    }
  }
  expect(checked).toBeGreaterThan(3000)
  // 600 frames of the full field, contours included: about 2 s locally, much longer under coverage.
}, 60_000)

test('the singularity is the deepest place on the sheet: no module well reaches its shore at any Gravity Warp, hovered or under stress', () => {
  let checked = 0
  for (const warp of [0, .25, .58, .8, 1]) {
    for (const hover of [-1, 0, 1, 2, 3]) {
      for (const stress of [false, true]) {
        for (const time of stress ? [0, 119, 238, 357] : [0]) {
          const field = createField()
          field.hover = hover
          settleField(field, { ...rest, warp, stress }, time)
          for (const body of field.bodies) expect(depthAt(field, body.x, body.y), `warp ${warp}, hover ${hover}, stress ${stress}`).toBeLessThan(.95)
          checked++
        }
      }
    }
    const field = createField()
    settleField(field, { ...rest, warp }, 0)
    expect(depthAt(field, CORE.x, CORE.y)).toBe(1)
    expect(shoreRadius(field)).toBe(HORIZON)
  }
  expect(checked).toBe(125)
  // Whole-field samplings at every warp: about 1.2 s locally under coverage, over 6 s on a slow CI runner.
}, 60_000)

test('a still frame is a fixed point: settling twice with the same inputs leaves every grain, body and contour where it was', () => {
  for (const selected of [-1, 0, 1, 2, 3]) {
    for (const inputs of [{ ...rest, selected }, { ...rest, selected, warp: 1, drift: 1, stress: true }]) {
      const field = createField()
      settleField(field, inputs, 240)
      const first = JSON.stringify([field.grains, field.bodies, field.shore.count, field.major.count, field.minor.count])
      for (let again = 0; again < 3; again++) settleField(field, inputs, 240)
      expect(JSON.stringify([field.grains, field.bodies, field.shore.count, field.major.count, field.minor.count])).toBe(first)
    }
  }
})

test('fallen in, the shore of the floor is whole: it has a segment in every degree round the singularity', () => {
  for (const levels of [8, 30, 48]) {
    const field = createField()
    settleField(field, { ...rest, levels, selected: 2 }, 0)
    const degrees = new Set<number>()
    const { data, count } = field.shore
    for (let index = 0; index < count * 4; index += 2) degrees.add(Math.floor((Math.atan2(data[index + 1] - field.core.y, data[index] - field.core.x) / Math.PI * 180 + 360) % 360))
    expect(degrees.size, `${levels} levels`).toBe(360)
  }
})

test('a name is set on the level halfway between two contours, so no contour ever crosses it', () => {
  for (const warp of [0, .58, 1]) {
    for (const levels of [8, 30, 48]) {
      const field = createField()
      settleField(field, { ...rest, warp, levels }, 0)
      const step = interval(field)
      for (const line of field.names) {
        const depths = Array.from({ length: line.length / 2 }, (_, point) => depthAt(field, line[point * 2], line[point * 2 + 1]))
        // One level along the whole line, and that level is half a step from the contours either side of it.
        expect(Math.max(...depths) - Math.min(...depths), `warp ${warp}, ${levels} levels`).toBeLessThan(step * .02)
        expect(Math.abs((1 - depths[NAME_REACH]) / step % 1 - .5)).toBeLessThan(.02)
        // Consecutive points are a px of arc apart: the line is traced, not jumped.
        for (let point = 1; point < line.length / 2; point++) expect(Math.hypot(line[point * 2] - line[point * 2 - 2], line[point * 2 + 1] - line[point * 2 - 1])).toBeCloseTo(1, 1)
      }
    }
  }
})

test('a crater dragged at the singularity stops on its wall: it keeps its dent, and its name stays up on the ground', () => {
  for (const warp of [.58, 1]) {
    for (let index = 0; index < 4; index++) {
      const field = createField()
      const inputs = { ...rest, warp }
      settleField(field, inputs, 0)
      field.drag = index
      field.dragTarget = { ...CORE }
      for (let step = 0; step < 120; step++) stepField(field, inputs, step * FRAME_MS, FRAME_MS)
      const body = field.bodies[index]
      const label = `body ${index}, warp ${warp}`
      // Deeper than the bare singularity would be there: the clamp has left the crater mass to show.
      expect(depthAt(field, body.x, body.y) - HORIZON / Math.hypot(body.x - CORE.x, body.y - CORE.y), label).toBeGreaterThan(.1)
      // Every point of the name's line is clear of the floor and of the shore's own band.
      const line = field.names[index]
      for (let point = 0; point < line.length; point += 2) expect(depthAt(field, line[point], line[point + 1]), label).toBeLessThan(.92)
    }
  }
  // Eight full-field drags, contours included: about 5 s under coverage locally, longer on a CI runner.
}, 60_000)

test('a probe that moved alone re-samples only round itself, and leaves the ground, its contours and the names exactly as a whole re-sampling would', () => {
  const inputs = { ...rest, warp: 1 }
  const [alone, whole] = [createField(), createField()]
  for (const field of [alone, whole]) {
    field.pointerInside = true
    settleField(field, inputs, 0)
  }
  let partial = 0
  for (let step = 0; step < 90; step++) {
    // A loop past the funnel's shore and over two craters, so the dent leaves ground it pressed on every frame.
    const pointer = { x: 150 + Math.cos(step / 9) * 70, y: 420 + Math.sin(step / 9) * 110 }
    for (const field of [alone, whole]) field.pointer = { ...pointer }
    whole.sampled = ''
    for (const field of [alone, whole]) stepField(field, inputs, step * FRAME_MS, FRAME_MS)
    if (alone.dirty) partial++
    expect(alone.depth.every((depth, cell) => depth === whole.depth[cell]), `frame ${step}`).toBe(true)
    for (const set of ['major', 'minor', 'shore'] as const) {
      expect(alone[set].count, `${set}, frame ${step}`).toBe(whole[set].count)
      expect(alone[set].data.subarray(0, alone[set].count * 4)).toEqual(whole[set].data.subarray(0, whole[set].count * 4))
    }
    // The contours are marched again only in the rows round the probe, and a name only where the probe reaches it.
    expect(alone.names, `names, frame ${step}`).toEqual(whole.names)
  }
  expect(partial).toBeGreaterThan(80)
  // A whole re-sampling beside every probe frame: about 1.4 s locally under coverage, over 5 s on a slow CI runner.
}, 60_000)

test('a probe past the sheet, or at its edge over a name that runs past it, leaves everything as a whole re-sampling would', () => {
  // A probe beyond the sheet has a box that holds no grid point, so no contour moves. A name's line can run past the
  // sheet's edge, as Media's does at a Gravity Warp of .95 and 8 levels: a probe at the edge presses points of it that no
  // grid point holds, and that name is traced again.
  const inputs = { ...rest, warp: .95, levels: 8 }
  const [alone, whole] = [createField(), createField()]
  for (const field of [alone, whole]) {
    field.pointerInside = true
    field.pointer = { x: 188, y: 418 }
    settleField(field, inputs, 0)
  }
  // Out past each edge and back twice, then down the left edge over the end of Media's line.
  const path = [
    ...Array.from({ length: 120 }, (_, step) => ({ x: 188 + Math.cos(step / 10) * 300, y: 418 + Math.sin(step / 10) * 520 })),
    ...Array.from({ length: 60 }, (_, step) => ({ x: Math.sin(step / 6) * 6, y: 500 + step * 2 })),
  ]
  let off = 0
  for (const [step, pointer] of path.entries()) {
    for (const field of [alone, whole]) field.pointer = { ...pointer }
    whole.sampled = ''
    for (const field of [alone, whole]) stepField(field, inputs, step * FRAME_MS, FRAME_MS)
    const box = alone.dirty
    if (box && (box[0] > box[2] || box[1] > box[3])) off++
    expect(alone.depth.every((depth, cell) => depth === whole.depth[cell]), `frame ${step}`).toBe(true)
    for (const set of ['major', 'minor', 'shore'] as const) {
      expect(alone[set].count, `${set}, frame ${step}`).toBe(whole[set].count)
      expect(alone[set].data.subarray(0, alone[set].count * 4), `${set}, frame ${step}`).toEqual(whole[set].data.subarray(0, whole[set].count * 4))
    }
    expect(alone.names, `names, frame ${step}`).toEqual(whole.names)
  }
  expect(off).toBeGreaterThan(10)
  // A whole re-sampling beside each of 180 frames: about a second locally, longer on a CI runner under coverage.
}, 60_000)

test('while a module still creeps home, a probe that moved alone has every name traced again, as a whole re-sampling would', () => {
  // A module let go of springs home, and its charge fades: for a while after the ground stops being keyed by them (to a
  // hundredth of a pixel) they still change in their last bits. A probe that moves alone then, far from every name, must
  // not leave a name where the module put it before.
  const inputs = { ...rest, warp: 1 }
  const [alone, whole] = [createField(), createField()]
  for (const field of [alone, whole]) {
    field.pointerInside = true
    field.pointer = { x: 300, y: 700 }
    settleField(field, inputs, 0)
  }
  let creeping = 0
  for (let step = 0; step < 240; step++) {
    const pointer = { x: 300 + Math.cos(step / 7) * 30, y: 700 + Math.sin(step / 7) * 30 }
    for (const field of [alone, whole]) {
      field.pointer = { ...pointer }
      field.hover = step < 20 ? 1 : -1
    }
    whole.sampled = ''
    const before = alone.bodies.map((body) => [body.x, body.y, body.mass].join())
    for (const field of [alone, whole]) stepField(field, inputs, step * FRAME_MS, FRAME_MS)
    if (alone.dirty && alone.bodies.some((body, index) => [body.x, body.y, body.mass].join() !== before[index])) creeping++
    expect(alone.names, `frame ${step}`).toEqual(whole.names)
  }
  expect(creeping).toBeGreaterThan(10)
  // A whole re-sampling beside each of 240 frames: about a second locally, longer on a CI runner under coverage.
}, 60_000)

test('in flight the ground is sampled at every other grid point, and landed it is exactly the still frame, at any frame rate', () => {
  // Whole-ms intervals of a throttled phone: one of them leaves the frame before the landing a millionth past the floor.
  const phone = [46, 26, 28, 42, 29, 39, 41, 32, 29, 21, 48, 36, 32, 46, 45, 45, 47, 46, 25, 42, 50, 45, 35, 45, 34, 38, 46, 49]
  for (const selected of [0, 2, 3]) {
    for (const cadence of [[FRAME_MS], phone]) {
      const label = `module ${selected}, ${cadence.length > 1 ? 'phone' : '60 Hz'}`
      const field = createField()
      settleField(field, rest, 0)
      // A grid point off the lattice keeps what the still frame put there for as long as the camera moves.
      const off = COLS + 1
      const before = field.depth[off]
      const inputs = { ...rest, selected }
      let coarse = 0
      let time = 0
      for (let step = 0; step < 240 && field.open !== 1; step++) {
        const delta = cadence[step] ?? FRAME_MS
        stepField(field, inputs, time += delta, delta)
        if (field.open % 1) {
          expect(field.stride, `${label}, step ${step}`).toBe(2)
          expect(field.depth[off], `${label}, step ${step}`).toBe(before)
          coarse++
        }
      }
      expect(coarse, label).toBeGreaterThan(12)
      expect(field.open, label).toBe(1)
      expect(field.stride, label).toBe(1)
      const still = createField()
      settleField(still, inputs, 0)
      expect(field.depth.every((depth, cell) => depth === still.depth[cell]), label).toBe(true)
      for (const set of ['major', 'minor', 'shore'] as const) {
        expect(field[set].data.subarray(0, field[set].count * 4), `${set}, ${label}`).toEqual(still[set].data.subarray(0, still[set].count * 4))
      }
      // Climbing out the ground is sampled coarsely again, and whole once the viewer is back on the plain.
      for (let step = 0; step < 240 && field.open !== 0; step++) {
        const delta = cadence[step] ?? FRAME_MS
        stepField(field, rest, time += delta, delta)
        expect(field.stride, `${label}, out, step ${step}`).toBe(field.open % 1 ? 2 : 1)
      }
      expect(field.open, label).toBe(0)
      expect(field.stride, label).toBe(1)
    }
  }
  // Six falls and climbs, each landing compared with a still frame: under a second locally, about 9 s on a CI runner
  // under coverage.
}, 60_000)

test('in flight the probe never re-samples the ground on its own, not even in the slow tail of a climb-out called off', () => {
  // At the end of a climb-out the fall moves by less than the ground is keyed by, so a moving probe can be the only
  // change; its box is not on the coarse lattice, so in flight the ground is always sampled whole. The session: hover a
  // module, select it, call it off after a few frames, the pointer walking all the while. These four runs, at 60, 120
  // and 144 Hz, are ones where the probe alone used to re-sample the ground in the tail.
  let tail = 0
  let alone = 0
  for (const run of [4, 14, 21, 23]) {
    let seed = run * 7919
    const random = () => (seed = seed * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff
    const inputs = { ...rest, levels: [30, 48, 13][run % 3], drift: .28 }
    const field = createField()
    settleField(field, inputs, 0)
    const frame = 1000 / [60, 120, 144][run % 3]
    let time = 0
    let open = 0
    const step = (selected: number, walk: boolean) => {
      const delta = frame * (.9 + random() * .2)
      if (walk) field.pointer = { x: field.pointer.x + (random() - .5) * 6, y: field.pointer.y + (random() - .5) * 6 }
      stepField(field, { ...inputs, selected }, time += delta, delta)
      if (field.stride > 1 && Math.abs(field.open - open) < 1e-5 && walk) tail++
      if (field.stride > 1 && field.dirty) alone++
      open = field.open
    }
    field.pointerInside = true
    field.pointer = { x: 40 + random() * 300, y: 100 + random() * 600 }
    for (let frames = 0; frames < 40; frames++) step(-1, true)
    field.hover = run % 4
    for (let frames = 0; frames < 20; frames++) step(-1, false)
    field.hover = -1
    const interrupt = 5 + Math.floor(random() * 70)
    for (let frames = 0; frames < interrupt && field.open !== 1; frames++) step(run % 4, true)
    for (let frames = 0; frames < 1000 && field.open !== 0; frames++) step(-1, true)
  }
  expect(tail).toBeGreaterThan(0)
  expect(alone).toBe(0)
  // Four sessions, their hovers sampled whole: about 1 s locally, longer on a CI runner under coverage.
}, 60_000)

test('in flight the shore is drawn where the floor begins, to within what a coarse cell allows, at any Gravity Warp', () => {
  // The floor is filled to the shore while the camera moves, so the shore has to be where the ground says it is. A 4 px
  // cell interpolates 1 / r linearly, which on the 76 px shore errs by up to (4 px)² / (4 · 76 px) ≈ .053 px.
  for (const warp of [0, .58, 1]) {
    for (const selected of [1, 2]) {
      const field = createField()
      settleField(field, { ...rest, warp }, 0)
      let worst = 0
      let frames = 0
      for (let step = 0; step < 240 && field.open !== 1; step++) {
        stepField(field, { ...rest, warp, selected }, step * FRAME_MS, FRAME_MS)
        if (field.stride < 2) continue
        frames++
        // Depth is shore / radius on screen, so near the shore a px of radius is 1 / shore of depth.
        const { data, count } = field.shore
        for (let at = 0; at < count * 4; at += 2) worst = Math.max(worst, Math.abs(depthAt(field, data[at], data[at + 1]) - (1 - 1e-4)) * shoreRadius(field))
      }
      expect(frames).toBeGreaterThan(20)
      expect(worst, `warp ${warp}, module ${selected}`).toBeLessThan((2 * CELL) ** 2 / (4 * HORIZON) * 1.1)
    }
  }
  // Six falls, every shore point checked against the ground: under a second locally, about 6 s on a CI runner under coverage.
}, 60_000)

test('the shore always closes on itself round the floor alone: every end of one of its segments is the end of another, at rest and in flight', () => {
  // The floor is filled from the shore's segments joined end to end: a cell that dropped its piece of the shore would open
  // it. Calm ground, and the wildest there is: full Gravity Warp under stress, a spike's ripples running out through the
  // shore while the probe presses along it. Each falls in and is called off after 25 frames, or lands and climbs out.
  const odd = (field: ReturnType<typeof createField>) => {
    const ends = new Map<string, number>()
    const { data, count } = field.shore
    for (let at = 0; at < count * 4; at += 2) ends.set(data[at] + ',' + data[at + 1], (ends.get(data[at] + ',' + data[at + 1]) ?? 0) + 1)
    return [...ends.values()].some((times) => times % 2)
  }
  let broken = 0
  let still = 0
  let coarse = 0
  // A ripple's trough near the singularity is floor too: no false shore is drawn inside the floor, to cut a hole in it.
  let holes = 0
  const hollow = (field: ReturnType<typeof createField>) => {
    const { data, count } = field.shore
    for (let at = 0; at < count * 4; at += 2) if (Math.hypot(data[at] - field.core.x, data[at + 1] - field.core.y) < shoreRadius(field) * .6) return true
    return false
  }
  // [levels, wild, where the probe starts round the shore in degrees, frames before the fall is called off]. At 48 levels
  // the wild ground at 180° opened the shore three times, once in flight, where a cliff cell dropped its piece of it.
  const cases = [[8, false, 0, 90], [48, false, 0, 90], [8, true, 180, 25], [48, true, 180, 25], [48, true, 180, 90]] as const
  for (const [levels, wild, angle, interrupt] of cases) {
    const inputs = { ...rest, levels, warp: wild ? 1 : 0, stress: wild, drift: .28 }
    const field = createField()
    settleField(field, inputs, 0)
    if (odd(field)) broken++
    field.pointerInside = true
    for (let step = 0; step < 220; step++) {
      const turn = (angle + step * 3) * Math.PI / 180
      const reach = shoreRadius(field) + Math.sin(step * .3) * 6
      field.pointer = { x: field.core.x + Math.cos(turn) * reach, y: field.core.y + Math.sin(turn) * reach }
      if (wild && step % 37 === 0) emitRipple(field, 15)
      stepField(field, { ...inputs, selected: step >= 20 && step < 20 + interrupt ? 1 : -1 }, step * FRAME_MS, FRAME_MS)
      if (odd(field)) broken++
      if (hollow(field)) holes++
      if (field.stride > 1) coarse++
      else still++
    }
  }
  expect(still).toBeGreaterThan(300)
  expect(coarse).toBeGreaterThan(300)
  expect(broken).toBe(0)
  expect(holes).toBe(0)
  // 1,100 frames, the wild ones sampled whole at rest: about 2 s locally, longer on a CI runner under coverage.
}, 60_000)

test('every fork drawn obeys Rall\'s 3/2 power rule, at every Arborisation', () => {
  let forks = 0
  for (const arbor of [18, 65, 100]) {
    for (const cell of createTissue(arbor).cells) {
      const { pieces } = cell
      // Every dendritic piece that starts where another ends: the drawn widths of a parent's last piece
      // and its daughters' first pieces, read from what the renderer draws.
      const starts = new Map<string, number[]>()
      for (let at = 0; at < pieces.length; at += 7) {
        if (pieces[at + 6] & 1) continue
        const key = `${pieces[at]} ${pieces[at + 1]}`
        starts.set(key, [...starts.get(key) ?? [], pieces[at + 4]])
      }
      for (let at = 0; at < pieces.length; at += 7) {
        const daughters = starts.get(`${pieces[at + 2]} ${pieces[at + 3]}`) ?? []
        if (pieces[at + 6] & 1 || daughters.length < 2) continue
        forks++
        // Within the pen's pressure, which swells and eases slowly along the path.
        expect(daughters.reduce((sum, d) => sum + d ** 1.5, 0) / pieces[at + 4] ** 1.5).toBeGreaterThan(.88)
        expect(daughters.reduce((sum, d) => sum + d ** 1.5, 0) / pieces[at + 4] ** 1.5).toBeLessThan(1.12)
        for (const d of daughters) expect(d).toBeLessThan(pieces[at + 4])
      }
      for (const [parent, ...daughters] of cell.forks) expect(daughters.reduce((sum, d) => sum + d ** 1.5, 0)).toBeCloseTo(parent ** 1.5, 9)
    }
  }
  expect(forks).toBeGreaterThan(200)
})

test('impulses run from dendrite to soma to axon, and an axon keeps its calibre', () => {
  const tissue = createTissue()
  let checked = 0
  for (const [index, cell] of tissue.cells.entries()) {
    settleTissue(tissue, { selected: index === AGENT ? -1 : index, impregnation: 44, velocity: 53, stress: false, firing: 0 }, 0)
    const { pieces } = cell
    for (const spacing of [isochrone(15), isochrone(53), isochrone(100)]) {
      const marks = arrows(cell, spacing)
      for (let at = 0; at < marks.length; at += 4) {
        const piece = pieces.findIndex((_, start) => start % 7 === 0 && pieces[start + 2] === marks[at] && pieces[start + 3] === marks[at + 1])
        const outward = { x: pieces[piece + 2] - pieces[piece], y: pieces[piece + 3] - pieces[piece + 1] }
        // Path distance from the soma grows along a piece: on an axon the arrow points that way, on a dendrite back.
        const along = (marks[at + 2] * outward.x + marks[at + 3] * outward.y) / Math.hypot(outward.x, outward.y)
        expect(along).toBeCloseTo(pieces[piece + 6] & 1 ? 1 : -1, 9)
        checked++
      }
    }
    // Past its hillock the axon keeps one calibre; a collateral is a finer thread, .8 at the shoulders of
    // each varicosity and 1.9 to 2.4 px across at its middle.
    for (let start = 0; start < pieces.length; start += 7) {
      if (pieces[start + 6] === 3 && pieces[start + 5] > 6 * STEP) expect(pieces[start + 4]).toBe(.8)
      if (pieces[start + 6] === 1) expect([.55, .8].includes(pieces[start + 4]) || pieces[start + 4] >= 1.9 && pieces[start + 4] <= 2.4).toBe(true)
    }
  }
  expect(checked).toBeGreaterThan(40)
})

test('a collateral\'s varicosities read at arm\'s length: three times its thread, 12 to 15 px apart', () => {
  let collaterals = 0
  const gaps: number[] = []
  for (const arbor of [18, 65, 100]) {
    for (const cell of createTissue(arbor).cells) {
      const { pieces } = cell
      // Each run of collateral pieces drawn end to end, as the renderer draws it.
      let run: number[] = []
      const check = () => {
        if (run.length >= 10 * 7) {
          collaterals++
          const widths = run.filter((_, at) => at % 7 === 4)
          expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThanOrEqual(3.4)
          // Along one branch 12 to 15 px apart; never nearer across a fork, where the daughter starts its own count.
          const peaks = run.filter((_, at) => at % 7 === 5 && run[at - 1] >= 1.9)
          for (let k = 1; k < peaks.length; k++) {
            gaps.push(peaks[k] - peaks[k - 1])
            expect(peaks[k] - peaks[k - 1]).toBeGreaterThanOrEqual(12 - 1e-9)
          }
        }
        run = []
      }
      for (let at = 0; at < pieces.length; at += 7) {
        if (pieces[at + 6] !== 1 || run.length && (pieces[at] !== run.at(-5) || pieces[at + 1] !== run.at(-4))) check()
        if (pieces[at + 6] === 1) run.push(...pieces.slice(at, at + 7))
      }
      check()
    }
  }
  expect(collaterals).toBeGreaterThan(30)
  expect(gaps.filter((gap) => gap <= 15 + 1e-9).length / gaps.length).toBeGreaterThan(.85)
})

test('the core\'s axon leaves the base of its pyramid alone: no dendrite comes within 6 px of its first 60 px', () => {
  for (const arbor of [18, 65, 100]) {
    const { pieces } = createTissue(arbor).cells[AGENT]
    const segment: number[][] = []
    for (let at = 0; at < pieces.length; at += 7) if (pieces[at + 6] === 3 && pieces[at + 5] <= 60) segment.push([pieces[at + 2], pieces[at + 3]])
    expect(segment.length).toBe(20)
    let nearest = Infinity
    for (let at = 0; at < pieces.length; at += 7) {
      if (pieces[at + 6] & 1) continue
      for (const [x, y] of segment) nearest = Math.min(nearest, Math.hypot(pieces[at + 2] - x, pieces[at + 3] - y), Math.hypot(pieces[at] - x, pieces[at + 1] - y))
    }
    expect(nearest, `Arborisation ${arbor}`).toBeGreaterThan(6)
  }
})

test('each cell grows in its own layer, inside the section, around every other soma and every letter', () => {
  for (const arbor of [18, 100]) {
    for (const [index, cell] of createTissue(arbor).cells.entries()) {
      const floor = index === AGENT ? FOOT : WHITE
      for (let start = 0; start < cell.pieces.length; start += 7) {
        for (const [x, y] of [[cell.pieces[start], cell.pieces[start + 1]], [cell.pieces[start + 2], cell.pieces[start + 3]]]) {
          expect(y).toBeLessThanOrEqual(floor)
          expect(y).toBeGreaterThanOrEqual(PIA)
          // No process comes within 24 px of either edge of the slide.
          expect(x).toBeGreaterThanOrEqual(EDGE)
          expect(x).toBeLessThanOrEqual(SECTION.width - EDGE)
          SOMATA.forEach((soma, other) => { if (other !== index) expect(Math.hypot(x - soma.x, y - soma.y)).toBeGreaterThan(20) })
          for (const letter of LETTERS) expect(Math.hypot(x - letter.x, y - letter.y)).toBeGreaterThan(14)
        }
      }
    }
  }
})

test('a pyramidal soma narrows without a waist from its middle to its apex', () => {
  let pyramids = 0
  for (const cell of createTissue().cells) {
    const [degrees, , kind] = cell.spec.stems[0]
    if (kind) continue
    pyramids++
    const a = degrees * Math.PI / 180
    // Each outline point by its distance along the apical axis, s, and its half width across it, t.
    const points: number[][] = []
    for (let at = 0; at < cell.soma.length; at += 2) {
      const [dx, dy] = [cell.soma[at] - cell.spec.x, cell.soma[at + 1] - cell.spec.y]
      points.push([dx * Math.cos(a) + dy * Math.sin(a), Math.abs(-dx * Math.sin(a) + dy * Math.cos(a))])
    }
    const upper = points.filter(([s]) => s >= 0).sort((p, q) => p[0] - q[0])
    expect(upper.length).toBeGreaterThan(10)
    for (let at = 1; at < upper.length; at++) expect(upper[at][1]).toBeLessThanOrEqual(upper[at - 1][1] + 1e-9)
    // The apex is no wider than the trunk it runs on into, and the base is the widest part.
    expect(upper.at(-1)![1]).toBeLessThan(cell.spec.stems[0][1])
    expect(Math.max(...points.map(([, t]) => t))).toBeGreaterThan(cell.spec.r)
  }
  expect(pyramids).toBe(4)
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
  // Every bed through folding, faulting, waves and excavation: about 1.1 s locally under coverage, about as long as
  // the FieldOS sweeps that have taken over 5 s on a slow CI runner.
}, 60_000)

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
