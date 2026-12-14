import { useState } from 'react'
import type { ReactNode } from 'react'
import { channels, clockText, modules, quickCommands, searchNodes, system, tracks } from '../../data/osData'
import type { ModuleId } from '../../data/osData'
import { useCommandLine, useOS, useOSActions, useRecentLogs } from '../../state/osStore'
import { outline } from './renderer'
import { CORE, FLOOR, LETTER, figure } from './tissue'

/**
 * A cell taken whole by the silver is drawn alone above its tool, which is set at the foot of the plate as
 * the legend of its figure in the caption's own type: the figure's number and magnification, the cell's
 * name, text that works, and last the other cells, each a word that moves the silver to it.
 */
export default function WetwareLegend({ active, index }: { active: ModuleId; index: number }) {
  const actions = useOSActions()
  const label = modules[index].label
  const Tool = { console: Console, telemetry: Telemetry, search: Search, media: Media }[active]
  return <section className="wet-legend" aria-label={label} style={{ top: FLOOR[index] + 24 }}>
    <Tool head={(note?: ReactNode) => <header><b>Fig. 2{LETTER[index]}, ×{figure(index).s.toFixed(1)}.</b> <h3>{label}</h3> {note}</header>} />
    <p className="wet-key">
      {[...modules, system].map((cell, at) => at !== index && <span key={at}><button type="button" onClick={() => actions.setActiveModule(at < CORE ? modules[at].id : null)}>{LETTER[at]},&nbsp;{cell.label}</button>. </span>)}
    </p>
  </section>
}

type Part = { head: (note?: ReactNode) => ReactNode }

function Console({ head }: Part) {
  const logs = useRecentLogs()
  const actions = useOSActions()
  const line = useCommandLine()
  return <>
    {head('Commands, the newest first.')}
    <ol className="wet-log" role="log" aria-label="Console logs">
      {logs.map((log) => <li key={log.id} data-level={log.level}><time>{log.timestamp}</time> {log.input && <i>{log.input}. </i>}{log.output}</li>)}
    </ol>
    <form className="wet-line" onSubmit={(event) => {
      event.preventDefault()
      const field = event.currentTarget.elements.namedItem('command') as HTMLInputElement
      actions.execute(field.value)
      line.resetHistory()
      field.value = ''
    }}><input ref={line.takeFocus} onKeyDown={line.onKeyDown} onInput={line.onInput} data-os-command name="command" aria-label="Console command" placeholder="Write a command" autoComplete="off" /></form>
    <div className="wet-terms" role="group" aria-label="Quick commands">
      {quickCommands.map((command) => <button type="button" key={command} onClick={() => actions.execute(command)}>{command}</button>)}
    </div>
  </>
}

/**
 * Fig. 2b, recorded as a kymograph is and drawn with the plate's own pen: the trace as a filled outline,
 * broad where it runs flat and fine where it climbs, and under it the time marker, a tick every eight
 * frames and a longer one every twenty-four.
 */
function kymograph(trace: readonly number[], low: number, span: number) {
  let d = ''
  // Each outline is a subpath the fill closes.
  const pen = { moveTo: (x: number, y: number) => { d += `M${x} ${y}` }, lineTo: (x: number, y: number) => { d += `L${x} ${y}` } }
  const last = trace.length - 1
  const x = (k: number) => 14 + k * 301 / last
  const y = (k: number) => 4 + (1 - (trace[Math.max(0, Math.min(last, k))] - low) / span) * 34
  outline(pen, trace.flatMap((_, k) => [x(k), y(k), k < 2 || k > last - 2 ? .4 : .45 + 1.15 / (1 + Math.abs(y(k + 1) - y(k - 1)) / 6.4)]))
  outline(pen, [14, 50, .6, 315, 50, .6])
  // Each tick a sliver, a px wide at the line and a third of that at its point.
  for (let k = 0; k <= last; k += 8) outline(pen, [x(k), 50, 1, x(k), k % 24 ? 46 : 44, .3])
  return d
}

function Telemetry({ head }: Part) {
  const actions = useOSActions()
  // The whole reading, read once: it changes together, a frame at a time.
  const { liveLatencyMs: latency, scanFrame: frame, selectedChannel: selected, stressMode: stress, trace } = useOS((state) => state.telemetryState)
  const low = Math.min(...trace)
  const span = Math.max(1, Math.max(...trace) - low)
  return <>
    {head(<>Latency {latency.toFixed(1)} ms at frame {frame}, {stress ? 'under load' : 'at rest'}; <i>b</i>, the last {trace.length} frames, {low.toFixed(1)} to {(low + span).toFixed(1)} ms. <button type="button" aria-pressed={stress} onClick={() => actions.setStress(!stress)}>Stress</button></>)}
    <svg className="wet-trace" viewBox="0 0 315 52" aria-hidden>
      <text x="0" y="14">b</text>
      <path d={kymograph(trace, low, span)} />
    </svg>
    <div className="wet-terms" role="group" aria-label="Telemetry channels">
      {channels.map((channel, index) => <button key={channel} type="button" aria-pressed={selected === index} onClick={() => actions.setChannel(index)}>{channel}</button>)}
    </div>
  </>
}

function Search({ head }: Part) {
  const actions = useOSActions()
  const query = useOS((state) => state.searchQuery)
  const results = searchNodes(query)
  const [open, setOpen] = useState<string | null>(null)
  return <>
    {head(results.length ? `${results.length} specimens, by score.` : 'No specimen matches.')}
    <input className="wet-line wet-query" aria-label="Search nodes" value={query} onChange={(event) => actions.setSearch(event.currentTarget.value)} placeholder="Search nodes for a specimen" />
    <ul className="wet-index">{results.map((node) => <li key={node.coordinate}>
      <button type="button" aria-expanded={open === node.coordinate} onClick={() => setOpen(open === node.coordinate ? null : node.coordinate)}>
        {node.label}<small>{node.type}, {node.coordinate}, {node.score} %</small>
      </button>
      {open === node.coordinate && <div className="wet-entry">
        <p>{node.text}</p>
        <button type="button" onClick={() => actions.inspectNode(node)}>Log specimen</button>
      </div>}
    </li>)}</ul>
  </>
}

function Media({ head }: Part) {
  const actions = useOSActions()
  const { trackIndex, progress, isPlaying: playing, soundEnabled: sound } = useOS((state) => state.mediaState)
  const track = tracks[trackIndex]
  return <>
    {head(`Track ${trackIndex + 1}, ${track.title.toLowerCase()}, ${track.frequency} Hz ${track.wave}, ${clockText(progress)} of ${clockText(track.duration)}.`)}
    <input className="wet-seek" type="range" min="0" max={track.duration} step=".1" value={progress} aria-label="Playback position" onChange={(event) => actions.seek(+event.currentTarget.value)} />
    <div className="wet-terms" role="group" aria-label="Transport">
      <button type="button" aria-label="Previous track" onClick={() => actions.setTrack(trackIndex - 1)}>Previous</button>
      <button type="button" onClick={actions.togglePlayback}>{playing ? 'Pause' : 'Play'}</button>
      <button type="button" aria-label="Next track" onClick={() => actions.setTrack(trackIndex + 1)}>Next</button>
      <button type="button" aria-pressed={sound} onClick={actions.toggleSound}>Sound</button>
    </div>
  </>
}
