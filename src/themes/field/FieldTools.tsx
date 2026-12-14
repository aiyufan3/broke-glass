import { useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { channels, clockText, modules, quickCommands, searchNodes, tracks } from '../../data/osData'
import type { ModuleId } from '../../data/osData'
import { useCommandLine, useOS, useOSActions, useRecentLogs } from '../../state/osStore'
import { RIM } from './potential'

/** Radius of the ring the controls are set on, and of the shore line a track runs round. */
const WORDS = RIM - 26
const TRACK = RIM - 6

/**
 * Words set along the shore of the floor, under the tool, as names are set along a shoreline: spaced by their
 * length (7.3 px a letter is the face's own advance at .2em tracking) and 6.5 px apart, centred on the bottom,
 * upright to the curve. Five words of the longest set turn no more than 40° from upright.
 */
function shore(words: readonly string[]): CSSProperties[] {
  const widths = words.map((word) => word.length * 7.3 + 6.5)
  let along = -widths.reduce((sum, width) => sum + width, 0) / 2
  return widths.map((width) => {
    const angle = Math.PI / 2 - (along + width / 2) / WORDS
    along += width
    return { left: RIM + Math.cos(angle) * WORDS, top: RIM + Math.sin(angle) * WORDS, rotate: `${angle - Math.PI / 2}rad` }
  })
}

const commandPlaces = shore(quickCommands)
const channelPlaces = shore([...channels, 'Stress'])
const transportPlaces = shore(['Prev', 'Pause', 'Next', 'Sound'])
const searchPlaces = shore(['00 nodes', 'Clear'])

export default function FieldTools({ active }: { active: ModuleId }) {
  const actions = useOSActions()
  const { label } = modules.find((module) => module.id === active)!
  return <section className="field-workspace" data-tool={active} aria-label={label} key={active}>
    <div className="field-tool">
      {active === 'console' && <FieldConsole />}
      {active === 'telemetry' && <FieldTelemetry />}
      {active === 'search' && <FieldSearch />}
      {active === 'media' && <FieldMedia />}
    </div>
    <button type="button" className="field-return" onClick={() => actions.setActiveModule(null)}>Climb out</button>
  </section>
}

function FieldConsole() {
  const logs = useRecentLogs()
  const actions = useOSActions()
  const line = useCommandLine()
  return <>
    <div className="field-log" role="log" aria-label="Console logs">
      {logs.map((log) => <p key={log.id} data-level={log.level}><time>{log.timestamp}</time>{log.input && <b>› {log.input} </b>}{log.output}</p>)}
    </div>
    <form className="field-prompt" onSubmit={(event) => {
      event.preventDefault()
      const input = event.currentTarget.elements.namedItem('command') as HTMLInputElement
      actions.execute(input.value)
      line.resetHistory()
      input.value = ''
    }}>
      <input ref={line.takeFocus} onKeyDown={line.onKeyDown} onInput={line.onInput} data-os-command name="command" aria-label="Console command" placeholder="command" autoComplete="off" />
    </form>
    <div role="group" aria-label="Quick commands">
      {quickCommands.map((command, index) => <button type="button" className="field-word" key={command}
        style={commandPlaces[index]} onClick={() => actions.execute(command)}>{command}</button>)}
    </div>
  </>
}

/**
 * The latency trace drawn as a map draws a section: a profile right across the floor with the ground under it in a
 * paler floor tone, each stretch weighted as the contours are, fine where it faces the lamp and heavy where it turns
 * away. The latest sample is vermilion at its east end, its value lettered above it as a spot height is.
 */
function FieldTelemetry() {
  const actions = useOSActions()
  const latency = useOS((state) => state.telemetryState.liveLatencyMs)
  const trace = useOS((state) => state.telemetryState.trace)
  const selected = useOS((state) => state.telemetryState.selectedChannel)
  const stress = useOS((state) => state.telemetryState.stressMode)
  const low = Math.min(...trace)
  const span = Math.max(1, Math.max(...trace) - low)
  const points = trace.map((value, index) => [16 + index * 264 / (trace.length - 1), 172 - 52 * (value - low) / span])
  const [x, y] = points[points.length - 1]
  // Lettered above the highest of the samples under it, as a spot height is set clear of its contour.
  const top = Math.min(...points.slice(-8).map((point) => point[1]))
  return <>
    <svg className="field-section" viewBox="0 0 300 300" role="img" aria-label={`Latency ${latency.toFixed(1)} ms`}>
      <path d={`M0 300V${points[0][1]}L${points.join('L')}H300V300`} />
      {points.slice(1).map(([x2, y2], index) => <line key={index} x1={points[index][0]} y1={points[index][1]} x2={x2} y2={y2} strokeWidth={.9 + .5 * Math.tanh((y2 - points[index][1]) / 3)} />)}
      <circle cx={x} cy={y} r="2.4" />
      <text x={x} y={top - 8}>{latency.toFixed(1)} ms</text>
    </svg>
    <div role="group" aria-label="Telemetry channels">
      {channels.map((channel, index) => <button type="button" className="field-word" key={channel}
        style={channelPlaces[index]} aria-pressed={selected === index} onClick={() => actions.setChannel(index)}>{channel}</button>)}
    </div>
    <button type="button" className="field-word" style={channelPlaces[4]} aria-label="Stress mode" aria-pressed={stress}
      onClick={() => actions.setStress(!stress)}>Stress</button>
  </>
}

function FieldSearch() {
  const actions = useOSActions()
  const query = useOS((state) => state.searchQuery)
  const results = searchNodes(query)
  const [expanded, setExpanded] = useState<string | null>(null)
  return <>
    <input className="field-query" aria-label="Search nodes" value={query} onChange={(event) => actions.setSearch(event.currentTarget.value)} placeholder="Find a coordinate" />
    <ul className="field-results">{results.map((node) => <li key={node.coordinate}>
      <button type="button" className="field-result" aria-expanded={expanded === node.coordinate}
        onClick={() => setExpanded(expanded === node.coordinate ? null : node.coordinate)}>
        {node.label}<span>{node.coordinate} · {node.type} · {node.score}</span>
      </button>
      {expanded === node.coordinate && <div className="field-detail">
        <p>{node.text}</p>
        <button type="button" onClick={() => actions.inspectNode(node)}>Trace in Console</button>
      </div>}
    </li>)}</ul>
    {!results.length && <p className="field-note">No matching nodes.</p>}
    <p className="field-word" style={searchPlaces[0]}>{results.length} {results.length === 1 ? 'node' : 'nodes'}</p>
    <button type="button" className="field-word" style={searchPlaces[1]} disabled={!query} onClick={() => actions.setSearch('')}>Clear</button>
  </>
}

/** The track runs round the shore: the playhead is the vermilion mark on it, and the ring is where to set it down. */
function FieldMedia() {
  const actions = useOSActions()
  const trackIndex = useOS((state) => state.mediaState.trackIndex)
  const progress = useOS((state) => state.mediaState.progress)
  const playing = useOS((state) => state.mediaState.isPlaying)
  const sound = useOS((state) => state.mediaState.soundEnabled)
  const track = tracks[trackIndex]
  const angle = (progress / track.duration - .25) * Math.PI * 2
  const seek = (event: PointerEvent<SVGCircleElement>) => {
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId)
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const turn = Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) / Math.PI / 2 + .25
    actions.seek((turn - Math.floor(turn)) * track.duration)
  }
  return <>
    <p className="field-title">{track.title}</p>
    <p className="field-note">{clockText(progress)} / {clockText(track.duration)}</p>
    <input className="field-seek" type="range" min="0" max={track.duration} step=".1" value={progress} aria-label="Playback position" onChange={(event) => actions.seek(+event.currentTarget.value)} />
    <svg className="field-track" viewBox="0 0 300 300" aria-hidden="true">
      <circle cx="150" cy="150" r={TRACK} />
      <path d={`M150 ${150 - TRACK}A${TRACK} ${TRACK} 0 ${angle > Math.PI / 2 ? 1 : 0} 1 ${150 + Math.cos(angle) * TRACK} ${150 + Math.sin(angle) * TRACK}`} />
      <circle className="field-head" cx={150 + Math.cos(angle) * TRACK} cy={150 + Math.sin(angle) * TRACK} r="3.6" />
      <circle className="field-ring" cx="150" cy="150" r={TRACK} onPointerDown={seek} onPointerMove={seek} />
    </svg>
    <div role="group" aria-label="Transport">
      <button type="button" className="field-word" style={transportPlaces[0]} aria-label="Previous track" onClick={() => actions.setTrack(trackIndex - 1)}>Prev</button>
      <button type="button" className="field-word" style={transportPlaces[1]} onClick={actions.togglePlayback}>{playing ? 'Pause' : 'Play'}</button>
      <button type="button" className="field-word" style={transportPlaces[2]} aria-label="Next track" onClick={() => actions.setTrack(trackIndex + 1)}>Next</button>
      <button type="button" className="field-word" style={transportPlaces[3]} aria-pressed={sound} onClick={actions.toggleSound}>Sound</button>
    </div>
  </>
}
