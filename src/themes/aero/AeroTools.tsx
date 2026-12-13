import { useState } from 'react'
import { channels, clockText, modules, quickCommands, searchNodes, tracks } from '../../data/osData'
import type { ModuleId } from '../../data/osData'
import { useCommandLine, useOS, useOSActions, useRecentLogs } from '../../state/osStore'

/** The tool is set in ink in the clear water beneath the float: type and rules, nothing painted behind them. */
export default function AeroTools({ active, closing }: { active: ModuleId; closing: boolean }) {
  const actions = useOSActions()
  const { label } = modules[modules.findIndex((module) => module.id === active)]
  return <section className="aero-column" data-tool={active} aria-label={label} inert={closing}>
    <header>
      <h3>{label}</h3>
      <button type="button" onClick={() => actions.setActiveModule(null)}>Sink</button>
    </header>
    {active === 'console' && <Console />}
    {active === 'telemetry' && <Telemetry />}
    {active === 'search' && <Search />}
    {active === 'media' && <Media />}
  </section>
}

function Console() {
  const logs = useRecentLogs()
  const actions = useOSActions()
  const line = useCommandLine()
  return <>
    <form onSubmit={(event) => {
      event.preventDefault()
      const input = event.currentTarget.elements.namedItem('command') as HTMLInputElement
      actions.execute(input.value)
      line.resetHistory()
      input.value = ''
    }}>
      <input ref={line.takeFocus} onKeyDown={line.onKeyDown} onInput={line.onInput} data-os-command name="command" aria-label="Console command" autoComplete="off" />
      <button type="submit" aria-label="Run command">Run</button>
    </form>
    <div role="group" aria-label="Quick commands">
      {quickCommands.map((command) => <button type="button" key={command} onClick={() => actions.execute(command)}>{command}</button>)}
    </div>
    <ol role="log" aria-label="Console logs">
      {logs.map((log) => <li key={log.id}><time>{log.timestamp}</time> {log.input && <b>{log.input} · </b>}{log.output}</li>)}
    </ol>
  </>
}

function Telemetry() {
  const actions = useOSActions()
  const { liveLatencyMs, selectedChannel, stressMode } = useOS((state) => state.telemetryState)
  return <>
    <p><strong>{liveLatencyMs.toFixed(1)}</strong> ms</p>
    <div role="group" aria-label="Telemetry channels">
      {channels.map((channel, index) => <button type="button" key={channel} aria-pressed={selectedChannel === index} onClick={() => actions.setChannel(index)}>{channel}</button>)}
    </div>
    <button type="button" aria-pressed={stressMode} onClick={() => actions.setStress(!stressMode)}>Stress mode · {stressMode ? 'rough' : 'glassy'}</button>
  </>
}

function Search() {
  const actions = useOSActions()
  const query = useOS((state) => state.searchQuery)
  const results = searchNodes(query)
  const [expanded, setExpanded] = useState('')
  return <>
    <input aria-label="Search nodes" value={query} onChange={(event) => actions.setSearch(event.currentTarget.value)} />
    <ul>{results.map((node) => <li key={node.coordinate}>
      <button type="button" aria-expanded={expanded === node.coordinate} onClick={() => setExpanded(expanded === node.coordinate ? '' : node.coordinate)}>
        <strong>{node.label}</strong><span>{node.coordinate} · {node.score}%</span>
      </button>
      {expanded === node.coordinate && <div>
        <p>{node.text}</p>
        <button type="button" onClick={() => actions.inspectNode(node)}>Surface in Console</button>
      </div>}
    </li>)}</ul>
    {!results.length && <output aria-live="off">Nothing rises.</output>}
  </>
}

function Media() {
  const actions = useOSActions()
  const { trackIndex, progress, isPlaying, soundEnabled } = useOS((state) => state.mediaState)
  const track = tracks[trackIndex]
  return <>
    <p><strong>{clockText(progress)}</strong> of {clockText(track.duration)}</p>
    <output aria-live="off">{track.title} · {track.frequency} Hz {track.wave}</output>
    <input type="range" min="0" max={track.duration} step=".1" value={progress} aria-label="Playback position" onChange={(event) => actions.seek(+event.currentTarget.value)} />
    <div role="group" aria-label="Transport">
      <button type="button" aria-label="Previous track" onClick={() => actions.setTrack(trackIndex - 1)}>Previous</button>
      <button type="button" onClick={actions.togglePlayback}>{isPlaying ? 'Pause' : 'Play'}</button>
      <button type="button" aria-label="Next track" onClick={() => actions.setTrack(trackIndex + 1)}>Next</button>
      <button type="button" aria-pressed={soundEnabled} onClick={actions.toggleSound}>Sound</button>
    </div>
  </>
}
