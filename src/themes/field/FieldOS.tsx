import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { modules, system } from '../../data/osData'
import type { ModuleId } from '../../data/osData'
import type { ParadigmProps } from '../../data/paradigms'
import { surface, useFrameLoop } from '../../state/frameLoop'
import { useOS, useOSActions } from '../../state/osStore'
import { useToolFocus } from '../../state/toolFocus'
import FieldTools from './FieldTools'
import { BODY_HOMES, CORE, HORIZON, SURFACE, createField, droppedSegments, emitRipple, settleField, stepField, toScreen } from './potential'
import type { Vec } from './potential'
import { paintField } from './renderer'
import './field.css'

const rippleGain = { boot: 0, command: 5, inspect: 6, scan: 10, spike: 15 } as const
const DRAG_THRESHOLD = 8
const DRAG_BOUNDS = { left: 34, right: SURFACE.width - 34, top: 96, bottom: 760 }
const labels = modules.map((module) => module.label)

type Gesture = { origin: Vec; grab: Vec; moved: boolean }
/** A full segment buffer is reported once a page, in development only: the production build carries no flag for it. */
let reportedOverflow = false

export default function FieldOS({ interactive }: ParadigmProps) {
  const host = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bodyElements = useRef<(HTMLButtonElement | null)[]>([])
  const written = useRef<string[]>([])
  const hits = useRef<number[][]>([])
  const gesture = useRef<Gesture | null>(null)
  const [field] = useState(createField)
  const active = useOS((state) => state.activeModule, interactive)
  const [warp, levels, drift] = useOS((state) => state.paradigmParams.field, interactive)
  const stress = useOS((state) => state.telemetryState.stressMode, interactive)
  const impulse = useOS((state) => state.impulse, interactive)
  const actions = useOSActions()
  const selected = active ? modules.findIndex((module) => module.id === active) : -1
  // The floor keeps the title of the tool it held while the viewer climbs out, and lets it go on the curve it came in on.
  const title = useRef('')

  const invalidate = useFrameLoop(host, interactive, ({ time, delta, still, ratio }) => {
    const inputs = { warp: warp / 100, levels, drift: drift / 100, stress, selected }
    if (still) settleField(field, inputs, time)
    else stepField(field, inputs, time, delta)
    // A full contour buffer drops segments; in development that is a warning, which fails the release suite.
    if (import.meta.env.DEV && !reportedOverflow && droppedSegments(field)) {
      reportedOverflow = true
      console.warn(`FieldOS dropped ${droppedSegments(field)} contour segments: the segment buffer is full.`)
    }
    if (selected >= 0) title.current = labels[selected]
    // While the camera falls, a dense screen's map is laid at one pixel to the CSS pixel and the compositor scales it up; it lands sharp.
    const ctx = surface(canvas.current, SURFACE.width, SURFACE.height, ratio >= 2 && field.open % 1 ? 1 : ratio)
    if (ctx) paintField(ctx, field, { labels, core: system.label, interval: `EQUIDISTANCE 1/${levels} OF THE WELL`, title: title.current, hits: hits.current })

    // Each launcher follows its well, and reaches over its name wherever the ground has set it. The tool shows once the viewer has landed.
    field.bodies.forEach((body, index) => {
      const element = bodyElements.current[index]
      const { x, y } = toScreen(field, body.x, body.y)
      const [cx, cy, angle, length, height] = hits.current[index] ?? [x, y, 0, 0, 0]
      // Where the launcher is from its home, then its name's box: centre from the launcher, length, height, angle.
      const place = [x - body.home.x, y - body.home.y, cx - x, cy - y, length, height, angle * 180 / Math.PI].map((value) => value.toFixed(1))
      if (element && written.current[index] !== `${place}`) {
        written.current[index] = `${place}`
        element.style.translate = `${place[0]}px ${place[1]}px`
        ;['--x', '--y', '--length', '--height', '--angle'].forEach((key, at) => element.style.setProperty(key, place[at + 2] + (at > 3 ? 'deg' : 'px')))
      }
    })
    const fall = field.open.toFixed(2)
    if (host.current && written.current[4] !== fall) {
      host.current.style.setProperty('--fall', written.current[4] = fall)
      // Until the viewer is back up on the plain, the wells under the floor cannot be pressed.
      host.current.toggleAttribute('data-deep', field.open > .15)
    }
  })

  useEffect(invalidate, [invalidate, warp, levels, drift, stress, selected])
  useToolFocus(host, active, interactive, { tool: '.field-workspace', launchers: '.field-node' })

  const seenImpulse = useRef(impulse.seq)
  useEffect(() => {
    if (impulse.seq === seenImpulse.current) return
    seenImpulse.current = impulse.seq
    emitRipple(field, rippleGain[impulse.kind])
  }, [field, impulse])

  function locate(event: PointerEvent): Vec {
    const bounds = host.current!.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) * SURFACE.width / bounds.width,
      y: (event.clientY - bounds.top) * SURFACE.height / bounds.height,
    }
  }

  function excite(index: number) {
    field.hover = index
    invalidate()
  }

  function calm(index: number) {
    if (field.hover === index) field.hover = -1
    invalidate()
  }

  function select(moduleId: ModuleId) {
    if (interactive) actions.setActiveModule(moduleId)
  }

  return <section className="field-os" aria-label="FieldOS relief" ref={host} data-active={active ?? undefined} data-stress={stress}
    onPointerMove={(event) => {
      if (!interactive) return
      field.pointer = locate(event)
      field.pointerInside = true
    }}
    onPointerLeave={() => { field.pointerInside = false }}>
    <canvas className="field-map" ref={canvas} aria-hidden="true" />
    <button type="button" className="field-core" style={{ left: CORE.x, top: CORE.y, width: HORIZON * 2, height: HORIZON * 2 }} aria-label={system.label}
      onClick={() => select('console')} disabled={!interactive} tabIndex={active ? -1 : undefined} />
    {modules.map((module, index) => <button type="button" key={module.id} className="field-node"
      style={{ left: BODY_HOMES[index].x, top: BODY_HOMES[index].y }}
      ref={(element) => { bodyElements.current[index] = element }}
      disabled={!interactive} tabIndex={active ? -1 : undefined} aria-label={module.label} aria-pressed={active === module.id}
      onPointerEnter={() => excite(index)} onPointerLeave={() => calm(index)}
      onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) excite(index) }} onBlur={() => calm(index)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        const origin = locate(event)
        const body = field.bodies[index]
        gesture.current = { origin, grab: { x: body.x - origin.x, y: body.y - origin.y }, moved: false }
        field.dragTarget = { x: body.x, y: body.y }
        field.drag = index
        invalidate()
      }}
      onPointerMove={(event) => {
        const held = gesture.current
        if (!held || field.drag !== index || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        const point = locate(event)
        if (Math.hypot(point.x - held.origin.x, point.y - held.origin.y) > DRAG_THRESHOLD) held.moved = true
        field.dragTarget = {
          x: Math.min(DRAG_BOUNDS.right, Math.max(DRAG_BOUNDS.left, point.x + held.grab.x)),
          y: Math.min(DRAG_BOUNDS.bottom, Math.max(DRAG_BOUNDS.top, point.y + held.grab.y)),
        }
        // Under reduced motion only still frames are drawn: each move draws one, with the crater where it is held.
        invalidate()
      }}
      onPointerUp={() => { field.drag = -1; invalidate() }}
      onPointerCancel={() => { gesture.current = null; field.drag = -1; invalidate() }}
      onClick={(event) => {
        // Keyboard activation reports detail 0; a pointer click only selects when it was not a drag.
        if (!event.detail || !gesture.current?.moved) select(module.id)
        gesture.current = null
      }} />)}
    {active && <FieldTools active={active} />}
  </section>
}
