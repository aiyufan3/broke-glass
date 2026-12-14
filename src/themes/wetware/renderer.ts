import { CORE, SURFACE, arrows, figure, framed, hash, interval, silver } from './tissue'
import type { Tissue } from './tissue'

/** The ground: section hardened in potassium dichromate, seen against the lamp. */
export const AMBER = '#c27d26'
/** Silver chromate, opaque: what the black reaction deposits. */
export const SILVER = '#160d06'
/** The same silver at a third of its density over the amber, where the reaction only touched a cell. */
const LATENT_INK = '#8c5a1c'
const TAU = Math.PI * 2

type View = { velocity: number; stress: boolean }
type Pen = Pick<Path2D, 'moveTo' | 'lineTo'>

/**
 * Traces a line as a filled outline, down one side and back up the other, so its width can change at
 * every vertex: the taper, the pen's pressure, a varicosity, a bead. `line` holds x, y and width per vertex.
 * The outline is only ever filled, and a fill closes it.
 */
export function outline(shape: Pen, line: number[]) {
  const count = line.length / 3
  const side: number[] = []
  for (let k = 0; k < count; k++) {
    const a = Math.max(0, k - 1) * 3
    const b = Math.min(count - 1, k + 1) * 3
    const dx = line[b] - line[a]
    const dy = line[b + 1] - line[a + 1]
    const scale = line[k * 3 + 2] / 2 / (Math.hypot(dx, dy) || 1)
    side.push(-dy * scale, dx * scale)
  }
  shape.moveTo(line[0] + side[0], line[1] + side[1])
  for (let k = 1; k < count; k++) shape.lineTo(line[k * 3] + side[k * 2], line[k * 3 + 1] + side[k * 2 + 1])
  for (let k = count; k--;) shape.lineTo(line[k * 3] - side[k * 2], line[k * 3 + 1] - side[k * 2 + 1])
}

function paintCell(ctx: CanvasRenderingContext2D, tissue: Tissue, index: number) {
  const cell = tissue.cells[index]
  const { soma, extent, spec } = cell
  const { pieces, spines } = cell.lens ? framed(cell, index, tissue.arbor) : cell
  const { s, x, y } = figure(cell.lens ? index : CORE)
  // A magnified cell is drawn through the canvas transform, but the pen keeps its weight: its widths and
  // spines grow by the square root of the magnification, not by all of it.
  const pen = 1 / Math.sqrt(s)
  const black = new Path2D()
  const brown = new Path2D()
  let line: number[] = []
  let latent = false
  // Whether the line being traced began where the deposit broke off, rather than where its branch begins.
  let broken = false
  let branch = 0
  let bead = 0
  const close = (tail: boolean) => {
    if (line.length > 3) {
      // A latent fragment tapers to nothing at both ends. A black process leaves its parent in a round
      // joint; a grain thrown down in the front is a spindle, fine wherever the deposit breaks off.
      if (latent) line[2] = line[line.length - 1] = .3
      else {
        if (broken) line[2] *= .3
        else {
          black.moveTo(line[0] + line[2] / 2, line[1])
          black.arc(line[0], line[1], line[2] / 2, 0, TAU, true)
        }
        if (tail) line[line.length - 1] *= .3
      }
      outline(latent ? brown : black, line)
    }
    line = []
  }
  for (let at = 0; at < pieces.length; at += 7) {
    const ax = pieces[at]
    const ay = pieces[at + 1]
    const bx = pieces[at + 2]
    const by = pieces[at + 3]
    const p = pieces[at + 5]
    if (ax !== pieces[at - 5] || ay !== pieces[at - 4]) {
      close(false)
      broken = false
      branch = hash(ax, ay)
      bead = 6 + 4 * branch
    }
    // One grain per 4.5 px of process as drawn, at any magnification. Near the front a grain is black or
    // bare; where the silver has only touched the cell the deposit breaks up toward the end of its reach:
    // shorter pieces, longer gaps.
    let grain = Math.sin(Math.floor(p * s / 4.5) * 91.7 + branch * 1e3) * 4e4
    grain -= Math.floor(grain)
    const density = silver(cell, p, grain)
    const shown = density === 1 || density > 0 && grain >= Math.max(0, p / extent - .4) * 1.5
    if (!shown || density < 1 !== latent) {
      // The line breaks off here; the next begins after the break, unless nothing had been traced yet.
      if (!shown || line.length) {
        close(true)
        broken = true
      }
      latent = density < 1
    }
    if (!shown) continue
    // A latent deposit is beaded, as an incomplete impregnation is, and finer all along.
    const width = latent ? Math.max(.35, pieces[at + 4] * .5 * (.7 + .3 * Math.cos(TAU * p / bead))) : pieces[at + 4] * pen
    if (!line.length) line.push(ax, ay, width)
    line.push(bx, by, width)
    // A varicosity is round: a bead on the collateral's thread.
    if (!latent && pieces[at + 6] === 1 && pieces[at + 4] > 1.5) {
      black.moveTo(bx + width / 2, by)
      black.arc(bx, by, width / 2, 0, TAU, true)
    }
  }
  close(false)
  // Spines only where the reaction has taken the cell; a head on some.
  const stems = new Path2D()
  for (let at = 0; at < spines.length; at += 6) {
    if (silver(cell, spines[at + 4]) < 1) continue
    const tx = spines[at] + pen * (spines[at + 2] - spines[at])
    const ty = spines[at + 1] + pen * (spines[at + 3] - spines[at + 1])
    stems.moveTo(spines[at], spines[at + 1])
    stems.lineTo(tx, ty)
    if (spines[at + 5]) {
      black.moveTo(tx + .55 * pen, ty)
      black.arc(tx, ty, .55 * pen, 0, TAU, true)
    }
  }
  // The soma: black once the front is half way through it, a smaller brown one where the silver only touched.
  const body = silver(cell, 0)
  if (body) {
    const [shape, k] = body < 1 ? [brown, .82] : [black, 1]
    for (let at = 0; at < soma.length; at += 2) shape[at ? 'lineTo' : 'moveTo'](spec.x + k * (soma[at] - spec.x), spec.y + k * (soma[at + 1] - spec.y))
  }
  ctx.save()
  ctx.transform(s, 0, 0, s, x, y)
  ctx.lineWidth = .5 / s
  ctx.lineCap = 'round'
  ctx.strokeStyle = SILVER
  ctx.stroke(stems)
  ctx.fillStyle = LATENT_INK
  ctx.fill(brown)
  ctx.fillStyle = SILVER
  ctx.fill(black)
  ctx.restore()
}

function paintArrows(ctx: CanvasRenderingContext2D, tissue: Tissue, spacing: number) {
  const index = tissue.black
  const cell = tissue.cells[index]
  const { s, x, y } = figure(cell.lens ? index : CORE)
  const marks = arrows(cell, spacing, cell.lens ? framed(cell, index, tissue.arbor).pieces : cell.pieces)
  ctx.strokeStyle = SILVER
  ctx.lineWidth = .8
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let at = 0; at < marks.length; at += 4) {
    const dx = marks[at + 2]
    const dy = marks[at + 3]
    // A small shafted arrow set clear of the process, pointing the way the impulse runs. On a magnified
    // cell it stands where the process is drawn, at its own size.
    const tx = s * marks[at] + x - dy * 7 + dx * 3.5
    const ty = s * marks[at + 1] + y + dx * 7 + dy * 3.5
    ctx.moveTo(tx - dx * 7, ty - dy * 7)
    ctx.lineTo(tx, ty)
    ctx.moveTo(tx - dx * 2.2 - dy * 1.3, ty - dy * 2.2 + dx * 1.3)
    ctx.lineTo(tx, ty)
    ctx.lineTo(tx - dx * 2.2 + dy * 1.3, ty - dy * 2.2 - dx * 1.3)
  }
  ctx.stroke()
}

function paintCrystals(ctx: CanvasRenderingContext2D, crystals: readonly number[]) {
  // Needles of silver chromate in a crust: each a sharp sliver, widest at its middle.
  ctx.fillStyle = SILVER
  ctx.beginPath()
  for (let at = 0; at < crystals.length; at += 5) {
    const [x, y, angle, length, width] = crystals.slice(at, at + 5)
    const [dx, dy] = [Math.cos(angle) * length / 2, Math.sin(angle) * length / 2]
    const [nx, ny] = [-Math.sin(angle) * width / 2, Math.cos(angle) * width / 2]
    ctx.moveTo(x - dx, y - dy)
    ctx.lineTo(x + nx, y + ny)
    ctx.lineTo(x + dx, y + dy)
    ctx.lineTo(x - nx, y - ny)
  }
  ctx.fill()
}

/** The slide without its arrows, kept per canvas: an impulse that only moves the arrows is a blit and a stroke. */
const layers = new WeakMap<HTMLCanvasElement, { layer: HTMLCanvasElement; key: string }>()

export function paintTissue(ctx: CanvasRenderingContext2D, tissue: Tissue, view: View) {
  const { canvas } = ctx
  const key = [view.stress, canvas.width, canvas.height, tissue.arbor, ...tissue.cells.flatMap((cell) => [cell.front, cell.extent, cell.lens])].join()
  let cache = layers.get(canvas)
  if (!cache) layers.set(canvas, cache = { layer: document.createElement('canvas'), key: '' })
  const { layer } = cache
  if (cache.key !== key) {
    cache.key = key
    // Sizing the layer clears it, so a pixel the ground only partly covers at the edge never builds up.
    layer.width = canvas.width
    layer.height = canvas.height
    const paint = layer.getContext('2d')!
    paint.setTransform(ctx.getTransform())
    paint.fillStyle = AMBER
    paint.fillRect(0, 0, SURFACE.width, SURFACE.height)
    if (view.stress) paintCrystals(paint, tissue.crystals)
    // The cells the silver only touched first, then the ones it is taking, so black lies over brown.
    const order = tissue.cells.map((_, index) => index).sort((a, b) => tissue.cells[a].front - tissue.cells[b].front)
    for (const index of order) paintCell(paint, tissue, index)
  }
  // Cleared first, so a pixel the ground only partly covers at the edge never builds up over frames.
  const transform = ctx.getTransform()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(layer, 0, 0)
  ctx.setTransform(transform)
  paintArrows(ctx, tissue, interval(view.velocity))
}
