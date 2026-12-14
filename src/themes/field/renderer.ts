import { CELL, COLS, CORE, HORIZON, NAME_REACH, ROWS, SURFACE, WORKSPACE, clamp01, shoreRadius, smooth, toScreen } from './potential'
import type { FieldState } from './potential'

/**
 * The ground's own tint: the plain is the sheet itself and stays so to within half a percent of the shore's depth,
 * where the floor is cut clean. Every other colour on the ground is the lamp's.
 */
const GROUND = [234, 228, 206]
const FLOOR = [22, 30, 38]
const WARM = [255, 248, 218]
const SHADOW = [96, 90, 138]
/** The ink every contour is drawn in, and the grains with them. */
const SEPIA = '#5c3d22'
const INK = '#1f1811'
const PALE = '#e8e1cf'
const PROBE = '#e8603a'
const RELIEF = 7
/**
 * The lamp's tone fades out over this many px from the sheet's edge, so no wall's shadow is cut off by it. The lines
 * fade out over the last 22 px, where the canvas is masked into the plain under it (field.css).
 */
const LAMP_EDGE = 70
const LETTER = '"Inter Variable", Inter, system-ui, sans-serif'
/** Half the height of the band a name is set in: the contours are knocked out across it. */
const BAND = 5.5
/** Grains are drawn only where they roll on the funnel: inside the circle its index contour at depth .28 makes at rest. */
const GRAIN_REACH = HORIZON / .28

type FieldView = { labels: readonly string[]; core: string; title: string; interval: string; hits: number[][] }
type Letter = [string, number, number, number]

/**
 * What the painter keeps of a field between frames, by the sampling (`version`) it was made from. It is keyed by the field
 * itself, so it is freed with the specimen.
 */
type Cache = {
  relief: OffscreenCanvas
  image: ImageData
  shaded: number
  layer?: OffscreenCanvas
  layered: number[]
  lines: Path2D[]
  lined: number
  lettered: number[]
  names: Letter[][]
  knockout: Path2D
  shore: Path2D
}
const caches = new WeakMap<FieldState, Cache>()

/**
 * Hillshade with Imhof's aerial perspective. The ground takes its tint from its depth, and its light from a lamp at
 * the upper left, 45° high, on the funnel of the singularity alone: it is the one modelled form on the sheet, and the
 * craters are drawn by their contours' weight. Lit walls turn warm, less so the deeper they lie, so nothing low is ever
 * lighter than the plain; walls turned away turn violet; flat ground, the plain and the floor, keeps its tint exactly.
 */
function paintRelief(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, state: FieldState, cache: Cache) {
  const { relief, image } = cache
  if (cache.shaded !== state.version) {
    // A probe that moved changes only the cells round it: only those are shaded again, a cell wider for the slope.
    const [first, top, last, bottom] = cache.shaded === state.version - 1 && state.dirty
      ? [Math.max(0, state.dirty[0] - 1), Math.max(0, state.dirty[1] - 1), Math.min(COLS - 1, state.dirty[2] + 1), Math.min(ROWS - 1, state.dirty[3] + 1)]
      : [0, 0, COLS - 1, ROWS - 1]
    cache.shaded = state.version
    const { depth, core, zoom } = state
    // The wall's slope as the lamp sees it: d = shore / r round the singularity, drawn a little gentler once fallen in.
    const scale = -RELIEF * 76 * HORIZON * zoom ** -.6
    // Fallen in, the lamp's tone gives way: the floor has no shadow ringed round it, and its walls are drawn by their index contours.
    const lamp = 1 - clamp01(state.open)
    for (let row = top; row <= bottom; row++) {
      const y = row * CELL
      const gy = (y - core.y) / zoom
      for (let column = first, index = row * COLS + first; column <= last; column++, index++) {
        const here = Math.min(1, depth[index])
        const x = column * CELL
        const gx = (x - core.x) / zoom
        const radius = Math.max(HORIZON, Math.sqrt(gx * gx + gy * gy))
        // The tone keeps to the funnel's wall: it fades out where the wall flattens into the plain, at a quarter of the
        // well's depth, and toward the sheet's edge, so no shadow is cut along it. Off the wall the lamp is not asked.
        const reach = here < 1 && radius < 4 * HORIZON ? lamp * smooth(clamp01((HORIZON / radius - .25) / .35)) * smooth(clamp01(Math.min(x, SURFACE.width - x, y, SURFACE.height - y) / LAMP_EDGE)) : 0
        let shade = 0
        if (reach) {
          // A cliff is drawn no steeper than about 63°, so the wall that faces the lamp still catches it.
          const slope = scale / radius ** 3 / Math.sqrt(1 + (scale / radius ** 3) ** 2 * (gx * gx + gy * gy) / 4)
          const dx = slope * gx
          const dy = slope * gy
          // The surface is z = −scale · depth, so its normal leans down the slope: (∂d/∂x, ∂d/∂y, 1). The lamp is (−½, −½, √½).
          shade = (Math.SQRT1_2 - (dx + dy) / 2) / Math.sqrt(dx * dx + dy * dy + 1) - Math.SQRT1_2
        }
        const toward = shade > 0 ? WARM : SHADOW
        // Gentle ground barely takes the lamp; a wall takes it fully. Low ground never lights above the plain.
        const weight = reach * Math.min(1, shade > 0 ? (shade * 2.3 * (1 - here) ** 2) ** 1.2 : Math.min(.82, (-shade * 1.22) ** 3))
        const floor = Math.max(0, here - .995) * 200
        for (let channel = 0; channel < 3; channel++) {
          const tint = GROUND[channel] + (FLOOR[channel] - GROUND[channel]) * floor
          image.data[index * 4 + channel] = tint + (toward[channel] - tint) * weight
        }
        image.data[index * 4 + 3] = 255
      }
    }
    relief.getContext('2d')!.putImageData(image, 0, 0, first, top, last - first + 1, bottom - top + 1)
  }
  ctx.drawImage(relief, -CELL / 2, -CELL / 2, COLS * CELL, ROWS * CELL)
}

/**
 * Contours in the manner of Tanaka's illuminated contours, in ink: a line on a slope that faces the
 * lamp is drawn fine and faint, one on a slope turned away from it heavier and darker.
 * `facing` is the cosine between the slope's fall line and the direction of the lamp. Built once per sampling,
 * as 32 paths: minor and index, each in sixteen weights.
 */
function contours(state: FieldState, cache: Cache, box: number[] | null) {
  if (cache.lined === state.version && !box) return cache.lines
  cache.lined = box ? -1 : state.version
  const { depth } = state
  const lines = Array.from({ length: 32 }, () => new Path2D())
  ;[state.minor, state.major].forEach(({ data, count }, set) => {
    for (let index = 0; index < count * 4; index += 4) {
      if (box && (data[index] < box[0] - 2 || data[index] > box[2] + 2 || data[index + 1] < box[1] - 2 || data[index + 1] > box[3] + 2)) continue
      const cell = Math.round((data[index + 1] + data[index + 3]) / 2 / CELL) * COLS + Math.round((data[index] + data[index + 2]) / 2 / CELL)
      const dx = depth[cell + 1] - depth[cell - 1] || 0
      const dy = depth[cell + COLS] - depth[cell - COLS] || 0
      // Sixteen weights, each step too fine to see, so a weight turns round a well with no seam.
      const path = lines[set * 16 + Math.min(15, Math.floor((1 + (dx + dy) * Math.SQRT1_2 / (Math.hypot(dx, dy) || 1)) * 8))]
      path.moveTo(data[index], data[index + 1])
      path.lineTo(data[index + 2], data[index + 3])
    }
  })
  return cache.lines = lines
}

/** A letter's place on a name line: the point `arc` px along it and the line's direction there. */
function along(line: Float32Array, arc: number) {
  const at = Math.min(NAME_REACH * 2 - 2, Math.max(2, NAME_REACH + arc))
  const index = Math.floor(at)
  const t = at - index
  const x = line[index * 2] + (line[index * 2 + 2] - line[index * 2]) * t
  const y = line[index * 2 + 1] + (line[index * 2 + 3] - line[index * 2 + 1]) * t
  return [x, y, Math.atan2(line[index * 2 + 5] - line[index * 2 - 3], line[index * 2 + 4] - line[index * 2 - 4])]
}

/** A name set centred on a line: `place` gives the point and direction `arc` px along it; each letter is set where its middle falls. */
function layOut(ctx: CanvasRenderingContext2D, text: string, track: number, place: (arc: number) => number[]): Letter[] {
  const letters = [...text]
  const widths = letters.map((letter) => ctx.measureText(letter).width + track)
  let arc = -widths.reduce((sum, width) => sum + width, 0) / 2
  return letters.map((letter, index) => {
    const [x, y, angle] = place(arc + widths[index] / 2)
    arc += widths[index]
    return [letter, x, y, angle]
  })
}

/** Along the inside of a circle, reading over the top. */
const round = (cx: number, cy: number, radius: number) => (arc: number) => [cx + Math.sin(arc / radius) * radius, cy - Math.cos(arc / radius) * radius, arc / radius]

/** The band a set name occupies, as a polygon round its letters: the contours are knocked out across it. */
function band(path: Path2D, letters: Letter[], half: number) {
  const points = letters.map(([, x, y, angle], index) => {
    const reach = index ? index === letters.length - 1 ? 7 : 0 : -7
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, -Math.sin(angle) * half, Math.cos(angle) * half]
  })
  points.forEach(([x, y, nx, ny], index) => index ? path.lineTo(x + nx, y + ny) : path.moveTo(x + nx, y + ny))
  for (const [x, y, nx, ny] of points.reverse()) path.lineTo(x - nx, y - ny)
  path.closePath()
}

/** Sets each letter at its place, turned to its line; `slant` is a drawn italic, so every canvas path sets it alike. */
function set(ctx: CanvasRenderingContext2D, letters: Letter[], slant = 0) {
  for (const [letter, x, y, angle] of letters) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.transform(1, 0, slant, 1, 0, 0)
    ctx.fillText(letter, 0, 0)
    ctx.restore()
  }
}

/**
 * Each grain as the path it came along, tapering and fading behind it, in the contours' own ink and no heavier than an
 * index contour: a flick of the graver. Only on the funnel, and gone with the names once the viewer falls. At rest it leaves none.
 */
function paintGrains(ctx: CanvasRenderingContext2D, state: FieldState, home: number) {
  const { length } = state.grains[0].trail
  ctx.strokeStyle = SEPIA
  for (let point = 2; point < length; point += 2) {
    const fade = 1 - point / length
    ctx.globalAlpha = .8 * fade * home
    ctx.lineWidth = .3 + .7 * fade
    ctx.beginPath()
    for (const { trail } of state.grains) {
      if (Math.hypot(trail[point] - CORE.x, trail[point + 1] - CORE.y) > GRAIN_REACH) continue
      const from = toScreen(state, trail[point - 2], trail[point - 1])
      const to = toScreen(state, trail[point], trail[point + 1])
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(to.x, to.y)
    }
    ctx.stroke()
  }
}

export function paintField(ctx: CanvasRenderingContext2D, state: FieldState, view: FieldView) {
  let cache = caches.get(state)
  if (!cache) {
    const relief = new OffscreenCanvas(COLS, ROWS)
    caches.set(state, cache = { relief, image: relief.getContext('2d')!.createImageData(COLS, ROWS), shaded: -1, layered: [], lines: [], lined: -1, lettered: [], names: [], knockout: new Path2D(), shore: new Path2D() })
  }
  ctx.globalAlpha = 1
  // A grain at rest is a segment of no length: with butt ends it leaves no mark.
  ctx.lineCap = 'butt'
  const open = clamp01(state.open)
  // The lettering is gone before the floor can reach it: names are set on the ground the viewer is leaving.
  const home = Math.max(0, 1 - open / .15)
  // The tool shows once the viewer has landed on the floor, and goes on the same curve as the viewer climbs out.
  const landed = clamp01((open - .85) * 6.7)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Names, the bands knocked out under them and the shore change only when the ground is sampled again, or the face
  // the names are set in has loaded since.
  ctx.font = `440 8.4px ${LETTER}`
  const em = ctx.measureText('M').width
  if (cache.lettered[0] !== state.version || cache.lettered[1] !== em) {
    cache.lettered = [state.version, em]
    const knockout = cache.knockout = new Path2D()
    cache.names = home ? state.names.map((line, index) => layOut(ctx, view.labels[index].toUpperCase(), 3.1, (arc) => along(line, arc))) : []
    cache.names.forEach((letters, index) => {
      band(knockout, letters, BAND)
      // The name's box along its chord, with 10 px round every glyph: the launcher reaches over all of it.
      const [, x0, y0] = letters[0]
      const angle = Math.atan2(letters[letters.length - 1][2] - y0, letters[letters.length - 1][1] - x0)
      const [u, v] = [Math.cos(angle), Math.sin(angle)]
      const along = letters.map(([, x, y]) => (x - x0) * u + (y - y0) * v)
      const across = letters.map(([, x, y]) => (y - y0) * u - (x - x0) * v)
      const [a0, a1, c0, c1] = [Math.min(...along) - 10, Math.max(...along) + 10, Math.min(...across) - 10, Math.max(...across) + 10]
      view.hits[index] = [x0 + u * (a0 + a1) / 2 - v * (c0 + c1) / 2, y0 + v * (a0 + a1) / 2 + u * (c0 + c1) / 2, angle, a1 - a0, c1 - c0]
    })
    if (home) {
      // The sheet's margin under the map: its name and the equidistance the contours are drawn at.
      ctx.font = `440 7px ${LETTER}`
      ctx.letterSpacing = '1.6px'
      const margin = [ctx.measureText('FIELDOS').width, ctx.measureText(view.interval).width]
      ctx.letterSpacing = '0px'
      knockout.rect(18, 800, margin[0] + 12, 12)
      knockout.rect(SURFACE.width - 30 - margin[1], 800, margin[1] + 12, 12)
    }
    // Fallen in, Climb out is lettered on the lit wall below the floor: the contours are knocked out across it too.
    if (landed) knockout.rect(WORKSPACE.x - 60, WORKSPACE.y + 168, 120, 16)
    // The shore is cut clean: the floor's edge is a line, not the blur of the grid it was sampled on.
    const shore = cache.shore = new Path2D()
    for (let index = 0; index < state.shore.count * 4; index += 4) {
      shore.moveTo(state.shore.data[index], state.shore.data[index + 1])
      shore.lineTo(state.shore.data[index + 2], state.shore.data[index + 3])
    }
  }

  // The ground and its contours are laid into one layer when they are sampled again, and every frame lays that down in
  // one piece. A frame where only the probe moved lays again only the cells round it. Until the camera has come to rest
  // on the floor or on the plain, the layer is laid at half a dense screen's resolution; it lands sharp.
  const { a } = ctx.getTransform()
  const ratio = a < 2 || !(state.open % 1) ? a : a / 2
  const [width, height] = [ctx.canvas.width, ctx.canvas.height].map((size) => Math.ceil(size * ratio / a))
  if (cache.layer?.width !== width || cache.layer.height !== height) [cache.layer, cache.layered] = [new OffscreenCanvas(width, height), []]
  const { layer, layered } = cache
  if (layered[0] !== state.version || layered[1] !== ratio) {
    const box = layered[0] === state.version - 1 && layered[1] === ratio && state.dirty?.map((cell, at) => (cell + (at < 2 ? -1 : 1)) * CELL)
    cache.layered = [state.version, ratio]
    const sheet = layer.getContext('2d')!
    sheet.setTransform(ratio, 0, 0, ratio, 0, 0)
    sheet.save()
    if (box) {
      sheet.beginPath()
      sheet.rect(box[0], box[1], box[2] - box[0], box[3] - box[1])
      sheet.clip()
    }
    sheet.globalAlpha = 1
    paintRelief(sheet, state, cache)
    sheet.strokeStyle = SEPIA
    contours(state, cache, box || null).forEach((path, index) => {
      const weight = index % 16
      sheet.lineWidth = (index < 16 ? 1 : 1.5) * (.35 + weight * .07)
      // The intermediate contours give way as the viewer falls: on the floor's walls only the index contours stand.
      sheet.globalAlpha = (index < 16 ? .62 * Math.max(0, 1 - open * 2.5) : .8) * (.55 + weight * .03)
      if (sheet.globalAlpha) sheet.stroke(path)
    })
    // Under lettering the contours are knocked out: the ground is laid again across its band, as a map masks its names.
    // It is part of the layer, so a still frame does not lay it again.
    if (home || landed) {
      sheet.clip(cache.knockout)
      sheet.globalAlpha = home || landed
      paintRelief(sheet, state, cache)
    }
    sheet.restore()
  }
  // At rest the layer is laid 1:1; in the fall each of its pixels is drawn as a block, which is cheaper than filtering it.
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(layer, 0, 0, width / ratio, height / ratio)
  if (home) paintGrains(ctx, state, home)
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#161e26'
  ctx.lineWidth = 3.4
  // Round ends: a shore stroked piece by piece shows no notch at its joints.
  ctx.lineCap = 'round'
  ctx.stroke(cache.shore)

  const shore = shoreRadius(state)
  if (home) {
    ctx.globalAlpha = home
    ctx.fillStyle = INK
    ctx.font = `440 8.4px ${LETTER}`
    cache.names.forEach((letters) => set(ctx, letters))
    ctx.font = `440 7px ${LETTER}`
    ctx.letterSpacing = '1.6px'
    ctx.textAlign = 'left'
    ctx.fillText('FIELDOS', 24, 806)
    ctx.textAlign = 'right'
    ctx.fillText(view.interval, SURFACE.width - 22, 806)
    ctx.textAlign = 'center'
    ctx.letterSpacing = '0px'
    // Water is lettered in spaced italic along its shore.
    ctx.font = `400 8.6px ${LETTER}`
    ctx.fillStyle = PALE
    set(ctx, layOut(ctx, view.core.toUpperCase(), 3.4, round(state.core.x, state.core.y, shore - 12)), -.2126)
  }
  if (view.title && landed) {
    ctx.globalAlpha = landed
    ctx.font = `500 9.5px ${LETTER}`
    ctx.fillStyle = PALE
    set(ctx, layOut(ctx, view.title.toUpperCase(), 3.2, round(state.core.x, state.core.y, shore - 20)))
  }

  if (state.presence > .04) {
    ctx.globalAlpha = state.presence
    ctx.fillStyle = PROBE
    ctx.beginPath()
    ctx.arc(state.pointer.x, state.pointer.y, 2.6, 0, Math.PI * 2)
    ctx.fill()
  }
}
