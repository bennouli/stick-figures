import { expect, test } from 'vitest'
import { librarySound, regionFor } from '@/test/library'
import { UnusableFile } from '../../archive/files'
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

test('where each velocity has a recording of its own, its neighbours are the other takes of a layer (rule I7)', () => {
  // MuldjordKit as SF2 takes turns in this way: three or more recordings that are about as strong, one velocity after the other.
  const regions = Array.from({ length: 127 }, (_, index) => ['left', 'right'].map((side) => regionFor(`${'abc'[index % 3]} ${side}`, index + 1, index + 1))).flat()
  const take = (name: string) => `${name} left+${name} right`
  expect(planOf(...regions)).toEqual([
    [32, take('b'), take('a'), take('c')], [63, take('c'), take('b'), take('a')], [95, take('b'), take('a'), take('c')],
    // Above the hardest stroke there is none.
    [127, take('a'), take('c'), take('b')],
  ])
})

test('neighbours are no takes where a recording is for many velocities, or a layer has takes already', () => {
  // A special sample for the hardest stroke, as some kits have it.
  expect(planOf(regionFor('usual', 1, 126), regionFor('hardest', 127, 127))).toEqual([[126, 'usual'], [127, 'hardest']])
  expect(planOf(regionFor('a', 1, 125), regionFor('b', 126, 126), ...[0, 1].map((at) => regionFor(`c${at}`, 127, 127, { turn: { at, of: 2 } })))).toEqual([[125, 'a'], [126, 'b', 'c0'], [127, 'c0', 'c1']])
  // The same recording again would be no other take.
  expect(planOf(regionFor('same', 126, 126), regionFor('same', 127, 127, { level: 1 }))).toEqual([[126, 'same'], [127, 'same']])
})

test('a turn that never comes is left out', () => {
  expect(planOf({ sample: 'a', turn: { at: 4, of: 4 } }, { sample: 'b', chance: { from: 0.5, below: 0.5 } })).toEqual([])
  expect(planOf({ sample: 'a', chance: { from: 1, below: 2 } }, { sample: 'b', chance: { from: -Infinity, below: 0 } })).toEqual([])
  expect(planOf({ sample: 'a', chance: { from: -Infinity, below: Infinity } }, regionFor('b', NaN, 60))).toEqual([[127, 'a']])
  expect(planOf()).toEqual([])
})

test('takes that differ only for some chances are found behind others that are the same', () => {
  // The turns of a chance do not come at another one.
  const regions = [0, 1, 2].map((at): Region => ({ sample: String(at), turn: { at, of: 3 }, chance: { from: at / 3, below: (at + 1) / 3 } }))
  expect(planOf(...regions)).toEqual([[127, '0', '1', '2']])
})

test('velocities between two whole ones count as the whole ones within', () => {
  expect(planOf(regionFor('soft', 0, 60.5), regionFor('never', 60.6, 60.9), regionFor('hard', 60.5, 127))).toEqual([[60, 'soft'], [127, 'hard']])
})

// The time that Vitest gives a test is far too short for these when each region is compared with each other.
test.each<[string, (index: number, count: number) => Partial<Region>, string[]]>([
  ['a turn and a chance', (at, of) => ({ turn: { at, of }, chance: { from: at / of, below: (at + 1) / of } }), ['0', '1', '2']],
  ['a turn', (at, of) => ({ turn: { at, of } }), ['0', '1', '2']],
  ['a chance', (at, of) => ({ chance: { from: at / of, below: (at + 1) / of } }), ['0', '1', '2']],
])('100,000 regions, each with %s of its own, are planned at once (rule I4)', (_, more, takes) => {
  const regions = Array.from({ length: 100_000 }, (_, index): Region => ({ sample: String(index), ...more(index, 100_000) }))
  expect(planOf(...regions)).toEqual([[127, ...takes]])
})

test('100,000 regions, each with velocities of its own, are planned at once (rule I4)', () => {
  const at = (index: number) => 1 + (126 * index) / 100_000
  const regions = Array.from({ length: 100_000 }, (_, index) => regionFor(String(index), at(index), at(index + 1)))
  expect(planOf(...regions).map(([upTo]) => upTo)).toEqual([32, 63, 95, 127])
})

test('a stroke of more regions than any kit has is refused, for each of them has to be mixed (rule I4)', () => {
  const regions = Array.from({ length: 64 }, (_, index): Region => ({ sample: String(index) }))
  expect(planOf(...regions)).toHaveLength(1)
  expect(() => planOf(...regions, { sample: 'one more' })).toThrow(new UnusableFile('“Snare” plays more than 64 samples at once.'))
  // It does not matter how many there are in all.
  expect(planOf(...[[1, 60], [61, 127]].flatMap(([lowest, highest]) => regions.map(({ sample }) => regionFor(sample, lowest, highest))))).toHaveLength(2)
})
