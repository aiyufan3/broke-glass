import { tracks } from '../data/osData'
import { between, sounding } from './score'
import type { Note, Voice } from './score'

/** The transport as the core holds it. */
export type Transport = { isPlaying: boolean; trackIndex: number; progress: number; soundEnabled: boolean }

/** The core's actions that the system's media controls (lock screen, notification, media keys) call. */
export type Controls = { togglePlayback: () => void; setTrack: (index: number) => void; seek: (seconds: number) => void }

export type Music = {
  /**
   * Follows the transport. The core calls it on every change it makes (`exact`: a seek is heard at
   * once) and on every tick of its clock, when the music is set back in step if the two have parted.
   */
  sync: (transport: Transport, exact?: boolean) => void
  dispose: () => void
}

/**
 * Seconds of music scheduled ahead of the audio clock. Behind another tab a browser may fire timers
 * only once a second, so there the schedule runs further ahead.
 */
const AHEAD = .2
const AHEAD_HIDDEN = 1.5
const PERIOD = 50
/** How far the core's clock and the audio clock may part before the music is set back in step. */
const SLACK = .75
const EXACT = .05
/** Voices that hold: a seek joins them half way. A struck note that has already sounded is left out. */
const HELD: ReadonlySet<Voice> = new Set(['pad', 'sub', 'air'])

/** The core plays the tracks one after another and round again; this is where each begins in that cycle. */
const starts = tracks.map((_, index) => tracks.slice(0, index).reduce((sum, track) => sum + track.duration, 0))
const cycle = tracks.reduce((sum, track) => sum + track.duration, 0)

/** The track sounding `time` seconds into the music, and when that playing of it began. */
function locate(time: number) {
  const lap = Math.floor(time / cycle) * cycle
  let track = 0
  while (track < tracks.length - 1 && time - lap >= starts[track + 1]) track++
  return { track, begins: lap + starts[track] }
}

type Sounding = { gain: GainNode; sources: AudioScheduledSourceNode[]; begins: number; end: number }

/** A short stereo room, decaying from noise: the reverb is synthesised like everything else. */
function room(context: BaseAudioContext, seconds: number) {
  const buffer = context.createBuffer(2, Math.round(context.sampleRate * seconds), context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2
  }
  return buffer
}

function noise(context: BaseAudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/**
 * The music of the core: the score in src/audio/score.ts played on Web Audio voices. The core's
 * transport decides what plays; this follows it, and keeps time by the audio clock in between.
 */
export function createMusic(context: AudioContext, controls: Controls): Music {
  const out = context.createGain()
  out.gain.value = 0
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -18
  compressor.knee.value = 14
  compressor.ratio.value = 3
  compressor.attack.value = .008
  compressor.release.value = .3
  const dry = context.createGain()
  const send = context.createGain()
  const reverb = context.createConvolver()
  reverb.buffer = room(context, 3)
  const wet = context.createGain()
  wet.gain.value = .34
  dry.connect(compressor)
  send.connect(reverb).connect(wet).connect(compressor)
  compressor.connect(out).connect(context.destination)
  const hiss = noise(context)

  let running = false
  /** The audio clock's time at the start of the music: the music is `currentTime - origin` seconds in. */
  let origin = 0
  /** Every note that starts before this many seconds into the music is scheduled. */
  let scheduled = 0
  let timer: number | undefined
  let voices: Sounding[] = []
  let last: Transport | undefined

  /** A voice's output: an envelope gain, panned, into the dry mix and the room. */
  function strip(at: number, end: number, level: number, pan: number, wetness: number, attack: number, release: number) {
    const gain = context.createGain()
    const floor = .0001
    // Silent until the note: a voice scheduled ahead is not heard before it, nor when it is cancelled.
    gain.gain.value = 0
    gain.gain.setValueAtTime(0, at)
    // It rises in amplitude and dies away in decibels, as a struck or bowed thing does: a long swell is heard from its start.
    gain.gain.linearRampToValueAtTime(level, at + attack)
    gain.gain.setValueAtTime(Math.max(floor, level), Math.max(at + attack, end - release))
    gain.gain.exponentialRampToValueAtTime(floor, end)
    const panner = context.createStereoPanner()
    panner.pan.value = pan
    gain.connect(panner)
    panner.connect(dry)
    if (wetness > 0) {
      const amount = context.createGain()
      amount.gain.value = wetness
      panner.connect(amount).connect(send)
    }
    return gain
  }

  function oscillator(type: OscillatorType, frequency: number, detune = 0) {
    const node = context.createOscillator()
    node.type = type
    node.frequency.value = frequency
    node.detune.value = detune
    return node
  }

  /** Looped noise; each hit enters it at a random point, so no two are the same grain. */
  function hissy() {
    const node = context.createBufferSource()
    node.buffer = hiss
    node.loop = true
    return node
  }

  /** Holds a parameter at its present value, so a new ramp starts from where the sound is, without a click. */
  function hold(param: AudioParam, now: number) {
    // One call where the browser has it, so no render quantum falls between cancelling and holding.
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now)
    else {
      const value = param.value
      param.cancelScheduledValues(now)
      param.setValueAtTime(value, now)
    }
  }

  /** Plays one note from `at` (audio clock), joining it `into` seconds after its own start. */
  function play(item: Note, at: number, into = 0) {
    const length = item.length - into
    // A struck note that comes too late after a stall of the page is left out rather than sounded off the beat.
    if (length <= .02 || (at < context.currentTime - .05 && !HELD.has(item.voice))) return
    const end = at + length
    // A note joined half way fades in instead of starting again.
    const attack = (own: number) => into > 0 ? Math.min(.4, length / 2) : own
    const sources: AudioScheduledSourceNode[] = []
    let gain: GainNode
    const start = (node: AudioScheduledSourceNode) => {
      if (node instanceof AudioBufferSourceNode) node.start(at, Math.random() * hiss.duration)
      else node.start(at)
      node.stop(end + .05)
      sources.push(node)
    }
    switch (item.voice) {
      case 'pad': {
        gain = strip(at, end, item.level / Math.sqrt(item.pitches.length), item.pan, .7, attack(3.2), Math.min(4, length / 2))
        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.Q.value = .7
        filter.frequency.setValueAtTime(320, at)
        filter.frequency.linearRampToValueAtTime(item.colour, at + length / 2)
        filter.frequency.linearRampToValueAtTime(380, end)
        filter.connect(gain)
        item.pitches.forEach((pitch, index) => {
          for (const [type, cents] of [['sine', -4], ['triangle', 5]] as const) {
            const node = oscillator(type, pitch, cents + index)
            const level = context.createGain()
            level.gain.value = type === 'sine' ? .7 : .3
            node.connect(level).connect(filter)
            start(node)
          }
        })
        break
      }
      case 'sub': {
        gain = strip(at, end, item.level, 0, 0, attack(4), Math.min(5, length / 2))
        const tone = oscillator('sine', item.pitches[0])
        // The sub breathes: a slow swell of a quarter of its level.
        const breath = context.createGain()
        breath.gain.value = .75
        const lfo = oscillator('sine', .11)
        const depth = context.createGain()
        depth.gain.value = .25
        lfo.connect(depth).connect(breath.gain)
        tone.connect(breath).connect(gain)
        start(tone)
        start(lfo)
        break
      }
      case 'air': {
        gain = strip(at, end, item.level * .12, 0, .9, attack(6), Math.min(6, length / 2))
        const source = hissy()
        const band = context.createBiquadFilter()
        band.type = 'bandpass'
        band.Q.value = 1.4
        band.frequency.value = item.pitches[0]
        const sweep = oscillator('sine', .045)
        const reach = context.createGain()
        reach.gain.value = item.colour / 4
        sweep.connect(reach).connect(band.frequency)
        source.connect(band).connect(gain)
        start(source)
        start(sweep)
        break
      }
      case 'bell': {
        gain = strip(at, end, item.level, item.pan, .8, .004, length - .004)
        for (const [ratio, level] of [[1, 1], [2.76, .5], [5.4, .25], [8.93, .12]]) {
          const node = oscillator('sine', item.pitches[0] * ratio)
          const partial = context.createGain()
          partial.gain.setValueAtTime(level, at)
          partial.gain.exponentialRampToValueAtTime(.0001, at + length / ratio ** .5)
          node.connect(partial).connect(gain)
          start(node)
        }
        break
      }
      case 'kick': {
        gain = strip(at, end, item.level, 0, 0, .002, length - .002)
        const node = oscillator('sine', item.pitches[0])
        node.frequency.setValueAtTime(item.pitches[0], at)
        node.frequency.exponentialRampToValueAtTime(46, at + .12)
        node.connect(gain)
        start(node)
        break
      }
      case 'hat': {
        gain = strip(at, end, item.level, item.pan, .15, .001, length - .001)
        const source = hissy()
        const high = context.createBiquadFilter()
        high.type = 'highpass'
        high.frequency.value = item.pitches[0]
        source.connect(high).connect(gain)
        start(source)
        break
      }
      case 'bass': {
        gain = strip(at, end, item.level, 0, .1, .005, length - .005)
        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.Q.value = 6
        filter.frequency.setValueAtTime(item.colour, at)
        filter.frequency.exponentialRampToValueAtTime(180, end)
        filter.connect(gain)
        const body = oscillator(tracks[1].wave, item.pitches[0])
        const under = oscillator('sine', item.pitches[0] / 2)
        body.connect(filter)
        under.connect(filter)
        start(body)
        start(under)
        break
      }
      case 'stab': {
        gain = strip(at, end, item.level / Math.sqrt(item.pitches.length), item.pan, .5, .01, length - .01)
        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.setValueAtTime(item.colour, at)
        filter.frequency.exponentialRampToValueAtTime(400, end)
        filter.connect(gain)
        item.pitches.forEach((pitch, index) => {
          const node = oscillator(index % 2 ? 'sawtooth' : 'triangle', pitch, index * 3 - 6)
          const level = context.createGain()
          level.gain.value = index % 2 ? .25 : .6
          node.connect(level).connect(filter)
          start(node)
        })
        break
      }
      case 'spike': {
        gain = strip(at, end, item.level, item.pan, .45, .002, length - .002)
        const carrier = oscillator('sine', item.pitches[0])
        const modulator = oscillator('sine', item.pitches[0] * 1.41)
        const index = context.createGain()
        index.gain.setValueAtTime(item.pitches[0] * item.colour, at)
        index.gain.exponentialRampToValueAtTime(item.pitches[0] * .1, end)
        modulator.connect(index).connect(carrier.frequency)
        carrier.connect(gain)
        start(carrier)
        start(modulator)
        break
      }
      case 'grain': {
        gain = strip(at, end, item.level, item.pan, .7, .002, length - .002)
        const source = hissy()
        const band = context.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = item.pitches[0]
        band.Q.value = item.colour
        source.connect(band).connect(gain)
        start(source)
        break
      }
      case 'click': {
        gain = strip(at, end, item.level, item.pan, .6, .001, length - .001)
        const ping = oscillator('sine', item.pitches[0])
        const tick = context.createGain()
        tick.gain.setValueAtTime(1, at)
        tick.gain.exponentialRampToValueAtTime(.0001, at + length)
        ping.connect(tick).connect(gain)
        const source = hissy()
        const burst = context.createGain()
        burst.gain.setValueAtTime(.8, at)
        burst.gain.exponentialRampToValueAtTime(.0001, at + .004)
        source.connect(burst).connect(gain)
        start(ping)
        start(source)
        break
      }
      default:
        return
    }
    voices.push({ gain, sources, begins: at, end })
  }

  /** Fades out every voice that is sounding, and cancels every one that has not begun. */
  function silence(seconds: number) {
    const now = context.currentTime
    for (const voice of voices) {
      const waiting = voice.begins > now
      if (!waiting) {
        hold(voice.gain.gain, now)
        voice.gain.gain.setTargetAtTime(0, now, seconds / 4)
      }
      for (const source of voice.sources) {
        try { source.stop(waiting ? now : now + seconds) } catch { /* already stopped */ }
      }
    }
    voices = []
  }

  function topUp() {
    if (!running) return
    const until = context.currentTime - origin + (document.hidden ? AHEAD_HIDDEN : AHEAD)
    while (scheduled < until) {
      // A stretch that crosses the end of a track goes on into the next, as the core's clock does.
      const { track, begins } = locate(scheduled)
      const to = Math.min(until, begins + tracks[track].duration)
      if (!(to > scheduled)) break
      for (const item of between(track, scheduled - begins, to - begins)) play(item, origin + begins + item.at)
      scheduled = to
    }
    const now = context.currentTime
    voices = voices.filter((voice) => voice.end > now)
  }

  /** Starts the music `time` seconds into the cycle. */
  function begin(time: number) {
    silence(.08)
    const now = context.currentTime + .05
    running = true
    origin = now - time
    scheduled = time
    const { track, begins } = locate(time)
    for (const item of sounding(track, time - begins)) if (HELD.has(item.voice)) play(item, now, time - begins - item.at)
    topUp()
    timer ??= window.setInterval(topUp, PERIOD)
    hold(out.gain, context.currentTime)
    out.gain.setTargetAtTime(.5, context.currentTime, .08)
  }

  function stop() {
    if (timer !== undefined) window.clearInterval(timer)
    timer = undefined
    running = false
    hold(out.gain, context.currentTime)
    out.gain.setTargetAtTime(0, context.currentTime, .04)
    silence(.2)
    // Faded out, the output is let go: the device can sleep, and on iOS the app that the music interrupted can play
    // again. Play resumes it inside its gesture.
    window.setTimeout(() => { if (!running && context.state === 'running') void context.suspend().catch(() => {}) }, 400)
  }

  const session = 'mediaSession' in navigator ? navigator.mediaSession : null
  // The core syncs every change it makes, so the last transport synced is the one the core holds.
  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => { if (!last?.isPlaying) controls.togglePlayback() }],
    ['pause', () => { if (last?.isPlaying) controls.togglePlayback() }],
    ['previoustrack', () => controls.setTrack((last?.trackIndex ?? 0) - 1)],
    ['nexttrack', () => controls.setTrack((last?.trackIndex ?? 0) + 1)],
    ['seekto', (details) => { if (details.seekTime !== undefined) controls.seek(details.seekTime) }],
  ]
  for (const [action, handler] of handlers) {
    try { session?.setActionHandler(action, handler) } catch { /* not offered by this browser */ }
  }
  const artwork = [{ src: new URL('icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }]
  let shown = -1
  let showing = false

  /** The lock screen, the notification and the media keys show what the core is playing. */
  function show(transport: Transport) {
    if (!session) return
    const track = tracks[transport.trackIndex]
    if (transport.trackIndex !== shown) session.metadata = new MediaMetadata({ title: track.title, artist: 'broke-glass', album: 'Next-Era Y3K', artwork })
    shown = transport.trackIndex
    showing = transport.isPlaying
    session.playbackState = showing ? 'playing' : 'paused'
    try { session.setPositionState({ duration: track.duration, position: Math.min(transport.progress, track.duration), playbackRate: 1 }) } catch { /* not offered */ }
  }

  /** The system paused the music, not the reader: it plays again when the system resumes it. */
  let held = false
  /** The audio clock at the last tick, and when it last moved. */
  let clock = 0
  let moved = 0

  function sync(transport: Transport, exact = false) {
    last = transport
    if (exact) held = false
    if (exact || transport.trackIndex !== shown || transport.isPlaying !== showing) show(transport)
    if (!transport.isPlaying || !transport.soundEnabled) {
      if (running) stop()
      return
    }
    // Suspended, by this page after a pause or by the browser before a first sound: asked to resume, the music
    // starts when it does.
    if (context.state !== 'running') {
      void context.resume().catch(() => {})
      return
    }
    const now = context.currentTime
    if (now === clock && running && !exact) {
      // The audio clock stands still while the output claims to run: nothing is scheduled against a clock that does not
      // move. iOS, back from the background, can leave it so; a machine under load can stall it for a while. Every two
      // seconds of it, the output is let go and taken again, as a Pause and a Play would, and the transport plays on.
      if (performance.now() - moved > 2000) {
        moved = performance.now()
        void context.suspend().then(() => context.resume()).catch(() => {})
      }
      return
    }
    clock = now
    moved = performance.now()
    const time = starts[transport.trackIndex] + transport.progress
    if (running) {
      const apart = ((now - origin - time) % cycle + cycle) % cycle
      if (Math.min(apart, cycle - apart) <= (exact ? EXACT : SLACK)) return
    }
    begin(time)
  }

  const changed = () => {
    if (context.state === 'running') {
      if (held && !last?.isPlaying) controls.togglePlayback()
      else if (last) sync(last)
    } else if ((context.state as string) === 'interrupted' && running && last?.isPlaying) {
      // The system paused the output: on iOS the lock screen's pause does, and so does a call. The core pauses
      // too, so every view says what is heard, and it plays again when the system resumes the output.
      controls.togglePlayback()
      held = true
    }
  }
  context.addEventListener('statechange', changed)

  return {
    sync,
    dispose() {
      stop()
      context.removeEventListener('statechange', changed)
      for (const [action] of handlers) {
        try { session?.setActionHandler(action, null) } catch { /* not offered */ }
      }
      if (session) {
        session.metadata = null
        session.playbackState = 'none'
      }
      out.disconnect()
    },
  }
}
