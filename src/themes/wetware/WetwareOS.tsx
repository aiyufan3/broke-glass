import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { modules, system, tracks } from '../../data/osData'
import type { ParadigmProps } from '../../data/paradigms'
import { surface, useFrameLoop } from '../../state/frameLoop'
import { useOS, useOSActions } from '../../state/osStore'
import { useToolFocus } from '../../state/toolFocus'
import WetwareLegend from './WetwareLegend'
import { paintTissue } from './renderer'
import { CORE, LETTER, LETTERS, SOMATA, SURFACE, cleared, createTissue, figure, fire, regrow, settleTissue, stepTissue } from './tissue'
import './wetware.css'

// Impulses each kind of event sends through the cell the silver has taken.
const volley = { boot: 0, command: 1, inspect: 1, scan: 2, spike: 3 } as const

/** A launcher stands on its soma, and its letter beside it; on a magnified cell, where the figure puts them. */
function place(index: number, lens: boolean): CSSProperties {
  const { s, x, y } = figure(lens ? index : CORE)
  const [soma, letter] = [SOMATA[index], LETTERS[index]].map((point) => ({ x: s * point.x + x, y: s * point.y + y }))
  return { left: soma.x, top: soma.y, '--wet-dx': `${letter.x - soma.x}px`, '--wet-dy': `${letter.y - soma.y}px` } as CSSProperties
}

export default function WetwareOS({ interactive }: ParadigmProps) {
  const host = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const active = useOS((state) => state.activeModule, interactive)
  const stress = useOS((state) => state.telemetryState.stressMode, interactive)
  const [impregnation, arbor, velocity] = useOS((state) => state.paradigmParams.wetware, interactive)
  const impulse = useOS((state) => state.impulse, interactive)
  // While a track plays in the Media cell, the cell fires at a tenth of the track's pitch.
  const firing = useOS(({ activeModule, mediaState }) => activeModule === 'media' && mediaState.isPlaying ? tracks[mediaState.trackIndex].frequency / 10 : 0, interactive)
  const actions = useOSActions()
  const [tissue] = useState(() => createTissue(arbor))
  const selected = active ? modules.findIndex((module) => module.id === active) : -1

  const painted = useRef<unknown[]>([])
  const invalidate = useFrameLoop(host, interactive, ({ delta, still, ratio }) => {
    const inputs = { selected, impregnation, velocity, stress, firing }
    const view = [selected, impregnation, arbor, velocity, stress, ratio]
    regrow(tissue, arbor)
    if (still) settleTissue(tissue, inputs, performance.now())
    const moved = still || stepTissue(tissue, inputs, delta / 1000)
    // While the silver moves no letter, legend or caption is set; each develops once the slide is clear.
    if (cleared(tissue)) host.current!.dataset.clear ??= ''
    // Nothing on the slide moves between impulses, so a resting plate is not painted again.
    if (!moved && view.every((value, index) => value === painted.current[index])) return
    painted.current = view
    const context = surface(canvas.current, SURFACE.width, SURFACE.height, ratio)
    if (context) paintTissue(context, tissue, inputs)
  })

  useEffect(invalidate, [invalidate, selected, impregnation, arbor, velocity, stress])
  useToolFocus(host, active, interactive, { tool: '.wet-legend', launchers: '.wet-cell' })
  // Opening or closing a tool moves the silver: the lettering is taken off before the next paint. A tool is
  // set at the foot of the plate, so on a screen shorter than the plate its legend is brought up into view.
  // The plate itself lands at its top, as every specimen does.
  const opened = useRef(active)
  useLayoutEffect(() => {
    const element = host.current!
    if (opened.current === active) return
    opened.current = active
    delete element.dataset.clear
    element.querySelector('.wet-legend')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [active])

  const hold = useRef(0)
  useEffect(() => () => clearTimeout(hold.current), [])
  const pulse = (count: number) => {
    fire(tissue, performance.now(), count)
    invalidate()
    clearTimeout(hold.current)
    hold.current = window.setTimeout(invalidate, 520)
  }
  const seenImpulse = useRef(impulse.seq)
  useEffect(() => {
    if (impulse.seq === seenImpulse.current) return
    seenImpulse.current = impulse.seq
    if (volley[impulse.kind]) pulse(volley[impulse.kind])
  })

  // data-clear is the frame loop's to set and the layout effect's to take off; React only sets it once.
  return <section className="wet-os" aria-label="WetwareOS Golgi preparation" ref={host} data-active={active ?? undefined} data-stress={stress}
    data-clear="">
    <canvas className="wet-tissue" ref={canvas} aria-hidden />
    <nav aria-label="Cells">
      {modules.map((module, index) => <button type="button" className="wet-cell" key={module.id} style={place(index, index === selected)}
        aria-label={module.label} aria-pressed={active === module.id} disabled={!interactive}
        onClick={() => actions.setActiveModule(active === module.id ? null : module.id)}><span aria-hidden>{LETTER[index]}</span></button>)}
      {/* E is the cell the silver returns to. Touched while it holds the silver, it fires. */}
      <button type="button" className="wet-core" style={place(CORE, false)} aria-label={system.label}
        disabled={!interactive} onClick={() => pulse(1)}><span aria-hidden>E</span></button>
    </nav>
    {active ? <WetwareLegend key={active} active={active} index={selected} /> : <p className="wet-caption">
      <b>Fig. 2.</b> <i>WetwareOS.</i> Agent cortex, black reaction of Golgi. {modules.map((module, index) => `${LETTER[index]},\u00a0${module.label}. `)}E,&nbsp;{system.label}, {system.status.toLowerCase()}. Arrows, the way the impulse runs.
    </p>}
  </section>
}
