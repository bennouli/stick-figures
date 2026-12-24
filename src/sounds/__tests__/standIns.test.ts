import { expect, test } from 'vitest'
import { type Instrument, KIT } from '@/exercise/model'
import { soundSet, soundSetOf } from '@/test/sounds'
import type { SoundSet } from '../model'
import { soundFor } from '../standIns'

/** Whose sound each drum of a sound set is played with. */
const played = (set: SoundSet, ...drums: Instrument[]) => drums.map((drum) => soundFor(set, drum)?.drum ?? null)

test('a drum that has a sound is played with it, as it is', () => {
  expect(soundFor(soundSetOf('snare', 'crash'), 'crash')).toEqual({ drum: 'crash', gain: 1, rate: 1 })
})

test('a drum without a sound borrows the first one of its table that is there (rule S8)', () => {
  expect(played(soundSetOf('hihat', 'snare'), 'hihatPedal', 'snareRim')).toEqual(['hihat', 'snare'])
  expect(played(soundSetOf('snare', 'snareRim'), 'snareCrossStick')).toEqual(['snareRim'])
  expect(played(soundSetOf('snare'), 'snareCrossStick')).toEqual(['snare'])
  expect(played(soundSetOf('hihatPedal', 'hihatOpen'), 'hihat')).toEqual(['hihatPedal'])
  expect(played(soundSetOf('hihat', 'hihatOpen'), 'hihatHalf')).toEqual(['hihatOpen'])
  expect(played(soundSetOf('hihatHalf', 'crash'), 'hihatOpen')).toEqual(['hihatHalf'])
  expect(played(soundSetOf('crash', 'ride'), 'rideBell', 'crash2', 'splash', 'china')).toEqual(['ride', 'crash', 'crash', 'crash'])
  expect(played(soundSetOf('ride'), 'crash')).toEqual(['ride'])
})

test('a tom without a sound borrows the nearest one, tuned to where it belongs (rule S8)', () => {
  const onlyFloor = soundSetOf('tomFloor')
  expect(played(onlyFloor, 'tomHigh', 'tomMid')).toEqual(['tomFloor', 'tomFloor'])
  expect(soundFor(onlyFloor, 'tomHigh')!.rate).toBeGreaterThan(soundFor(onlyFloor, 'tomMid')!.rate)
  expect(soundFor(onlyFloor, 'tomMid')!.rate).toBeGreaterThan(1)

  expect(played(soundSetOf('tomHigh', 'tomMid'), 'tomFloor')).toEqual(['tomMid'])
  expect(soundFor(soundSetOf('tomHigh', 'tomMid'), 'tomFloor')!.rate).toBeLessThan(1)
})

test('what is borrowed is changed to fit: quieter, louder, or cut short (rule S8)', () => {
  expect(soundFor(soundSetOf('hihat'), 'hihatPedal')!.gain).toBeLessThan(1)
  expect(soundFor(soundSetOf('snare'), 'snareRim')!.gain).toBeGreaterThan(1)
  expect(soundFor(soundSetOf('hihatOpen'), 'hihat')!.seconds).toBeLessThan(soundFor(soundSetOf('hihatOpen'), 'hihatHalf')!.seconds!)
})

test('a stand-in that has no sound either is stood in for in turn, with both changes', () => {
  const set = soundSetOf('crash')
  const asRide = soundFor(set, 'ride')!
  expect(soundFor(set, 'rideBell')).toEqual({ drum: 'crash', rate: asRide.rate, gain: expect.closeTo(asRide.gain * soundFor(soundSetOf('ride'), 'rideBell')!.gain) })
})

test('a stand-in of its own table comes before one that only stands in for a stand-in', () => {
  // The open hi-hat would come first and borrow the crash; the closed one is there and is nearer.
  expect(played(soundSetOf('hihat', 'crash'), 'hihatHalf')).toEqual(['hihat'])
})

test('without a kick or a snare nothing stands in for them, and no drum is looked for in circles', () => {
  const allBut = (left: Instrument) => soundSetOf(...(Object.keys(KIT) as Instrument[]).filter((drum) => drum !== left))
  expect(soundFor(allBut('kick'), 'kick')).toBeNull()
  expect(soundFor(allBut('snare'), 'snare')).toBeNull()
  expect(played(soundSetOf('kick', 'snare'), 'crash', 'hihat', 'tomMid')).toEqual([null, null, null])
})

test('a drum without a single take counts as one without a sound', () => {
  const set = { ...soundSetOf('hihat').drums, hihatOpen: { layers: [{ upTo: 127, takes: [] }] } }
  expect(played(soundSet(set), 'hihatHalf')).toEqual(['hihat'])
})
