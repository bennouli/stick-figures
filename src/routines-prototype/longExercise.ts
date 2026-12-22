// PROTOTYPE: a 32-bar exercise, too long for one screen, to see how practising copes with it.
import type { Beat, Exercise, Instrument, Measure, Note } from '../exercise/model'

const n = (instrument: Instrument, mods: Omit<Note, 'instrument'> = {}): Note => ({ instrument, ...mods })
const b = (duration: Beat['duration'], ...notes: Note[]): Beat => ({ duration, notes })
const hh = n('hihat')
const sn = n('snare', { accent: 'accent' })
const ghost = n('snare', { ghost: true })
const bd = n('kick')

/** Hi-hat eighths with the backbeat; `kicks` are the eighths (0 to 7) the kick plays on. */
const groove = (kicks: number[], open = false): Measure => ({
  voices: [
    Array.from({ length: 8 }, (_, i) => b(8, open && i === 7 ? n('hihatOpen') : hh, ...(i === 2 || i === 6 ? [sn] : []))),
    Array.from({ length: 8 }, (_, i) => b(8, ...(kicks.includes(i) ? [bd] : []))),
  ],
})

/** Sixteenths with ghost notes between the hi-hats. */
const ghosted = (kicks: number[]): Measure => ({
  voices: [
    Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? b(16, hh, ...(i === 4 || i === 12 ? [sn] : [])) : b(16, ...(i % 4 === 3 ? [ghost] : [])))),
    Array.from({ length: 8 }, (_, i) => b(8, ...(kicks.includes(i) ? [bd] : []))),
  ],
})

/** A bar of sixteenths around the kit. */
const fill = (drums: Instrument[]): Measure => ({
  voices: [drums.flatMap((d) => Array.from({ length: 4 }, (_, i) => b(16, n(d, i === 0 ? { accent: 'accent' } : {})))), [b(4, bd), b(4, bd), b(4, bd), b(4, bd)]],
})

const phrase = (i: number): Measure[] => [
  groove([0, 4]),
  groove([0, 3, 4]),
  i % 2 ? ghosted([0, 5]) : groove([0, 4, 5], true),
  i === 3 ? fill(['snare', 'tomHigh', 'tomMid', 'tomFloor']) : i % 2 ? fill(['snare', 'snare', 'tomHigh', 'tomFloor']) : ghosted([0, 3, 4, 7]),
]

export const longExercise: Exercise = {
  id: 'prototype-long',
  title: 'Long study, 32 bars',
  description: 'Prototype only: too long for one screen.',
  tempo: { start: 76 },
  timeSignature: { beats: 4, unit: 4 },
  builtIn: true,
  measures: [0, 1, 2, 3, 0, 1, 2, 3].flatMap(phrase),
}
