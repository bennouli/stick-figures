import type { Beat, Duration, Exercise, Instrument, Note } from './model'

// Small builders to keep the default exercises readable.
type Mods = Omit<Beat, 'duration' | 'notes'>
const n = (instrument: Instrument, mods: Omit<Note, 'instrument'> = {}): Note => ({ instrument, ...mods })
const b = (duration: Duration, notes: Note[] = [], mods: Mods = {}): Beat => ({ duration, notes, ...mods })
const r = (duration: Duration, mods: Mods = {}): Beat => b(duration, [], mods)
const t3 = { tuplet: { n: 3 } }
const repeat = <T>(times: number, make: (i: number) => T[]): T[] => Array.from({ length: times }, (_, i) => make(i)).flat()

const hh = () => n('hihat')
const sn = (mods: Omit<Note, 'instrument'> = {}) => n('snare', mods)
const bd = () => n('kick')

export const defaultExercises: Exercise[] = [
  {
    id: 'rock-8ths',
    title: 'Rock beat – eighths',
    description: 'The basic rock groove. Hi-hat eighths, snare on 2 and 4, kick on 1 and 3.',
    tempo: { start: 70, target: 120 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['groove', 'beginner'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          [b(8, [hh()]), b(8, [hh()]), b(8, [hh(), sn()]), b(8, [hh()]), b(8, [hh()]), b(8, [hh()]), b(8, [hh(), sn()]), b(8, [hh()])],
          [b(4, [bd()]), r(4), b(4, [bd()]), r(4)],
        ],
      },
    ],
  },
  {
    id: 'ghost-groove',
    title: 'Ghost note groove',
    description: 'Accented backbeat with quiet ghost notes on the snare in between.',
    tempo: { start: 60, target: 100 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['groove', 'ghost notes'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          [
            b(8, [hh()]), b(8, [hh()]),
            b(8, [hh(), sn({ accent: 'accent' })]), b(16, [hh()]), b(16, [sn({ ghost: true })]),
            b(16, [hh()]), b(16, [sn({ ghost: true })]), b(8, [hh()]),
            b(8, [hh(), sn({ accent: 'accent' })]), b(8, [hh()]),
          ],
          [b(8, [bd()]), b(8, [bd()]), r(4), r(8), b(8, [bd()]), r(4)],
        ],
      },
    ],
  },
  {
    id: 'shuffle',
    title: 'Shuffle',
    description: 'Triplet feel: the middle note of each eighth-note triplet is left out.',
    tempo: { start: 70, target: 120 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['groove', 'triplets'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          repeat(4, (i) => [b(4, i % 2 ? [hh(), sn()] : [hh()], t3), b(8, [hh()], t3)]),
          [b(4, [bd()]), r(4), b(4, [bd()]), r(4)],
        ],
      },
    ],
  },
  {
    id: 'six-eight',
    title: '6/8 groove',
    description: 'Hi-hat on every eighth, kick on 1, snare on 4.',
    tempo: { start: 60, target: 110 },
    timeSignature: { beats: 6, unit: 8 },
    tags: ['groove', 'odd'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          [b(8, [hh()]), b(8, [hh()]), b(8, [hh()]), b(8, [hh(), sn()]), b(8, [hh()]), b(8, [hh()])],
          [b(4, [bd()], { dots: 1 }), r(4, { dots: 1 })],
        ],
      },
    ],
  },
  {
    id: 'paradiddle',
    title: 'Single paradiddle',
    description: 'RLRR LRLL in sixteenths, accent on the first note of each group.',
    tempo: { start: 60, target: 120 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['rudiment'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          [...'RLRRLRLLRLRRLRLL'].map((s, i) =>
            b(16, [sn(i % 4 === 0 ? { accent: 'accent' } : {})], { sticking: s as 'R' | 'L' }),
          ),
        ],
      },
    ],
  },
  {
    id: 'flam-accent',
    title: 'Flam accent',
    description: 'Eighth-note triplets: accented flam, then two taps. The lead hand alternates.',
    tempo: { start: 50, target: 100 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['rudiment', 'flams', 'triplets'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        repeatEnd: 4,
        voices: [
          repeat(4, (i) => {
            const [a, c] = i % 2 ? ['L', 'R'] : ['R', 'L']
            return [
              b(8, [sn({ accent: 'accent' })], { ...t3, grace: 1, sticking: a as 'R' | 'L' }),
              b(8, [sn()], { ...t3, sticking: c as 'R' | 'L' }),
              b(8, [sn()], { ...t3, sticking: a as 'R' | 'L' }),
            ]
          }),
        ],
      },
    ],
  },
  {
    id: 'drag-buzz',
    title: 'Single drag tap & buzz',
    description: 'Bar 1: drags on every other eighth. Bar 2: buzz strokes on quarters.',
    tempo: { start: 50, target: 90 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['rudiment', 'drags', 'rolls'],
    builtIn: true,
    measures: [
      {
        repeatStart: true,
        voices: [
          repeat(2, () => [
            b(8, [sn({ accent: 'accent' })], { grace: 2, sticking: 'R' }),
            b(8, [sn()], { sticking: 'L' }),
            b(8, [sn({ accent: 'accent' })], { grace: 2, sticking: 'L' }),
            b(8, [sn()], { sticking: 'R' }),
          ]),
        ],
      },
      {
        repeatEnd: 4,
        voices: [repeat(4, (i) => [b(4, [sn()], { tremolo: 3, sticking: i % 2 ? 'L' : 'R' })])],
      },
    ],
  },
  {
    id: 'triplet-fill',
    title: 'Groove + sixteenth-triplet fill',
    description: 'One bar of groove, then a fill down the toms ending on a crash.',
    tempo: { start: 60, target: 100 },
    timeSignature: { beats: 4, unit: 4 },
    tags: ['fill', 'triplets'],
    builtIn: true,
    measures: [
      {
        voices: [
          [b(8, [hh()]), b(8, [hh()]), b(8, [hh(), sn()]), b(8, [hh()]), b(8, [hh()]), b(8, [hh()]), b(8, [hh(), sn()]), b(8, [hh()])],
          [b(4, [bd()]), r(4), b(4, [bd()]), r(4)],
        ],
      },
      {
        voices: [
          [
            ...(['snare', 'snare', 'snare', 'tomHigh', 'tomHigh', 'tomHigh'] as const).map((i, k) =>
              b(16, [n(i)], { ...t3, sticking: k % 2 ? 'L' : 'R' }),
            ),
            ...(['tomMid', 'tomMid', 'tomMid', 'tomFloor', 'tomFloor', 'tomFloor'] as const).map((i, k) =>
              b(16, [n(i)], { ...t3, sticking: k % 2 ? 'L' : 'R' }),
            ),
            b(8, [sn({ accent: 'accent' })]),
            b(8, [n('tomFloor', { accent: 'accent' })]),
            b(4, [n('crash', { accent: 'accent' })]),
          ],
          [r(2), r(4), b(4, [bd()])],
        ],
      },
    ],
  },
]
