import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import { deviceStore } from '../store/deviceStore'
import { heldAt } from '../store/held'
import type { DeviceRecord, RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { everythingStored, routine, store, storeOwn } from '../test/routines'

// What the exercise editor and a routine's edit state store when they save (rules Y12 and Y17), with the
// real editors. A record arrives here as a sync run stores it: with a new arrival number.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

beforeEach(() => localStorage.clear())

/** One of the user's own exercises as the sheet editor stores it, with a bar to write into. */
const own = (id: string, title: string) => ({ exercise: { ...newSheetExercise(id), title } })
const exercise: RecordKey = { kind: 'exercise', id: 'own-1' }
const warmUp: RecordKey = { kind: 'routine', id: 'r1' }
const held = (key: RecordKey) => heldAt(deviceStore().records(), key)
/** A record arrives from the account while something is open: the store holds it as synced, under a new arrival number. */
const arrives = (key: RecordKey, doc: object, arrival: number) =>
  act(async () => {
    const record: DeviceRecord = { ...key, arrival, state: 'synced', doc, savedAt: 5000, base: arrival }
    deviceStore().change(() => [[key, record]])
    await deviceStore().settled()
  })
const stored = async (change: () => void) =>
  act(async () => {
    change()
    await deviceStore().settled()
  })
const rename = async (to: string) => {
  const name = await screen.findByRole('textbox', { name: 'Routine name' })
  await userEvent.clear(name)
  await userEvent.type(name, to)
}

describe('the exercise editor', () => {
  it('Y12: with no account nothing changes for the user: every save is stored as an unsent change, and the last one counts', async () => {
    await stored(() => storeOwn(own('own-1', 'Mine')))
    open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    expect(held(exercise)).toMatchObject({ state: 'unsent', base: null, arrival: 0 })
    const first = held(exercise)

    await tap('Snare')
    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: null, arrival: 0 })
    expect(held(exercise)).not.toEqual(first)
  })

  it('Y12: a save onto a record that arrived while the editor was open is a swap: the editor’s content is set aside, and the account’s is kept', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Kick')
    await arrives(exercise, own('own-1', 'Changed elsewhere'), 7)

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'swapped', arrival: 7, account: { doc: own('own-1', 'Changed elsewhere') }, swap: { doc: { exercise: { title: 'As opened' } } } })
  })

  it('Y12: a save onto the record the editor opened is an unsent change made from that version', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Kick')

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: 3, arrival: 3, doc: { exercise: { title: 'As opened' } } })
  })

  it('W12: the editor’s own save onto a record that arrived meanwhile is set aside, and the question comes before its next save: after the answer it remembers the record anew (rule Y12), so that save is no conflict', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Kick')
    await arrives(exercise, own('own-1', 'Changed elsewhere'), 7)
    await tap('Save')
    expect(held(exercise)?.state).toBe('swapped')
    // This is how the user learns that the save was set aside. Without the answer the next save would end the swap unseen.
    expect(await screen.findByRole('dialog', { name: '‘Changed elsewhere’ has a version on this device that was never sent' })).toBeTruthy()
    await tap('Open this device’s')

    await tap('Snare')
    await tap('Save')

    // Made from the version that the swap was beside, which is the one the editor remembers now.
    expect(held(exercise)).toMatchObject({ state: 'unsent', base: 7, arrival: 7, doc: { exercise: { title: 'As opened' } } })
  })

  it('Y17: Save without unsaved changes stores nothing for an exercise that is there, and still says that it is saved', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    const before = everythingStored()

    await tap('Save')

    expect(everythingStored()).toEqual(before)
    expect(held(exercise)).toMatchObject({ state: 'synced', base: 3 })
  })

  it('Y17: a Save that stores nothing is no save of the editor’s: its next save onto a record that arrived meanwhile is still a swap', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await arrives(exercise, own('own-1', 'Changed elsewhere'), 7)
    // Nothing is stored by this Save, so the editor still remembers the record it opened.
    await tap('Save')
    expect(held(exercise)).toMatchObject({ state: 'synced', doc: own('own-1', 'Changed elsewhere') })

    await tap('Kick')
    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'swapped', arrival: 7, account: { doc: own('own-1', 'Changed elsewhere') }, swap: { doc: { exercise: { title: 'As opened' } } } })
  })

  it('Y17: a change of the title alone is an unsaved change: Save stores it', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Exercise settings')
    await userEvent.type(await screen.findByDisplayValue('As opened'), ', renamed')
    await tap('Done')

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: 3, doc: { exercise: { title: 'As opened, renamed' } } })
  })

  it('Y17: a change of the time signature alone is an unsaved change: Save stores it', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Exercise settings')
    await tap('Fewer beats')
    await tap('Done')

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: 3, doc: { exercise: { timeSignature: { beats: 3 } } } })
  })

  it('Y17: a change of the start tempo alone is an unsaved change: Save stores it', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    open('/editor/own-1')
    await tap('Exercise settings')
    const tempo = await screen.findByRole('spinbutton', { name: 'Start tempo (BPM)' })
    await userEvent.clear(tempo)
    await userEvent.type(tempo, '132')
    await tap('Done')

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: 3, doc: { exercise: { tempo: { start: 132 } } } })
  })

  it('Y17: Save without unsaved changes ends no swap: the account’s version, opened through the question of rule W4 and saved unchanged, leaves the swap as it is (rule W7)', async () => {
    const swapped: DeviceRecord = { ...exercise, arrival: 7, state: 'swapped', account: { version: 7, doc: own('own-1', 'Changed elsewhere'), savedAt: 5000 }, swap: { doc: own('own-1', 'Mine'), savedAt: 6000 } }
    await stored(() => deviceStore().change(() => [[exercise, swapped]]))
    open('/editor/own-1')
    await tap('Open the account’s')

    await tap('Save')

    expect(held(exercise)).toEqual(swapped)
  })

  it('Y17: Save without unsaved changes stores a new exercise, which is not there yet', async () => {
    open('/editor/own-1')

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: null })
  })

  it('Y17: Save without unsaved changes brings back an exercise that was deleted while its editor was open', async () => {
    await stored(() => storeOwn(own('own-1', 'Mine')))
    open('/editor/own-1')
    await stored(() => storeOwn())

    await tap('Save')

    expect(held(exercise)).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { title: 'Mine' } } })
  })

  it('Y12: a copy is saved as a record of its own, which nobody opened: the exercise it was made from stays as it is', async () => {
    await arrives(exercise, own('own-1', 'As opened'), 3)
    await stored(() => store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 60 })))
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await tap('Save as a new copy')

    const copy: RecordKey = { kind: 'exercise', id: path().replace('/editor/', '') }
    expect(copy.id).not.toBe('own-1')
    expect(held(copy)).toMatchObject({ state: 'unsent', base: null, arrival: 0 })
    expect(held(exercise)).toMatchObject({ state: 'synced', base: 3 })
  })
})

describe('a routine’s edit state', () => {
  it('Y12: with no account nothing changes for the user: every save is stored as an unsent change, and the last one counts', async () => {
    await stored(() => store(routine('r1', 'Warm-up')))
    open('/routines/r1/edit')
    await rename('Renamed')
    await tap('Save')
    expect(held(warmUp)).toMatchObject({ state: 'unsent', base: null, doc: { name: 'Renamed' } })

    await tap('Edit')
    await rename('Renamed again')
    await tap('Save')

    expect(held(warmUp)).toMatchObject({ state: 'unsent', base: null, arrival: 0, doc: { name: 'Renamed again' } })
  })

  it('Y12: a save onto a routine that arrived while its edit state was open is a swap: what was edited is set aside, and the account’s is kept', async () => {
    await arrives(warmUp, routine('r1', 'As opened'), 3)
    open('/routines/r1/edit')
    await rename('Mine')
    await arrives(warmUp, routine('r1', 'Changed elsewhere'), 7)

    await tap('Save')

    expect(held(warmUp)).toMatchObject({ state: 'swapped', arrival: 7, account: { doc: { name: 'Changed elsewhere' } }, swap: { doc: { name: 'Mine' } } })
  })

  it('Y12: a save onto the routine the edit state opened is an unsent change made from that version', async () => {
    await arrives(warmUp, routine('r1', 'As opened'), 3)
    open('/routines/r1/edit')
    await rename('Mine')

    await tap('Save')

    expect(held(warmUp)).toMatchObject({ state: 'unsent', base: 3, arrival: 3, doc: { name: 'Mine' } })
  })

  it('Y17: Save without unsaved changes stores nothing for a routine that is there, and still leaves edit state', async () => {
    await arrives(warmUp, routine('r1', 'As opened'), 3)
    const { path } = open('/routines/r1/edit')
    await screen.findByRole('textbox', { name: 'Routine name' })
    const before = everythingStored()

    await tap('Save')

    expect(everythingStored()).toEqual(before)
    expect(path()).toBe('/routines/r1')
  })

  it('Y17: Save without unsaved changes stores a new routine, which is not there yet', async () => {
    const { path } = open('/routines')
    await tap('New routine')
    const key: RecordKey = { kind: 'routine', id: path().split('/')[2] }

    await tap('Save')

    expect(held(key)).toMatchObject({ state: 'unsent', base: null })
  })
})
