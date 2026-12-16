import { tracks } from '../data/osData'

/**
 * The three tracks, written as scores rather than recordings. Nothing is fetched or sampled: every
 * sound is synthesised by src/audio/music.ts from the notes these functions return. A track is a
 * grid of steps, and the notes that start on a step come from a hash of the track and the step, so
 * any stretch of a track reads the same however it is cut: a seek lands on exactly the music that
 * plays through it.
 */

export type Voice = 'pad' | 'sub' | 'air' | 'bell' | 'kick' | 'hat' | 'bass' | 'stab' | 'spike' | 'grain' | 'click'

export type Note = {
  /** Seconds into the track. */
  at: number
  voice: Voice
  /** Hz. A pad or a stab sounds every pitch at once. */
  pitches: readonly number[]
  /** Seconds the note sounds, its release included. */
  length: number
  /** 0 to 1, before the voice's own scaling. */
  level: number
  /** -1 (left) to 1 (right). */
  pan: number
  /** What the voice shapes with it: a filter's cutoff or centre in Hz, a resonance, or an FM index. */
  colour: number
}

type Track = {
  /** Seconds per grid step. */
  step: number
  /** The longest note the track writes, so a seek can find every note still sounding. */
  longest: number
  notes: (step: number, at: number) => Note[]
}

/** 0 to 1 from integers: the same arguments always give the same number. */
function hash(...values: number[]) {
  let h = 2166136261
  for (const value of values) {
    h = Math.imul(h ^ value, 16777619)
    h ^= h >>> 13
    h = Math.imul(h, 0x5bd1e995)
    h ^= h >>> 15
  }
  return (h >>> 0) / 4294967296
}

const semitones = (root: number, steps: number) => root * 2 ** (steps / 12)
const note = (at: number, voice: Voice, pitches: readonly number[], length: number, level: number, pan = 0, colour = 0): Note =>
  ({ at, voice, pitches, length, level, pan, colour })

/**
 * SUB-HARMONIC DRIFT. Its chords come from the undertone series of its 43 Hz root, the mirror of
 * the harmonics: 16/n of a fixed tone for falling n. Four of them drift past, each a quarter of the
 * track, over a breathing sub at the root and a band of wind, with bells struck from the chord.
 */
function drift(): Track {
  const root = tracks[0].frequency
  const length = tracks[0].duration
  const section = length / 4
  const undertones = [[16, 12, 10, 8], [15, 12, 10, 9], [14, 11, 9, 7], [16, 12, 10, 8]]
  const chord = (index: number) => undertones[index].map((n) => root * 4 * 16 / n)
  const swell = [900, 1500, 2100, 1100]
  const step = .5
  return {
    step,
    longest: length,
    notes(index, at) {
      const out: Note[] = []
      if (index === 0) {
        out.push(note(0, 'sub', [root], length, .55))
        out.push(note(0, 'air', [700], length, .5, 0, 1400))
      }
      // Each chord comes in a little before its quarter begins, so the last one's release covers the change.
      for (let part = 0; part < 4; part++) {
        const start = Math.max(0, part * section - (part ? 1.5 : 0))
        if (Math.abs(at - start) < step / 2) out.push(note(start, 'pad', chord(part), Math.min(section + 3, length - start), .5, 0, swell[part]))
      }
      const part = Math.min(3, Math.floor(at / section))
      if (at > 2 && at < length - 3 && hash(0, index, 1) < [.05, .14, .2, .08][part]) {
        const tones = chord(part)
        const pitch = tones[Math.floor(hash(0, index, 2) * tones.length)] * (hash(0, index, 3) < .5 ? 2 : 4)
        out.push(note(at, 'bell', [pitch], 2.6, .25 + hash(0, index, 4) * .2, hash(0, index, 5) * 1.6 - .8))
      }
      return out
    },
  }
}

/**
 * XENO-SYNAPSE. Thirty-two bars of four, set so they fill its 62 seconds exactly. Synapses fire on
 * Euclidean rhythms that turn a step each bar over a minor-pentatonic line on its 65 Hz root, under
 * a dark chord held through each four-bar phrase: an intro, the full circuit, a breakdown that opens
 * the chord, and an outro of spikes alone.
 */
function synapse(): Track {
  const root = tracks[1].frequency
  const length = tracks[1].duration
  const step = length / (32 * 16)
  const scale = [0, 1, 3, 5, 7, 10]
  const roots = [0, 0, -4, -2, 0, -4, -2, -5]
  const pattern = [[0, 0], [3, 0], [6, 7], [10, 3], [13, 5]]
  // Five onsets spread as evenly as sixteen steps allow.
  const euclid = (position: number, turn: number) => (((position + turn) * 5) % 16) < 5
  return {
    step,
    longest: length,
    notes(index, at) {
      const out: Note[] = []
      const bar = Math.floor(index / 16)
      const position = index % 16
      const key = roots[Math.floor(bar / 4)]
      if (index === 0) {
        out.push(note(0, 'sub', [root], length, .3))
        out.push(note(0, 'air', [1200], length, .35, 0, 1600))
      }
      // The phrase's chord, held under it and into the next; the breakdown's opens brighter.
      if (bar % 4 === 0 && position === 0 && bar < 28) {
        const open = bar === 24
        out.push(note(at, 'pad', [0, 3, 7, 10].map((s) => semitones(root * 2, key + s)), Math.min(step * 16 * 4 + 1, length - at), open ? .4 : .22, 0, open ? 1300 : 800))
      }
      const quarter = position % 4 === 0
      if (quarter && ((bar >= 4 && bar < 28) || position === 0) && bar < 29) out.push(note(at, 'kick', [140], .4, bar < 4 ? .7 : .9))
      if (bar >= 4 && bar < 30 && position % 4 === 2) out.push(note(at, 'hat', [8000], .06, .32, .25))
      if (bar >= 8 && bar < 24 && position % 2 === 1 && hash(1, index, 1) < .35) out.push(note(at, 'hat', [9000], .04, .14, -.3))
      if (bar >= 4 && bar < 28) {
        const hit = pattern.find(([on]) => on === position)
        if (hit && hash(1, index, 2) > .15) out.push(note(at, 'bass', [semitones(root, key + hit[1])], .24, .62, 0, 700))
      }
      if (bar >= 8 && bar < 24 && bar % 2 === 0 && position === 0) {
        out.push(note(at, 'stab', [0, 3, 7, 10, 14].map((s) => semitones(root * 2, key + s)), .5, .3, 0, 1800))
      }
      const thin = bar < 2 ? .5 : bar >= 28 ? (31 - bar) / 4 : 1
      if (bar < 31 && euclid(position, bar % 4) && hash(1, index, 3) < thin) {
        const degree = scale[Math.floor(hash(1, index, 4) * scale.length)]
        const octave = 3 + Math.floor(hash(1, index, 5) * 2)
        out.push(note(at, 'spike', [semitones(root * 2 ** octave, key + degree)], .1, .28, hash(1, index, 6) * 1.8 - .9, 2 + hash(1, index, 7) * 4))
      }
      return out
    },
  }
}

/**
 * PLANCK NOISE. Quantum foam: grains of filtered noise at harmonics of its 87 Hz root, thickening
 * and thinning twice over the track, around a just-intonation chord of glass that collapses into a
 * new state every eighth of the track, each collapse marked by a click and a struck bell.
 */
function planck(): Track {
  const root = tracks[2].frequency
  const length = tracks[2].duration
  const step = 1 / 16
  const state = length / 8
  const ratios = [1, 5 / 4, 3 / 2, 15 / 8, 9 / 4, 8 / 3, 7 / 4]
  const chord = (which: number) => {
    const picked = ratios.filter((_, index) => hash(2, which, index) < .6).slice(0, 4)
    return (picked.length >= 3 ? picked : ratios.slice(0, 4)).map((ratio) => root * 2 * ratio)
  }
  return {
    step,
    longest: length,
    notes(index, at) {
      const out: Note[] = []
      if (index === 0) out.push(note(0, 'sub', [root], length, .3))
      const which = Math.round(at / state)
      if (Math.abs(at - which * state) < step / 2 && which < 8) {
        const tones = chord(which)
        out.push(note(at, 'pad', tones, Math.min(state + 1.2, length - at), .34, 0, 2400))
        out.push(note(at, 'click', [2000 + hash(2, which, 9) * 2000], .3, .45, hash(2, which, 10) * 1.4 - .7))
        out.push(note(at, 'bell', [tones[tones.length - 1] * 2], 3, .32, hash(2, which, 11) * 1.2 - .6))
      }
      const density = .1 + .45 * (.5 - .5 * Math.cos(at / length * Math.PI * 4))
      if (at < length - .1 && hash(2, index, 1) < density * .5) {
        const harmonic = 4 + Math.floor(hash(2, index, 2) * 28)
        out.push(note(at, 'grain', [root * harmonic], .03 + hash(2, index, 3) * .06, .12 + hash(2, index, 4) * .18, hash(2, index, 5) * 2 - 1, 8 + hash(2, index, 6) * 24))
      }
      return out
    },
  }
}

const scores: readonly Track[] = [drift(), synapse(), planck()]

/** Every note that starts in [from, to) of a track, in order. */
export function between(track: number, from: number, to: number): Note[] {
  const score = scores[track]
  const end = Math.min(to, tracks[track].duration)
  const out: Note[] = []
  for (let index = Math.max(0, Math.ceil(from / score.step - 1e-9)); index * score.step < end; index++) {
    for (const item of score.notes(index, index * score.step)) if (item.at >= from && item.at < end) out.push(item)
  }
  return out
}

/** Every note that started before `at` and is still sounding there: what a seek has to join half way. */
export function sounding(track: number, at: number): Note[] {
  const score = scores[track]
  return between(track, Math.max(0, at - score.longest), at).filter((item) => item.at + item.length > at)
}
