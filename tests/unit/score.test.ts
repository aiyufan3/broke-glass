import { describe, expect, test } from 'vitest'
import { between, sounding } from '../../src/audio/score'
import type { Note, Voice } from '../../src/audio/score'
import { tracks } from '../../src/data/osData'

const voices: Voice[] = ['pad', 'sub', 'air', 'bell', 'kick', 'hat', 'bass', 'stab', 'spike', 'grain', 'click']

describe.each(tracks.map((track, index) => [track.title, index, track.duration] as const))('%s', (_title, track, duration) => {
  const all = between(track, 0, duration)

  test('writes playable notes, in order, that end with the track', () => {
    expect(all.length).toBeGreaterThan(20)
    all.forEach((note, index) => {
      expect(note.at).toBeGreaterThanOrEqual(index ? all[index - 1].at : 0)
      expect(note.at + note.length).toBeLessThanOrEqual(duration + 1e-9)
      expect(voices).toContain(note.voice)
      expect(note.length).toBeGreaterThan(0)
      expect(note.level).toBeGreaterThan(0)
      expect(note.level).toBeLessThanOrEqual(1)
      expect(Math.abs(note.pan)).toBeLessThanOrEqual(1)
      expect(note.pitches.length).toBeGreaterThan(0)
      for (const pitch of note.pitches) {
        expect(pitch).toBeGreaterThan(20)
        expect(pitch).toBeLessThan(16000)
      }
    })
  })

  test('reads the same however it is cut, so a seek lands on the music that plays through', () => {
    for (const cut of [.3, 7.77, duration / 2, duration - 1]) expect([...between(track, 0, cut), ...between(track, cut, duration)]).toEqual(all)
    expect(between(track, 0, duration)).toEqual(all)
  })

  test('never falls silent: a voice above the sub, which a phone speaker cannot play, sounds at every moment', () => {
    const heard = all.filter((note) => note.voice !== 'sub')
    for (let at = .05; at < duration - .05; at += .25) expect(heard.some((note) => note.at <= at && note.at + note.length > at), `${at.toFixed(2)} s`).toBe(true)
  })

  test('a seek joins exactly the notes still sounding there', () => {
    for (const at of [.5, 13.37, duration * .61, duration - .5]) expect(sounding(track, at)).toEqual(all.filter((note) => note.at < at && note.at + note.length > at))
  })
})

const only = (track: number, voice: Voice): Note[] => between(track, 0, tracks[track].duration).filter((note) => note.voice === voice)

test('SUB-HARMONIC DRIFT draws its four chords from the undertone series of its root', () => {
  const root = tracks[0].frequency
  const pads = only(0, 'pad')
  expect(pads).toHaveLength(4)
  for (const pad of pads) {
    for (const pitch of pad.pitches) {
      // An undertone of 64 times the root: 64 · root / pitch is a whole number.
      const n = 64 * root / pitch
      expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9)
      expect(Math.round(n)).toBeGreaterThanOrEqual(7)
      expect(Math.round(n)).toBeLessThanOrEqual(16)
    }
  }
  expect(only(0, 'sub')).toEqual([expect.objectContaining({ at: 0, pitches: [root], length: tracks[0].duration })])
})

test('XENO-SYNAPSE keeps its kick on the beat, through the circuit and not in the outro', () => {
  const beat = tracks[1].duration / (32 * 4)
  const kicks = only(1, 'kick')
  for (const kick of kicks) expect(Math.abs(kick.at / beat - Math.round(kick.at / beat))).toBeLessThan(1e-9)
  // Four bars of a single kick, twenty-four of four, then one to close.
  expect(kicks).toHaveLength(4 + 24 * 4 + 1)
  expect(Math.max(...kicks.map((kick) => kick.at))).toBeLessThan(29 * 4 * beat)
  expect(only(1, 'pad')).toHaveLength(7)
})

test('PLANCK NOISE collapses into a new state eight times, each marked by a click', () => {
  const state = tracks[2].duration / 8
  const clicks = only(2, 'click')
  expect(clicks.map((click) => click.at)).toEqual(Array.from({ length: 8 }, (_, index) => index * state))
  expect(only(2, 'pad')).toHaveLength(8)
  expect(only(2, 'grain').length).toBeGreaterThan(80)
})
