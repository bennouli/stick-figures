import { expect, test } from 'vitest'
import { type Instrument, KIT } from '../../exercise/model'
import { nameOf, switchesFor } from '../drumSwitches'

const namesFor = (...drums: Instrument[]) => switchesFor(drums).map(nameOf)

test('there is a switch for each thing that is struck, in the order of KIT (rule P11)', () => {
  expect(namesFor(...(Object.keys(KIT) as Instrument[]))).toEqual(['Kick', 'Hi-hat pedal', 'Snare', 'Hi-hat', 'High tom', 'Mid tom', 'Floor tom', 'Ride', 'Crash', 'Crash 2', 'Splash', 'China'])
})

test('all ways to strike it share its switch (rule P11)', () => {
  expect(namesFor('snareCrossStick', 'snareRim')).toEqual(['Snare'])
  expect(namesFor('rideBell', 'hihatOpen', 'hihatHalf')).toEqual(['Hi-hat', 'Ride'])
})
