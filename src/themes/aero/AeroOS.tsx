import { useEffect, useRef, useState } from 'react'
import { modules, system, tracks } from '../../data/osData'
import type { ModuleId } from '../../data/osData'
import type { ParadigmProps } from '../../data/paradigms'
import { surface, useFrameLoop } from '../../state/frameLoop'
import { useOS, useOSActions } from '../../state/osStore'
import { useToolFocus } from '../../state/toolFocus'
import AeroTools from './AeroTools'
import { SURFACE, createWater, magnification, orbView, plunk, release, settleWater, stepWater, transmittance } from './water'
import { paintAero } from './renderer'
import './aero.css'

// The bubble each kind of event nucleates on the floor, relative to one release.
const load = { boot: 0, command: .55, inspect: .7, scan: .95, spike: 1.3 } as const

export default function AeroOS({ interactive }: ParadigmProps) {
  const host = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const launchers = useRef<(HTMLButtonElement | null)[]>([])
  const written = useRef<string[]>([])
  const [water] = useState(createWater)
  const active = useOS((state) => state.activeModule, interactive)
  const [tension, index, altitude] = useOS((state) => state.paradigmParams.aero, interactive)
  const stress = useOS((state) => state.telemetryState.stressMode, interactive)
  // The waterline takes the latency trace only while Telemetry is open: the tank stills to take the reading.
  const scope = useOS((state) => state.activeModule === 'telemetry' ? state.telemetryState.trace : undefined, interactive)
  const impulse = useOS((state) => state.impulse, interactive)
  // Whole seconds played, as a share of the track: where the playhead stands over the tank.
  const beat = useOS(({ mediaState }) => mediaState.isPlaying ? Math.floor(mediaState.progress) / tracks[mediaState.trackIndex].duration : 0, interactive)
  const actions = useOSActions()
  const selected = active ? modules.findIndex((module) => module.id === active) : -1
  // Sinking keeps the tool, inert, until the float has gone back under.
  const [leaving, setLeaving] = useState<ModuleId | null>(null)
  const shown = active ?? leaving
  const shownIndex = shown ? modules.findIndex((module) => module.id === shown) : -1
  // Each release is a new visit: releasing an orb that is still sinking remounts its tool, so focus lands in it
  // again. The visit is counted while rendering, so a tool mounts once, already under the key it keeps.
  const [entry, setEntry] = useState({ active, visit: 0 })
  if (entry.active !== active) setEntry({ active, visit: entry.visit + (active ? 1 : 0) })
  useEffect(() => { if (active) setLeaving(active) }, [active])

  // Slots 0 to 3 are the orbs, 4 the lift: a write happens only when its text changes.
  function write(slot: number, value: string, apply: (value: string) => void) {
    if (written.current[slot] !== value) apply(written.current[slot] = value)
  }

  const invalidate = useFrameLoop(host, interactive, ({ delta, still, ratio }) => {
    const inputs = { tension, index: index / 100, altitude, stress, selected, trace: scope }
    if (still) settleWater(water, inputs)
    else stepWater(water, inputs, delta / 1000)
    const context = surface(canvas.current, SURFACE.width, SURFACE.height, ratio)
    if (context) paintAero(context, water, inputs)
    // Each launcher is the orb itself: a round hit area laid over the sphere the renderer drew.
    modules.forEach((_, orb) => {
      const [x, y] = orbView(water, inputs, orb)
      const element = launchers.current[orb]
      if (element) write(orb, `${x.toFixed(1)}px ${y.toFixed(1)}px`, (value) => { element.style.translate = value })
    })
    const lift = shownIndex < 0 ? 0 : orbView(water, inputs, shownIndex)[4]
    const style = host.current?.style
    if (style) write(4, lift.toFixed(3), (value) => style.setProperty('--aero-lift', value))
    if (!active && lift < .01) setLeaving(null)
  })

  useEffect(invalidate, [invalidate, tension, index, altitude, stress, selected, shownIndex, scope])

  const seenImpulse = useRef(impulse.seq)
  useEffect(() => {
    if (impulse.seq === seenImpulse.current) return
    seenImpulse.current = impulse.seq
    if (load[impulse.kind]) release(water, load[impulse.kind])
    invalidate()
  }, [water, impulse, invalidate])
  // Each second of a playing track is a drop on the surface over the playhead. Behind another tab the core
  // still keeps time, but the water is not stepped, so the drops would land all at once on return.
  useEffect(() => { if (beat && !document.hidden) plunk(water, 50.5 + 276 * beat, .06) }, [water, beat])

  // Releasing an orb moves focus into its tool; sinking it returns focus to that orb.
  useToolFocus(host, active, interactive, { tool: '.aero-column', launchers: '.aero-orb' })

  return <section ref={host} className="aero-os" aria-label="AeroOS split-level tank" data-active={active ?? undefined} data-stress={stress}
    onPointerDown={(event) => {
      // A touch on the water itself is a drop.
      const bounds = event.currentTarget.getBoundingClientRect()
      if (interactive && event.target === event.currentTarget) plunk(water, (event.clientX - bounds.left) * SURFACE.width / bounds.width, .15)
    }}>
    <canvas className="aero-tank" ref={canvas} aria-hidden="true" />
    <header className="aero-head">
      <p><span>Lab / 08 · Split-level tank</span><span>{system.label} · {stress ? 'Rough' : system.status}</span></p>
      <h2>Aero<span>OS</span></h2>
      <output className="aero-readout" aria-live="off">{`Sun ${altitude}° · ${Math.round(transmittance(altitude) * 100)}% transmitted · orbs ×${magnification(index / 100).toFixed(2)}`}</output>
    </header>
    <nav className="aero-orbs" aria-label="Orbs">
      {modules.map((module, orb) => <button key={module.id} type="button" className="aero-orb"
        ref={(element) => { launchers.current[orb] = element }} disabled={!interactive}
        aria-label={module.label} aria-pressed={active === module.id}
        onClick={() => { if (interactive) actions.setActiveModule(module.id) }}>
        <span>{module.label}</span>
      </button>)}
    </nav>
    {shown && <AeroTools key={`${shown}-${entry.visit}`} active={shown} closing={!active} />}
  </section>
}
