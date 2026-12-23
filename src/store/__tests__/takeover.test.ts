import { afterEach, describe, expect, it, vi } from 'vitest'
import { breakableConnection } from '../../test/connection'
import { inIndexedDB, startAgain } from '../../test/tabs'
import { createDeviceStore, deviceStore } from '../deviceStore'
import { contentAt, contentsOf, removing, saving, setting } from '../held'
import { moveOutOfLocalStorage } from '../takeover'
import { USER_SETTINGS, userSettings } from '../userSettings'

// Rules D5 to D7: what the app kept in localStorage before the device store is taken over at every start.

const EXERCISES = 'stick-figures.exercises'
const ROUTINES = 'stick-figures.routines'
const AUTOFILL = 'stick-figures.editor.autofill'
const VOICES = 'stick-figures.editor.voices'

const NOW = 7000
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const routine = (id: string, name: string, more: object = {}) => ({ id, name, items: [{ id: `${id}-1`, exerciseId: 'paradiddle', tempo: 66 }], ...more })
/** The old version of the app stores these under one of its keys. */
const old = (key: string, ...entries: unknown[]) => localStorage.setItem(key, JSON.stringify(entries))

/** The app starts: the store is loaded and takes over what the old keys hold. */
const start = async () => {
  await startAgain()
  await moveOutOfLocalStorage(deviceStore(), NOW)
}

const exercises = () => contentsOf(deviceStore().records(), 'exercise').map(({ content }) => content)
const routines = () => contentsOf(deviceStore().records(), 'routine').map(({ content }) => content)
const keepRunning = (id: string) => contentAt(deviceStore().records(), 'routine-prefs', id)

afterEach(() => vi.restoreAllMocks())

describe('moving out of localStorage', () => {
  it('D5: takes over the exercises and routines of the old keys, as records the account never had, and removes the keys', async () => {
    old(EXERCISES, own('own-1', 'My fill'), own('own-2', 'My groove'))
    old(ROUTINES, routine('r1', 'Warm-up'), routine('r2', 'Fills'))
    await start()
    expect(exercises()).toEqual([own('own-1', 'My fill'), own('own-2', 'My groove')])
    expect(routines()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Fills')])
    expect((await inIndexedDB()).records).toContainEqual({ kind: 'exercise', id: 'own-1', arrival: 0, state: 'unsent', doc: own('own-1', 'My fill'), savedAt: NOW, base: null })
    expect(localStorage.getItem(EXERCISES)).toBeNull()
    expect(localStorage.getItem(ROUTINES)).toBeNull()
    // And they are there the next time the app starts.
    await start()
    expect(exercises()).toHaveLength(2)
    expect(routines()).toHaveLength(2)
  })

  it("D5: puts a routine's Keep running into a record of its own, and leaves it out of the routine", async () => {
    old(ROUTINES, routine('r1', 'Warm-up', { keepRunning: false }), routine('r2', 'Fills', { keepRunning: true }), routine('r3', 'Grooves'))
    await start()
    expect(routines()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Fills'), routine('r3', 'Grooves')])
    expect(keepRunning('r1')).toEqual({ keepRunning: false })
    expect(keepRunning('r2')).toEqual({ keepRunning: true })
    // A routine that never said anything about it gets no record: no record means on.
    expect((await inIndexedDB()).records.filter((record) => (record as { kind: string }).kind === 'routine-prefs')).toHaveLength(2)
  })

  it("D5: leaves alone an entry whose id the store knows: the store's copy counts", async () => {
    deviceStore().change(saving({ kind: 'exercise', id: 'own-1' }, own('own-1', 'In the store'), null, 1))
    deviceStore().change(saving({ kind: 'routine', id: 'r1' }, routine('r1', 'In the store'), null, 1))
    deviceStore().change(setting({ kind: 'routine-prefs', id: 'r2' }, { keepRunning: true }, 1))
    old(EXERCISES, own('own-1', 'Old'), own('own-2', 'New to the store'))
    old(ROUTINES, routine('r1', 'Old', { keepRunning: false }), routine('r2', 'New to the store', { keepRunning: false }))
    await start()
    expect(exercises()).toEqual([own('own-1', 'In the store'), own('own-2', 'New to the store')])
    expect(routines()).toEqual([routine('r1', 'In the store'), routine('r2', 'New to the store')])
    // The Keep running of a routine the store knows is not taken, and neither is one the store has already.
    expect(keepRunning('r1')).toBeUndefined()
    expect(keepRunning('r2')).toEqual({ keepRunning: true })
    expect(localStorage.getItem(EXERCISES)).toBeNull()
    expect(localStorage.getItem(ROUTINES)).toBeNull()
  })

  it('D5: doing it twice changes nothing, also when a tab with the old version has written the old keys again', async () => {
    const write = () => {
      old(EXERCISES, own('own-1', 'My fill'))
      old(ROUTINES, routine('r1', 'Warm-up', { keepRunning: false }))
      localStorage.setItem(AUTOFILL, 'false')
    }
    write()
    await start()
    const once = await inIndexedDB()
    write()
    await startAgain()
    await moveOutOfLocalStorage(deviceStore(), NOW + 1)
    expect(await inIndexedDB()).toEqual(once)
    expect({ ...localStorage }).toEqual({})
  })

  it.each([
    ['no list', '{"exercise":{"id":"own-1"}}'],
    ['no JSON', '['],
    ['nothing', 'null'],
    ['a list of what has no id to keep it under', JSON.stringify([null, 'own-1', {}, { exercise: {} }, { exercise: { id: '' } }, { exercise: { id: 7 } }, { id: '' }, { name: 'Warm-up' }])],
  ])('D5: takes nothing from old text that is %s, and removes it', async (_, text) => {
    localStorage.setItem(EXERCISES, text)
    localStorage.setItem(ROUTINES, text)
    await start()
    expect((await inIndexedDB()).records).toEqual([])
    expect({ ...localStorage }).toEqual({})
  })

  it('D5: takes over an entry the app cannot show as it is, so nothing of it is lost; it is stored and not shown (rule D10)', async () => {
    const strange = { exercise: { id: 'own-1', title: 'From long ago', steps: [1, 0, 1, 0] } }
    old(EXERCISES, strange, own('own-2'))
    await start()
    expect(exercises()).toEqual([own('own-2')])
    expect((await inIndexedDB()).records).toContainEqual(expect.objectContaining({ id: 'own-1', doc: strange }))
  })

  it("D6: takes over the editor's two settings as the one record of the user settings, and removes the keys", async () => {
    localStorage.setItem(AUTOFILL, 'false')
    localStorage.setItem(VOICES, 'separate')
    await start()
    expect(userSettings(deviceStore().records())).toEqual({ autofill: false, voices: 'separate' })
    expect((await inIndexedDB()).records).toEqual([{ ...USER_SETTINGS, arrival: 0, state: 'unsent', doc: { autofill: false, voices: 'separate' }, savedAt: NOW, base: null }])
    expect({ ...localStorage }).toEqual({})
  })

  it.each<[string, string, string | null, object]>([
    ['only autofill, switched on', AUTOFILL, 'true', { autofill: true, voices: 'single' }],
    ['only autofill, switched off', AUTOFILL, 'false', { autofill: false, voices: 'single' }],
    ['only the voice mode', VOICES, 'separate', { autofill: true, voices: 'separate' }],
    ['a voice mode there is none of', VOICES, 'three', { autofill: true, voices: 'single' }],
  ])('D6: reads the old settings as the editor did: %s', async (_, key, text, settings) => {
    localStorage.setItem(key, text ?? '')
    await start()
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toEqual(settings)
  })

  it('D6: makes no user settings when neither of the old keys is there', async () => {
    old(EXERCISES, own('own-1'))
    await start()
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toBeUndefined()
  })

  it('D6: leaves the user settings of the store as they are, and still removes the old keys', async () => {
    deviceStore().change(setting(USER_SETTINGS, { autofill: true, voices: 'single' }, 1))
    localStorage.setItem(AUTOFILL, 'false')
    localStorage.setItem(VOICES, 'separate')
    await start()
    expect(userSettings(deviceStore().records())).toEqual({ autofill: true, voices: 'single' })
    expect({ ...localStorage }).toEqual({})
  })

  it('D2: has what it takes over before it is stored, so that the first screen shows it', async () => {
    old(EXERCISES, own('own-1', 'My fill'))
    await startAgain()
    const moving = moveOutOfLocalStorage(deviceStore(), NOW)
    expect(exercises()).toEqual([own('own-1', 'My fill')])
    // D7: and the old key is still there, because IndexedDB does not hold it yet.
    expect(localStorage.getItem(EXERCISES)).not.toBeNull()
    await moving
    expect(localStorage.getItem(EXERCISES)).toBeNull()
  })

  it('D7: keeps the old keys when the takeover cannot be written, and tries again at the next start', async () => {
    old(EXERCISES, own('own-1', 'My fill'))
    localStorage.setItem(VOICES, 'separate')
    await startAgain()
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('No room', 'QuotaExceededError')
    })
    await moveOutOfLocalStorage(deviceStore(), NOW)
    expect(transaction).toHaveBeenCalled()
    // For this visit the app has them from memory.
    expect(exercises()).toEqual([own('own-1', 'My fill')])
    expect(localStorage.getItem(EXERCISES)).not.toBeNull()
    expect(localStorage.getItem(VOICES)).toBe('separate')
    transaction.mockRestore()
    expect((await inIndexedDB()).records).toEqual([])
    await start()
    expect(exercises()).toEqual([own('own-1', 'My fill')])
    expect((await inIndexedDB()).records).toHaveLength(2)
    expect({ ...localStorage }).toEqual({})
  })

  it('D7: removes the old keys as soon as the takeover is stored, also when IndexedDB works only later in the visit: what the user deletes after that does not come back at the next start', async () => {
    old(EXERCISES, own('own-1', 'My fill'))
    const connection = await breakableConnection()
    connection.drop()
    connection.refuse()
    await moveOutOfLocalStorage(deviceStore(), NOW)
    expect(exercises()).toEqual([own('own-1', 'My fill')])
    // What else is changed meanwhile waits too, and says nothing about the takeover.
    deviceStore().change(saving({ kind: 'exercise', id: 'own-2' }, own('own-2'), null, NOW))
    await deviceStore().settled()
    expect(localStorage.getItem(EXERCISES)).not.toBeNull()

    connection.answer()
    deviceStore().change(removing({ kind: 'exercise', id: 'own-1' }, NOW))
    await deviceStore().settled()
    expect({ ...localStorage }).toEqual({})
    await start()

    expect(exercises()).toEqual([own('own-2')])
  })

  it('D7: keeps a key that was written again while the takeover was being stored: what is in it now was not taken over', async () => {
    old(EXERCISES, own('own-1'))
    old(ROUTINES, routine('r1', 'Warm-up'))
    await startAgain()
    const moving = moveOutOfLocalStorage(deviceStore(), NOW)
    old(EXERCISES, own('own-1'), own('own-2'))
    await moving
    expect(JSON.parse(localStorage.getItem(EXERCISES) ?? '')).toEqual([own('own-1'), own('own-2')])
    expect(localStorage.getItem(ROUTINES)).toBeNull()
    await start()
    expect(exercises()).toEqual([own('own-1'), own('own-2')])
    expect(localStorage.getItem(EXERCISES)).toBeNull()
  })

  it('D8: a store that runs from memory reads the old keys and does not remove them', async () => {
    old(EXERCISES, own('own-1', 'My fill'))
    old(ROUTINES, routine('r1', 'Warm-up', { keepRunning: false }))
    localStorage.setItem(AUTOFILL, 'false')
    const before = { ...localStorage }
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    const store = createDeviceStore()
    await store.load()
    await moveOutOfLocalStorage(store, NOW)
    expect(contentsOf(store.records(), 'exercise')).toHaveLength(1)
    expect(contentsOf(store.records(), 'routine')).toHaveLength(1)
    expect(userSettings(store.records())).toEqual({ autofill: false, voices: 'single' })
    expect({ ...localStorage }).toEqual(before)
  })

  it('D8: a browser that lets nobody read its storage has nothing to take over', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await moveOutOfLocalStorage(deviceStore(), NOW)
    expect(deviceStore().records().size).toBe(0)
  })

  it('E10: leaves the device settings in localStorage, untouched: the dock, the metronome and the analytics consent', async () => {
    const device = {
      'stick-figures.editor.controls': 'hidden',
      'stick-figures.metronome': JSON.stringify({ bpm: 96, beats: 3 }),
      'stick-figures.analytics-consent.cloudflare': 'denied',
    }
    for (const [key, text] of Object.entries(device)) localStorage.setItem(key, text)
    old(EXERCISES, own('own-1'))
    localStorage.setItem(AUTOFILL, 'false')
    await start()
    expect({ ...localStorage }).toEqual(device)
    expect((await inIndexedDB()).records).toHaveLength(2)
  })
})
