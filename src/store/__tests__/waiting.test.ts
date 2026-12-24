import { afterEach, describe, expect, it, vi } from 'vitest'
import { savingRoutine, settingKeepRunning, removingRoutine, routinesOf } from '../../routines/store'
import { runOnce } from '../../sync/run'
import { saveOwn } from '../../test/account'
import { type Connection, breakableConnection } from '../../test/connection'
import { own, routine, stored, storedOwn } from '../../test/routines'
import { newAccount, signedIn } from '../../test/sync'
import { create, edit, push } from '../../test/sync.contract'
import { behindTab, inIndexedDB } from '../../test/tabs'
import { type DeviceStore, deviceStore } from '../deviceStore'
import { discarding, heldAt, removing, saving } from '../held'
import { type DeviceRecord, type RecordKey, seen } from '../record'
import { changingUserSetting, userSettings } from '../userSettings'

// What becomes of a change that had to wait because the device could store nothing, when another tab, which
// could, has changed the same record since (rule Y12). The app's tab is the one that waits.

const FILL: RecordKey = { kind: 'exercise', id: 'own-0' }
const NOW = 5000

/** The titles of the user's exercises as the app shows them, each with whether it is the fill or another one. */
const exercises = () => storedOwn().map(({ exercise }) => [exercise.id === FILL.id ? 'the fill' : 'another', exercise.title])
/** The record of the fill as IndexedDB holds it. */
const fillInIndexedDB = async () => (await inIndexedDB()).records.find((record) => (record as DeviceRecord).id === FILL.id)

/**
 * The app's tab cannot store anything while `here` changes something in it, and finds that out. Meanwhile
 * `there` happens in another tab, which can. Then the app's tab comes to the front, and can again. Gives what
 * IndexedDB held of the fill before that.
 */
async function waitsWhile(here: () => void, there: (tab: DeviceStore) => unknown) {
  const connection = await cannotStore()
  here()
  await deviceStore().settled()
  expect(deviceStore().mode()).toBe('memory')
  const left = await meanwhile(connection, there)
  await comesToTheFront()
  expect(deviceStore().mode()).toBe('stored')
  return left
}

/** The app's tab has lost its connection to IndexedDB, and cannot open another. */
async function cannotStore() {
  await deviceStore().settled()
  vi.restoreAllMocks()
  const connection = await breakableConnection()
  connection.drop()
  connection.refuse()
  return connection
}

/** IndexedDB works again, and `there` happens in another tab before the app's tab knows. Gives what IndexedDB holds of the fill then. */
async function meanwhile(connection: Connection, there: (tab: DeviceStore) => unknown) {
  connection.answer()
  await behindTab(there)
  return fillInIndexedDB()
}

const comesToTheFront = async () => {
  document.dispatchEvent(new Event('visibilitychange'))
  await deviceStore().settled()
}

afterEach(() => vi.restoreAllMocks())

/** What stands around the device. Without an account there is nothing to sync, and no other device. */
interface Device {
  /** A sync run of another tab. */
  run(tab: DeviceStore): Promise<unknown>
  /** Another device of the account edits the fill. */
  elsewhere(title: string): Promise<unknown>
}

/** The fill, saved on a device without an account. */
async function onADeviceWithoutAccount(): Promise<Device> {
  saveOwn('own-0', 'As it was')
  return { run: async () => {}, elsewhere: async () => {} }
}

/** The fill on a device that is signed in and has synced it. */
async function onASignedInDevice(): Promise<Device> {
  const account = await newAccount()
  await push(account, [create('exercise', 'own-0', own('own-0', 'As it was'))])
  const { sync, line } = await signedIn(account)
  await sync()
  return {
    run: (tab) => runOnce(tab, line),
    elsewhere: (title) => push(account, [edit('exercise', 'own-0', 1, own('own-0', title))]),
  }
}

/** What the other tab can have done to the fill, with what the app shows of it afterwards. */
const CHANGED: Array<[string, () => Promise<Device>, (tab: DeviceStore, device: Device) => unknown, string[]]> = [
  ['saved it, without an account', onADeviceWithoutAccount, (tab) => saveOwn('own-0', 'Newer', tab), ['Newer']],
  ['saved it, which has not reached the account', onASignedInDevice, (tab) => saveOwn('own-0', 'Newer', tab), ['Newer']],
  [
    'saved it, which has reached the account',
    onASignedInDevice,
    async (tab, { run }) => {
      saveOwn('own-0', 'Newer', tab)
      await run(tab)
    },
    ['Newer'],
  ],
  [
    'saved it, which was set aside because the account has another version',
    onASignedInDevice,
    async (tab, { run, elsewhere }) => {
      saveOwn('own-0', 'Newer', tab)
      await elsewhere('Theirs')
      await run(tab)
    },
    ['Theirs'],
  ],
  ['deleted it, without an account', onADeviceWithoutAccount, (tab) => tab.change(removing(FILL, NOW)), []],
  ['deleted it, which has not reached the account', onASignedInDevice, (tab) => tab.change(removing(FILL, NOW)), []],
  [
    'deleted it, which has reached the account',
    onASignedInDevice,
    async (tab, { run }) => {
      tab.change(removing(FILL, NOW))
      await run(tab)
    },
    [],
  ],
]

/** What another tab can do that changes nothing of what the fill holds. */
const UNCHANGED: Array<[string, () => Promise<Device>, (tab: DeviceStore, device: Device) => unknown]> = [
  ['changed nothing', onADeviceWithoutAccount, () => {}],
  ['saved another exercise', onADeviceWithoutAccount, (tab) => saveOwn('own-1', 'Another', tab)],
  [
    'sent the last save to the account',
    async () => {
      const device = await onASignedInDevice()
      saveOwn('own-0', 'Saved before')
      return device
    },
    (tab, { run }) => run(tab),
  ],
]

describe('a save that had to wait', () => {
  it.each(CHANGED)('Y12: becomes an exercise of its own when another tab has changed the exercise since, and that stays as it is: it %s', async (_, device, there, shown) => {
    const on = await device()
    const left = await waitsWhile(() => saveOwn('own-0', 'Older'), (tab) => there(tab, on))

    expect(await fillInIndexedDB()).toEqual(left)
    expect(exercises()).toEqual([...shown.map((title) => ['the fill', title]), ['another', 'Older']])
    // It is there also after a restart, and as one that the account never had.
    const copy = (await inIndexedDB()).records.find((record) => (record as DeviceRecord).id !== FILL.id)
    expect(copy).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { title: 'Older' } } })
  })

  it.each(UNCHANGED)('Y12: is stored as before when the exercise holds what it held: the other tab %s', async (_, device, there) => {
    const on = await device()
    await waitsWhile(() => saveOwn('own-0', 'Older'), (tab) => there(tab, on))

    expect(exercises()).toContainEqual(['the fill', 'Older'])
    expect(exercises()).not.toContainEqual(['another', 'Older'])
    expect(await fillInIndexedDB()).toMatchObject({ state: 'unsent', doc: { exercise: { title: 'Older' } } })
  })

  it('Y12: is stored as before when the other tab has saved the same', async () => {
    await onADeviceWithoutAccount()
    await waitsWhile(() => saveOwn('own-0', 'The same'), (tab) => saveOwn('own-0', 'The same', tab))
    expect(exercises()).toEqual([['the fill', 'The same']])
  })

  it('Y12: ends a swap that it was made on, also one of which the account has no trace, when nobody else has changed that', async () => {
    const swapped: DeviceRecord = { ...FILL, arrival: 4, state: 'swapped', account: null, swap: { doc: own('own-0', 'Set aside'), savedAt: 2 } }
    deviceStore().change(() => [[swapped, swapped]])
    await waitsWhile(() => saveOwn('own-0', 'Older'), () => {})
    expect(await fillInIndexedDB()).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { title: 'Older' } } })
    expect(exercises()).toEqual([['the fill', 'Older']])
  })

  it('Y12: of two only the last becomes an exercise, and one only', async () => {
    await onADeviceWithoutAccount()
    const left = await waitsWhile(
      () => {
        saveOwn('own-0', 'Older')
        saveOwn('own-0', 'Older, again')
      },
      (tab) => saveOwn('own-0', 'Newer', tab),
    )
    expect(await fillInIndexedDB()).toEqual(left)
    expect(exercises()).toEqual([
      ['the fill', 'Newer'],
      ['another', 'Older, again'],
    ])
  })

  it('Y12: so it is when the second is made only once the device stores again', async () => {
    await onADeviceWithoutAccount()
    const connection = await cannotStore()
    saveOwn('own-0', 'Older')
    await deviceStore().settled()
    await meanwhile(connection, (tab) => saveOwn('own-0', 'Newer', tab))

    saveOwn('own-0', 'Older, again')
    await deviceStore().settled()

    expect(exercises()).toEqual([
      ['the fill', 'Newer'],
      ['another', 'Older, again'],
    ])
  })

  it('Y12: is shown as the exercise that it becomes while it still waits, as soon as the tab knows of the other one’s save', async () => {
    await onADeviceWithoutAccount()
    const connection = await cannotStore()
    saveOwn('own-1', 'Made before that')
    saveOwn('own-0', 'Older')
    await deviceStore().settled()
    await meanwhile(connection, (tab) => saveOwn('own-0', 'Newer', tab))
    // Only the first of the two is stored before the connection goes again. The other tab's is not the app's.
    connection.drop()
    connection.dropNext('aborted', 1)
    connection.refuse(1)
    await comesToTheFront()

    expect(deviceStore().mode()).toBe('memory')
    expect(exercises()).toEqual([
      ['the fill', 'Newer'],
      ['another', 'Made before that'],
      ['another', 'Older'],
    ])
  })

  it('Y12: goes on waiting until it is stored, and becomes one exercise however often that is tried', async () => {
    await onADeviceWithoutAccount()
    const connection = await cannotStore()
    saveOwn('own-0', 'Older')
    await deviceStore().settled()
    await meanwhile(connection, (tab) => saveOwn('own-0', 'Newer', tab))
    // The other tab's connection is of no use any more: the next one is the app's. Over that the save is stored,
    // and the app hears that it is not. After that nothing can be opened again.
    connection.drop()
    connection.dropNext('stored and not said')
    connection.refuse(1)
    await comesToTheFront()
    expect(deviceStore().mode()).toBe('memory')

    connection.answer()
    await comesToTheFront()

    expect(deviceStore().mode()).toBe('stored')
    expect(exercises()).toEqual([
      ['the fill', 'Newer'],
      ['another', 'Older'],
    ])
  })

  it('Y12: becomes a routine of its own when it is one of a routine', async () => {
    const key: RecordKey = { kind: 'routine', id: 'r1' }
    const save = (name: string, store: DeviceStore, instead?: string) =>
      void store.change(savingRoutine(routine('r1', name), { opened: seen(heldAt(store.records(), key)), changed: true, instead }, NOW))
    save('As it was', deviceStore())
    await waitsWhile(() => save('Older', deviceStore(), 'r2'), (tab) => save('Newer', tab))
    expect(stored()).toEqual([routine('r1', 'Newer'), routine('r2', 'Older')])
  })
})

describe('a delete that had to wait', () => {
  it.each(CHANGED)('Y12: does nothing when another tab has changed the exercise since: it %s', async (_, device, there, shown) => {
    const on = await device()
    const left = await waitsWhile(() => deviceStore().change(removing(FILL, NOW)), (tab) => there(tab, on))
    expect(await fillInIndexedDB()).toEqual(left)
    expect(exercises()).toEqual(shown.map((title) => ['the fill', title]))
  })

  it.each(UNCHANGED)('Y12: is carried out as before when the exercise holds what it held: the other tab %s', async (_, device, there) => {
    const on = await device()
    await waitsWhile(() => deviceStore().change(removing(FILL, NOW)), (tab) => there(tab, on))
    expect(exercises()).not.toContainEqual(['the fill', expect.anything()])
  })

  it('Y12: does nothing either when it was made after a save that waits, once the device stores again: it was that save it was to delete', async () => {
    await onADeviceWithoutAccount()
    const connection = await cannotStore()
    saveOwn('own-0', 'Older')
    await deviceStore().settled()
    const left = await meanwhile(connection, (tab) => saveOwn('own-0', 'Newer', tab))

    deviceStore().change(removing(FILL, NOW))
    await deviceStore().settled()

    expect(await fillInIndexedDB()).toEqual(left)
    expect(exercises()).toEqual([
      ['the fill', 'Newer'],
      ['another', 'Older'],
    ])
  })

  describe('of a routine', () => {
    const save = (name: string, store: DeviceStore) => store.change(savingRoutine(routine('r1', name), { opened: seen(heldAt(store.records(), { kind: 'routine', id: 'r1' })), changed: true }, NOW))
    const inTheStore = () => routinesOf(deviceStore().records())

    it('Y12: leaves its Keep running too when another tab has changed the routine since', async () => {
      save('As it was', deviceStore())
      deviceStore().change(settingKeepRunning('r1', false, NOW))
      await waitsWhile(() => deviceStore().change(removingRoutine('r1', NOW)), (tab) => save('Newer', tab))
      expect(inTheStore()).toEqual([{ ...routine('r1', 'Newer'), keepRunning: false }])
    })

    it('E6: takes its Keep running along when another tab has switched only that since', async () => {
      save('As it was', deviceStore())
      deviceStore().change(settingKeepRunning('r1', false, NOW))
      await waitsWhile(() => deviceStore().change(removingRoutine('r1', NOW)), (tab) => tab.change(settingKeepRunning('r1', true, NOW)))
      expect((await inIndexedDB()).records).toEqual([])
    })
  })
})

describe('any other change that had to wait', () => {
  it('Y12: of the user settings does nothing when another tab has changed them since, and is stored as before when not', async () => {
    const autofillOff = () => deviceStore().change(changingUserSetting('autofill', false, NOW))
    await waitsWhile(autofillOff, () => {})
    expect(userSettings(deviceStore().records())).toEqual({ autofill: false, voices: 'single' })

    deviceStore().change(changingUserSetting('autofill', true, NOW))
    await waitsWhile(autofillOff, (tab) => tab.change(changingUserSetting('voices', 'separate', NOW)))
    expect(userSettings(deviceStore().records())).toEqual({ autofill: true, voices: 'separate' })
  })

  it('Y12: of Keep running does nothing when another tab has changed it since, and is stored as before when not', async () => {
    const keepRunning = () => stored().map((made) => made.keepRunning)
    const switches = (on: boolean, store = deviceStore()) => store.change(settingKeepRunning('r1', on, NOW))
    deviceStore().change(savingRoutine(routine('r1', 'Warm-up'), { opened: null, changed: true }, NOW))
    // Never switched before, so there is no record of it yet.
    await waitsWhile(() => switches(false), (tab) => switches(true, tab))
    expect(keepRunning()).toEqual([true])

    await waitsWhile(() => switches(false), () => {})
    expect(keepRunning()).toEqual([false])
  })

  it('Y12: a discard ends the swap that was shown, and leaves one that another tab has set aside since', async () => {
    const swapped = (mine: string): DeviceRecord => ({ ...FILL, arrival: 4, state: 'swapped', account: { version: 3, doc: own('own-0', 'Theirs'), savedAt: 1 }, swap: { doc: own('own-0', mine), savedAt: 2 } })
    const puts = (record: DeviceRecord) => () => [[record, record]] as [[RecordKey, DeviceRecord]]
    const discards = () => deviceStore().change(discarding(FILL))
    deviceStore().change(puts(swapped('Mine')))
    // The other tab keeps the account's version open, and its next save is set aside in place of the first.
    await waitsWhile(discards, (tab) => tab.change(saving(FILL, own('own-0', 'Newer'), { arrival: 3 }, NOW)))
    expect(heldAt(deviceStore().records(), FILL)).toMatchObject({ state: 'swapped', swap: { doc: own('own-0', 'Newer') } })

    await waitsWhile(discards, () => {})
    expect(heldAt(deviceStore().records(), FILL)).toMatchObject({ state: 'synced', doc: own('own-0', 'Theirs') })
  })
})

describe('a change that did not have to wait', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['in a tab that has not heard of the other one’s yet', async () => {}],
    ['in a tab whose connection was lost, over a new one', async () => (await breakableConnection()).drop()],
  ])('Y12: replaces what another tab has saved before: on one device the last save counts, %s', async (_, before) => {
    await onADeviceWithoutAccount()
    await deviceStore().settled()
    await before()
    await behindTab((tab) => saveOwn('own-0', 'Newer', tab))

    saveOwn('own-0', 'The last')
    await deviceStore().settled()
    expect(exercises()).toEqual([['the fill', 'The last']])

    await behindTab((tab) => saveOwn('own-0', 'Newer', tab))
    deviceStore().change(removing(FILL, NOW))
    await deviceStore().settled()
    expect(exercises()).toEqual([])
  })
})
