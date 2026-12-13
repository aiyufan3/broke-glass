import { BEADS, BINS, DOME, FLOOR, GLARE, LEVEL, RADIUS, RAYS, SATURATE, SCATTER, SUN_X, SURFACE, UNLIT, WATER, ZENITH, air, beadFilm, bed, descent, encode, exposure, film, fresnel, glare, heightAt, magnification, meniscus, mirrorTurn, orbView, refraction, sea, shore, sky, sunlight, sunshare, transmittance } from './water'
import type { AeroInputs, Water } from './water'

const W = SURFACE.width
const H = SURFACE.height
const DEPTH = FLOOR - LEVEL
const PITCH = W / RAYS
/** Bins across the tank and its mirror image, at each landing depth. */
const FOLD = BINS * 2
/** The sky band: tall enough to show behind the deepest trough the spill allows, once its last row is carried down. */
const BAND = 300
/** Beam rows: the still waterline, then the four landing depths. */
const ROWS = 5
const TAU = Math.PI * 2
const RAD = Math.PI / 180
const RGB = [0, 1, 2]
/** Where the skin faces half way between the sun and the eye: 40 / √2 from the centre. */
const SKIN = RADIUS * Math.SQRT1_2
const STOPS = [0, .5, .75, .88, .94, .97, .99, .998, 1]
/** Of the mirror's look, from straight up to straight down, the share that still looks up through Snell's window: elevations above 41.4°. */
const EDGE = (1 - Math.sqrt(1 - WATER ** -2)) / 2
/** The meniscus's steep top, its face above the critical 41.4°: 1 − √((1 − 1 / 1.333) / (1 − sin 25°)) of its height. */
const LIP = .342
/** The camera's spread of a glint, sampled at these multiples of its clipped core: GLARE / r² falls to a level by 16. */
const SPREAD = [1, 1.5, 2, 3, 4, 6, 8, 12, 16]
/** Light that lands on the sand spreads about 8 px into it before its pattern is lost. */
const FADE = Array.from({ length: H - FLOOR }, (_, depth) => Math.exp(-depth / 8))
/** Stroke widths: a rising bubble's ring and a float's dome, and a bead's film. */
const RING = 1.2
const FILM = 1.5

// Shared by every instance: each frame paints the backdrop and lays it down inside the same call.
let backdrop: HTMLCanvasElement | undefined
let band: HTMLCanvasElement
let shafts: HTMLCanvasElement
let pixels: ImageData
let strip: ImageData
let beam: ImageData
let lut: Uint8Array
let lit = -1
let seaFill: CanvasGradient
let airInk = ''
let deepInk = ''
let lipInk = ''
let domeInk = ''
let share = 0
let slant = 0
const sand = [0, 0, 0]
const beamInk: number[] = []
const filmInk: string[] = []
/** Each orb's skin at the index it is drawn with: the controls' index at rest, air while it floats. */
const rims = new Map<number, CanvasGradient>()
/** What a mirror rim and a glint show at each whole pixel of depth. */
const looks = new Map<number, [CanvasGradient, CanvasGradient, number]>()

/** An encoded colour, `r,g,b`, of a light given per channel. */
const ink = (light: (channel: number) => number) => RGB.map((channel) => encode(light(channel))).join()

/** The sky, the shore and the sun's glare, summed per pixel in linear light, then encoded once. */
function paintBand(altitude: number) {
  const { data } = pixels
  const sunY = LEVEL - (LEVEL - ZENITH) * altitude / 90
  const leaf = RGB.map((channel) => shore(altitude, channel))
  const flare = RGB.map((channel) => GLARE * exposure(altitude) * sunlight(altitude, channel))
  const row = [0, 0, 0]
  for (let y = 0; y < BAND; y++) {
    const view = 90 * Math.max(0, LEVEL - Math.max(ZENITH, y)) / (LEVEL - ZENITH)
    for (const channel of RGB) row[channel] = sky(altitude, view, channel)
    for (let x = 0; x < W; x++) {
      // The shore is one arc, its edge anti-aliased in linear light.
      const cover = Math.min(1, Math.max(0, 620.5 - Math.hypot(x + .5 - 96, y + .5 - 843)))
      const spread = Math.max(.25, (x + .5 - SUN_X) ** 2 + (y + .5 - sunY) ** 2)
      const at = (y * W + x) * 4
      for (const channel of RGB) data[at + channel] = lut[Math.min(4095, (row[channel] * (1 - cover) + leaf[channel] * cover + flare[channel] / spread) * 4095 + .5 | 0)]
      data[at + 3] = 255
    }
  }
  band.getContext('2d')?.putImageData(pixels, 0, 0)
}

/** Everything the sun decides is worked out once per change, never per frame. */
function expose(context: CanvasRenderingContext2D, altitude: number) {
  if (altitude === lit) return
  lit = altitude
  paintBand(altitude)
  seaFill = context.createLinearGradient(0, LEVEL, 0, FLOOR)
  for (let stop = 0; stop < 5; stop++) seaFill.addColorStop(stop / 4, `rgb(${ink((channel) => sea(altitude, DEPTH * stop / 4, channel))})`)
  airInk = ink((channel) => air(altitude, channel))
  const deep = (channel: number) => UNLIT * sea(altitude, DEPTH, channel)
  deepInk = `rgb(${ink(deep)})`
  // The steep top of the meniscus, where a level ray meets its face at 25° to 48° from the water side: what leaves the
  // water there runs down to the far surface at grazing and sees the low sky in it; the rest goes down to the unlit depth.
  lipInk = `rgb(${ink((channel) => {
    let light = 0
    for (let incidence = 25.5; incidence < 48; incidence++) {
      const out = 1 - fresnel(Math.cos(incidence * RAD), 1 / WATER)
      const dip = Math.asin(WATER * Math.sin(incidence * RAD)) / RAD - incidence
      const far = fresnel(Math.sin(dip * RAD), WATER)
      light += out * far * sky(altitude, dip, channel) + (1 - out * far) * deep(channel)
    }
    return light / 23
  })})`
  domeInk = `rgb(${ink((channel) => sky(altitude, 30, channel))})`
  for (let row = 0; row < ROWS; row++) {
    // A shaft carries the sunlight left at its depth.
    for (const channel of RGB) beamInk[row * 3 + channel] = encode(SCATTER * sunlight(altitude, channel) * descent(altitude, DEPTH * row / 4, channel))
  }
  for (const channel of RGB) sand[channel] = bed(altitude, channel)
  // A bead is a film over the dark band: it returns a few per cent of the sky.
  for (let age = 0; age < BEADS; age++) filmInk[age] = `rgb(${ink((channel) => deep(channel) + sky(altitude, 90, channel) * film(800 * .8 ** age, channel))})`
  share = sunshare(altitude)
  slant = Math.tan(refraction(altitude))
  rims.clear()
  looks.clear()
}

/** What a sphere's skin reflects at each impact parameter: nothing at index 1, everything past the critical one. */
function rim(context: CanvasRenderingContext2D, index: number) {
  let fill = rims.get(index)
  if (!fill) {
    if (rims.size > 7) rims.clear()
    fill = context.createRadialGradient(0, 0, 0, 0, 0, 1)
    for (const stop of STOPS) {
      const impact = stop * Math.min(1, index)
      // The skin shows the light that entered the water, seen through none, so an orb holds its outline at any depth.
      fill.addColorStop(stop, `rgba(${airInk},${fresnel(Math.sqrt(1 - impact * impact), index).toFixed(3)})`)
    }
    rims.set(index, fill)
  }
  return fill
}

/**
 * What an orb's mirror rim and the sun's image on its skin show at a depth, in unit coordinates: the mirror's y is the
 * vertical direction cosine of the ray it reflects. Past the critical impact parameter a level ray turns through
 * 180° − 2i: up through Snell's window it sees the sky above the water at 30°, level the water at its own depth, down
 * the unlit depth. The sun's image has come down the same water as the wall's light: its core is where it clips, and
 * the camera spreads it as GLARE / r², added in linear light over the water.
 */
function look(context: CanvasRenderingContext2D, altitude: number, depth: number) {
  depth = Math.round(Math.max(0, depth))
  let found = looks.get(depth)
  if (!found) {
    if (looks.size > 63) looks.clear()
    const mirror = context.createLinearGradient(0, -1, 0, 1)
    const above = `rgb(${ink((channel) => sky(altitude, 30, channel) * transmittance(30) * descent(30, depth, channel))})`
    mirror.addColorStop(0, above)
    mirror.addColorStop(EDGE, above)
    mirror.addColorStop(.5, `rgb(${ink((channel) => sea(altitude, depth, channel))})`)
    mirror.addColorStop(1, deepInk)
    const light = RGB.map((channel) => sunlight(altitude, channel) * descent(altitude, depth, channel) / (sunlight(altitude, 1) * descent(altitude, depth, 1)))
    const water = sea(altitude, depth, 0)
    const core = encode(light[0])
    const halo = context.createRadialGradient(0, 0, 0, 0, 0, 16)
    for (const spread of SPREAD) {
      const alpha = spread < 16 ? Math.min(1, (encode(water + light[0] / spread ** 2) - encode(water)) / (core - encode(water) || 1)) : 0
      halo.addColorStop(spread / 16, `rgba(${ink((channel) => light[channel])},${alpha.toFixed(3)})`)
    }
    found = [mirror, halo, descent(altitude, depth, 1)]
    looks.set(depth, found)
  }
  return found
}

/** The waterline through the 192 samples, flat to the walls. */
function waterline(context: CanvasRenderingContext2D, eta: Float32Array) {
  context.beginPath()
  context.moveTo(0, LEVEL - eta[0])
  for (let ray = 0; ray < RAYS; ray++) context.lineTo((ray + .5) * PITCH, LEVEL - eta[ray])
  context.lineTo(W, LEVEL - eta[RAYS - 1])
}

function paintBackdrop(context: CanvasRenderingContext2D, water: Water) {
  const { eta, floor, flux } = water
  context.drawImage(band, 0, 0)
  // The far bank carries on below the band: its last row is shore and level sky across the whole width.
  context.drawImage(band, 0, BAND - 1, W, 1, 0, BAND, W, 60)
  waterline(context, eta)
  context.lineTo(W, FLOOR)
  context.lineTo(0, FLOOR)
  context.fillStyle = seaFill
  context.fill()
  // Each depth's bins hold the flux that entered: normalised, 1 is flat water. Row 0 is the still waterline. A shaft
  // column stands on the floor at x and leans toward the sun, so row k reads its depth where the column crosses it.
  const scale = FOLD / (flux || 1)
  for (let x = 0; x < W * 2; x++) {
    for (let row = 0; row < ROWS; row++) {
      let caustic = 1
      if (row) {
        const u = (x + .5 + (DEPTH - DEPTH * row / 4) * slant) / W * BINS - .5
        let bin = Math.floor(u)
        const part = u - bin
        bin -= FOLD * Math.floor(bin / FOLD)
        const block = (row - 1) * FOLD
        caustic = (floor[block + bin] * (1 - part) + floor[block + (bin + 1) % FOLD] * part) * scale
      }
      const at = (row * W * 2 + x) * 4
      for (const channel of RGB) {
        beam.data[at + channel] = beamInk[row * 3 + channel]
        // The floor in section: the caustic lands on the sand's top and spreads into it, leaving the sand's mean light.
        if (row > 3 && x < W) {
          for (let depth = 0; depth < H - FLOOR; depth++) strip.data[(depth * W + x) * 4 + channel] = lut[Math.min(4095, sand[channel] * (1 + share * (caustic - 1) * FADE[depth]) * 4095 + .5 | 0)]
        }
      }
      beam.data[at + 3] = Math.min(255, 255 / SATURATE * caustic)
    }
  }
  // The shafts are the same light on its way down: the beam, sheared along the refracted sun, over the tank and its
  // mirror image. Rows fall 128.75 px apart, row 0 on the still waterline, and filtering spans the depths between.
  context.save()
  context.clip()
  context.transform(1, 0, -slant, 1, FLOOR * slant, 0)
  context.globalAlpha = share
  shafts.getContext('2d')?.putImageData(beam, 0, 0)
  context.drawImage(shafts, 0, .25, W * 2, 4.25, -W * 2, 225, W * 2, 547)
  context.drawImage(shafts, 0, .25, W * 2, 4.25, 0, 225, W * 2, 547)
  context.restore()
  context.putImageData(strip, 0, FLOOR)
}

/** The sun's image: a clipped core whose size goes with the light it carries, and the camera's spread around it. */
function glint(context: CanvasRenderingContext2D, x: number, y: number, radius: number, halo: CanvasGradient) {
  context.save()
  context.translate(x, y)
  context.scale(radius, radius)
  context.fillStyle = halo
  context.fillRect(-16, -16, 32, 32)
  context.restore()
}

function paintOrb(context: CanvasRenderingContext2D, source: HTMLCanvasElement, water: Water, inputs: AeroInputs, orb: number, lifted: boolean) {
  const { altitude } = inputs
  const [x, y, clear, index, lift] = orbView(water, inputs, orb)
  // At the index of water an orb at rest is not there: nothing is drawn, so nothing can show.
  if (!lift === lifted || Math.abs(index - 1) < 1e-3 && !lift) return
  const gain = magnification(index)
  context.save()
  context.beginPath()
  context.arc(x, y, RADIUS, 0, TAU)
  context.clip()
  if (lift) {
    // Floating, only what is under the waterline is in water: above it the orb is air in air.
    waterline(context, water.eta)
    context.lineTo(W, H)
    context.lineTo(0, H)
    context.clip()
  }
  if (RADIUS - clear > .5) {
    // Past the critical impact parameter the skin is a mirror: 100 % of what each ray turns to meet. A ray leaves level
    // at the silhouette and turns furthest at the critical impact, so each half-pixel ring reads the look at its own turn.
    const mirror = look(context, altitude, y - LEVEL)[0]
    for (let ring = RADIUS; ring > clear; ring -= .5) {
      const turn = mirrorTurn((ring - .25) / RADIUS)
      context.save()
      context.beginPath()
      context.arc(x, y, ring, 0, TAU)
      context.translate(x, y)
      context.scale(RADIUS, RADIUS / turn)
      context.fillStyle = mirror
      context.fill()
      context.restore()
    }
    context.beginPath()
    context.arc(x, y, clear, 0, TAU)
    context.clip()
  }
  // The ball lens: what lies one radius behind, scaled about the centre by its magnification.
  if (Math.abs(gain - 1) > 1e-3) context.drawImage(source, x - clear / gain, y - clear / gain, clear * 2 / gain, clear * 2 / gain, x - clear, y - clear, clear * 2, clear * 2)
  context.translate(x, y)
  context.scale(clear, clear)
  context.fillStyle = rim(context, index)
  context.fillRect(-1, -1, 2, 2)
  context.restore()
  if (lift) {
    // Above the waterline a float is a dome of water film in air. Near its silhouette the film is met at grazing and
    // mirrors the sky.
    context.save()
    waterline(context, water.eta)
    context.lineTo(W, 0)
    context.lineTo(0, 0)
    context.clip()
    context.beginPath()
    context.arc(x, y, RADIUS - 1.5, Math.PI, 0)
    context.globalAlpha = DOME
    context.lineWidth = RING
    context.strokeStyle = domeInk
    context.stroke()
    context.restore()
  }
  // Under water the sun comes down the refracted ray and reflects off the skin; a float's cap is a water film in air.
  const angle = refraction(altitude)
  const wetX = x + SKIN * Math.sin(angle)
  const wetY = y - SKIN * Math.cos(angle)
  if (wetY > LEVEL - heightAt(water, wetX)) {
    const [, halo, left] = look(context, altitude, wetY - LEVEL)
    glint(context, wetX, wetY, glare(altitude, fresnel(Math.SQRT1_2, index) * transmittance(altitude) * left), halo)
  }
  const capX = x + SKIN * Math.cos(altitude * RAD)
  const capY = y - SKIN * Math.sin(altitude * RAD)
  if (capY < LEVEL - heightAt(water, capX)) glint(context, capX, capY, glare(altitude, 2 * fresnel(Math.SQRT1_2, WATER)), look(context, altitude, 0)[1])
}

/**
 * Paints the tank. Sky, water, shafts and floor go to a backdrop at one pixel per surface pixel: they are soft by
 * nature, and the orbs need them as a picture to refract. The backdrop is laid on the surface and the crisp marks
 * are drawn over it at the device's own ratio.
 */
export function paintAero(context: CanvasRenderingContext2D, water: Water, inputs: AeroInputs) {
  if (!backdrop) {
    backdrop = document.createElement('canvas')
    backdrop.width = W
    backdrop.height = H
    band = document.createElement('canvas')
    band.width = W
    band.height = BAND
    shafts = document.createElement('canvas')
    shafts.width = W * 2
    shafts.height = ROWS
    pixels = new ImageData(W, BAND)
    strip = new ImageData(W, H - FLOOR)
    strip.data.fill(255)
    beam = new ImageData(W * 2, ROWS)
    lut = new Uint8Array(4096)
    for (let level = 0; level < 4096; level++) lut[level] = encode(level / 4095)
  }
  const back = backdrop.getContext('2d')
  if (!back) return
  expose(back, inputs.altitude)
  paintBackdrop(back, water)
  context.drawImage(backdrop, 0, 0, W, H)
  for (let pass = 0; pass < 8; pass++) paintOrb(context, backdrop, water, inputs, pass % 4, pass > 3)

  const { beads, eta } = water
  // Bubbles on their way up are rings of air, 18 px apart, their skin in the light that entered the water as an orb's is.
  context.beginPath()
  for (let at = 0; at < BEADS * 4; at += 4) {
    const x = beads[at]
    const radius = beads[at + 1]
    const head = beads[at + 2]
    for (let depth = head; depth <= head + 36 * (radius - 2); depth += 18) {
      if (depth <= 0 || depth >= DEPTH) continue
      context.moveTo(x + radius, LEVEL + depth)
      context.arc(x, LEVEL + depth, radius, 0, TAU)
    }
  }
  context.lineWidth = RING
  context.strokeStyle = `rgb(${airInk})`
  context.stroke()
  // The meniscus climbs the glass above the water by its own height, and reaches a pixel under it to cover the
  // backdrop's softer edge. Below 41.4° its face mirrors the unlit depth; its steep top lets the low sky through.
  const height = meniscus(inputs.tension)
  context.save()
  context.translate(0, .5 - height / 2)
  waterline(context, eta)
  context.lineWidth = height + 1
  context.strokeStyle = deepInk
  context.stroke()
  context.translate(0, (LIP / 2 - .5) * height - .5)
  waterline(context, eta)
  context.lineWidth = LIP * height
  context.strokeStyle = lipInk
  context.stroke()
  context.restore()
  // Each impulse leaves a bead held in the meniscus. Its film drains with every impulse after it, and shows it.
  context.lineWidth = FILM
  for (let bead = 0; bead < BEADS; bead++) {
    const at = bead * 4
    if (beadFilm(water, bead) < 30 || beads[at + 2] > 0) continue
    context.beginPath()
    context.arc(beads[at], LEVEL - heightAt(water, beads[at]) - height / 2, beads[at + 1], 0, TAU)
    context.strokeStyle = filmInk[water.seq - beads[at + 3]]
    context.stroke()
  }
}
