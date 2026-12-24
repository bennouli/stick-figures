import { expect, test } from 'vitest'
import { librarySound, regionFor } from '@/test/library'
import type { Region } from '../library'
import { plan } from '../select'

const planOf = (...regions: Region[]) => plan(librarySound('Snare', { regions })).map(({ upTo, takes }) => [upTo, ...takes.map((take) => take.map(({ sample }) => sample).join('+'))])

/** Layers that share out the velocities evenly, named after the highest one they are for. */
const evenLayers = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const [below, top] = [Math.round((127 * index) / count), Math.round((127 * (index + 1)) / count)]
    return regionFor(String(top), below + 1, top)
  })

test('up to four layers are all kept (rule I7)', () => {
  expect(planOf(...evenLayers(3))).toEqual([[42, '42'], [85, '85'], [127, '127']])
  expect(planOf(...evenLayers(4))).toHaveLength(4)
})

test('of more layers four are kept, spread over the velocities, with the loudest (rule I7)', () => {
  expect(planOf(...evenLayers(16))).toEqual([[32, '32'], [64, '64'], [95, '95'], [127, '127']])
  // Many layers where drums are played loud, as in some kits.
  expect(planOf(regionFor('a', 1, 90), ...[100, 105, 110, 115, 120, 127].map((top, index, tops) => regionFor(String(top), (tops[index - 1] ?? 90) + 1, top)))).toEqual([
    [90, 'a'], [100, '100'], [105, '105'], [127, '127'],
  ])
})

test('the hardest stroke has a layer, and velocities without a sample have none', () => {
  expect(planOf(regionFor('soft', 1, 40), regionFor('hard', 80, 100))).toEqual([[40, 'soft'], [127, 'hard']])
  expect(planOf({ sample: 'always' })).toEqual([[127, 'always']])
})

test('microphones that change at different velocities stay together (rule I7)', () => {
  expect(planOf(regionFor('close soft', 1, 60), regionFor('close hard', 61, 127), { sample: 'room' })).toEqual([[60, 'close soft+room'], [127, 'close hard+room']])
})

test('takes come in the order of their turns, three at most, each with all its microphones (rule I7)', () => {
  const turns = [3, 1, 0, 2].flatMap((at) => ['close', 'room'].map((microphone): Region => ({ sample: `${microphone} ${at}`, turn: { at, of: 4 } })))
  expect(planOf(...turns)).toEqual([[127, 'close 0+room 0', 'close 1+room 1', 'close 2+room 2']])
})

test('takes that are chosen by chance are takes too, and so are both together', () => {
  const chances = [0, 0.5].map((from): Region => ({ sample: String(from), chance: { from, below: from + 0.5 } }))
  expect(planOf(...chances)).toEqual([[127, '0', '0.5']])
  expect(planOf(...chances.flatMap((region) => [0, 1].map((at) => ({ ...region, sample: `${region.sample} ${at}`, turn: { at, of: 2 } }))))).toEqual([[127, '0 0', '0 1', '0.5 0']])
})

test('a sample that is there for every turn is not taken for several takes', () => {
  expect(planOf({ sample: 'close' }, { sample: 'room', turn: { at: 0, of: 2 } }, { sample: 'room', turn: { at: 1, of: 2 } })).toHaveLength(1)
  expect(planOf({ sample: 'only' })).toEqual([[127, 'only']])
})

test('a turn that never comes is left out', () => {
  expect(planOf({ sample: 'a', turn: { at: 4, of: 4 } }, { sample: 'b', chance: { from: 0.5, below: 0.5 } })).toEqual([])
  expect(planOf()).toEqual([])
})
