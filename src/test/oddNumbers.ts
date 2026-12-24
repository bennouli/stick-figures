import type { Beat, Exercise, TimeSignature, Tuplet } from '../exercise/model'

// Exercises with numbers that no version of the app writes, and that finite JSON can hold. What draws or
// edits an exercise has to come to an end with them, and with a result of a usual size.

const FOUR_FOUR: TimeSignature = { beats: 4, unit: 4 }

const withBar = (timeSignature: TimeSignature, voices: Exercise['measures'][number]['voices']): Exercise => ({
  id: 'own-odd',
  title: 'Odd',
  tempo: { start: 80 },
  timeSignature,
  measures: [{ voices }],
})

/** A snare in this tuplet with a rest after it, over a kick on the first beat and one on the third. */
const withTuplet = (tuplet: Tuplet): Exercise => {
  const kick: Beat = { duration: 2, notes: [{ instrument: 'kick' }] }
  return withBar(FOUR_FOUR, [
    [
      { duration: 4, tuplet, notes: [{ instrument: 'snare' }] },
      { duration: 4, tuplet, notes: [] },
    ],
    [kick, kick],
  ])
}

const BEATS = [1e308, 1e300, 1e9, 1000, 0.3, 0, -4, -1e300]

const TUPLETS: Tuplet[] = [
  { n: 1, in: -1e20 },
  { n: 3, in: -1 },
  { n: -3 },
  { n: 0 },
  { n: 2.5 },
  { n: 1e9, in: 1 },
  { n: 1e9, in: 1e9 },
  { n: 1e308 },
  { n: 1e-300 },
  { n: -1e-300 },
  { n: 3, in: 1e308 },
  { n: 3, in: 5e-324 },
]

/** Each such exercise by what is odd about it. */
export const ODD_EXERCISES: Array<[string, Exercise]> = [
  ...BEATS.flatMap((beats): Array<[string, Exercise]> => [
    [`empty bars of ${beats} beats`, withBar({ beats, unit: 4 }, [[], []])],
    [`a bar of ${beats} beats with one note in it`, withBar({ beats, unit: 2 }, [[{ duration: 4, notes: [{ instrument: 'snare' }] }], [{ duration: 4, notes: [{ instrument: 'kick' }] }]])],
  ]),
  ...TUPLETS.map((tuplet): [string, Exercise] => [`the tuplet ${JSON.stringify(tuplet)}`, withTuplet(tuplet)]),
]
