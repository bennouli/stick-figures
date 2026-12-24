import { afterEach, describe, expect, it, vi } from 'vitest'
import { hearing, removingData, takingOver } from '../../account/decision'
import { freshIds } from '../../account/freshIds'
import type { Mutation } from '../../sync/protocol'
import { type Connection, breakableConnection } from '../../test/connection'
import { runOnce } from '../../sync/run'
import { standInServer, unreliable } from '../../test/standInServer'
import { accountOf, newAccount, pushes, signedIn, withSession } from '../../test/sync'
import { create, edit, pull, push } from '../../test/sync.contract'
import { behindTab, freshBrowser, inIndexedDB, otherTab, startAgain } from '../../test/tabs'
import { ARRIVAL } from '../database'
import { connecting, type DeviceStep, forgettingAccount, removingAccountData } from '../device'
import { createDeviceStore, deviceStore } from '../deviceStore'
import { contentAt, contentsOf, heldAt, removing, saving, type Step } from '../held'
import type { DeviceRecord, RecordKey } from '../record'

// A device store whose database fails after it was open (rule D8). The browser drops the connection, as it
// does to an app in the background, and IndexedDB itself is as it was.

const NOW = 5000
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
/** The user saves an exercise that was not there. */
const save = (id: string, title = id): Step => saving(exercise(id), own(id, title), null, NOW)
/** Adds a letter to the title of an exercise: what is stored in the end says which steps were carried out, and in which order. */
const append =
  (id: string, letter: string): Step =>
  (held, unreadable) =>
    save(id, (contentAt(held, 'exercise', id)?.exercise.title ?? '') + letter)(new Map(), unreadable)
/** The titles of the exercises a store shows. */
const titles = (store = deviceStore()) => contentsOf(store.records(), 'exercise').map(({ content }) => content.exercise.title)
/** The titles of the exercises that IndexedDB holds. */
const storedTitles = async () => (await inIndexedDB()).records.map((record) => (record as { doc: ReturnType<typeof own> }).doc.exercise.title)
/** The app's tab comes to the front, and the store has done what it does then. */
const comesToTheFront = async () => {
  document.dispatchEvent(new Event('visibilitychange'))
  await deviceStore().settled()
}

afterEach(() => vi.restoreAllMocks())

it('D8: whoever hears that the store is loaded can ask it for something at once', async () => {
  const store = createDeviceStore()
  let asked: Promise<number> | undefined
  store.subscribe(() => (asked ??= store.carryOut(({ held }) => ({ changes: [], answer: held.size }))))
  await store.load()
  expect(await asked).toBe(0)
  store.close()
})

describe('a connection that the browser drops', () => {
  it.each<[string, (connection: Connection) => void]>([
    ['while nothing is going on', (connection) => connection.drop()],
    ['during the change’s own transaction', (connection) => connection.dropDuring('aborted')],
  ])('D8: a change is stored all the same, over a new connection, and the store never says that it runs from memory: %s', async (_, drops) => {
    const connection = await breakableConnection()
    const modes = new Set<string>()
    deviceStore().subscribe(() => modes.add(deviceStore().mode()))

    drops(connection)
    deviceStore().change(save('a'))
    expect(titles()).toEqual(['a'])
    await deviceStore().settled()

    expect(connection.opened()).toBe(1)
    expect(modes).toEqual(new Set(['stored']))
    await startAgain()
    expect(titles()).toEqual(['a'])
  })

  it('D11: a tab that comes to the front reads the store over a new connection', async () => {
    const connection = await breakableConnection()
    await behindTab((tab) => tab.change(save('a')))
    connection.drop()

    await comesToTheFront()

    expect(titles()).toEqual(['a'])
    expect(deviceStore().mode()).toBe('stored')
  })

  it('D8: changes made before, at and after the loss are stored in the order in which they were made, and each once', async () => {
    const connection = await breakableConnection()
    const shown: string[] = []
    deviceStore().subscribe(() => shown.push(titles().join()))
    connection.dropDuring('aborted', 1)
    connection.hold()

    for (const letter of 'abc') deviceStore().change(append('x', letter))
    // The first is stored, the second has failed, and the browser has not answered the new opening yet.
    await vi.waitFor(() => expect(connection.opened()).toBe(1))
    deviceStore().change(append('x', 'd'))
    expect(titles()).toEqual(['abcd'])
    connection.answer()
    deviceStore().change(append('x', 'e'))
    await deviceStore().settled()

    // Never a step back to what IndexedDB held in between.
    expect(shown).toEqual(['a', 'ab', 'abc', 'abcd', 'abcde'])
    expect(await storedTitles()).toEqual(['abcde'])
  })

  it('D8: the store is settled only once what failed is stored', async () => {
    const connection = await breakableConnection()
    connection.drop()
    connection.hold()
    deviceStore().change(save('a'))
    let settled = false
    const waiting = deviceStore()
      .settled()
      .then(() => (settled = true))
    await vi.waitFor(() => expect(connection.opened()).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(settled).toBe(false)

    connection.answer()
    await waiting

    expect(await storedTitles()).toEqual(['a'])
  })

  it('D11: a change is made to what IndexedDB holds once it is open again, not to what the tab remembers', async () => {
    deviceStore().change(append('x', 'a'))
    await deviceStore().settled()
    const connection = await breakableConnection()
    connection.drop()
    await behindTab((tab) => tab.change(append('x', 'b')))

    deviceStore().change(append('x', 'c'))
    expect(titles()).toEqual(['ac'])
    await deviceStore().settled()

    expect(titles()).toEqual(['abc'])
    expect(await storedTitles()).toEqual(['abc'])
  })

  it('D4: another tab hears of a change that was stored over a new connection', async () => {
    const tab = await otherTab()
    const connection = await breakableConnection()
    connection.drop()

    deviceStore().change(save('a'))
    await deviceStore().settled()
    await tab.settled()

    expect(titles(tab)).toEqual(['a'])
  })

  it('D4: what another tab changes while the database is being opened again is shown', async () => {
    const tab = await otherTab()
    const connection = await breakableConnection()
    connection.drop()
    connection.hold()
    deviceStore().change(save('a'))
    await vi.waitFor(() => expect(connection.opened()).toBe(1))

    tab.change(save('b'))
    await tab.settled()
    connection.answer()
    await deviceStore().settled()

    expect(titles()).toEqual(['a', 'b'])
  })

  it('Y1: whoever listens for this tab’s changes is told of each once, when it is stored', async () => {
    const connection = await breakableConnection()
    const told = vi.fn(() => deviceStore().carryOut(({ held }) => ({ changes: [], answer: [...held.keys()] })))
    deviceStore().whenChanged(told)
    connection.dropDuring('aborted')

    deviceStore().change(save('a'))
    await deviceStore().settled()

    expect(told).toHaveBeenCalledTimes(1)
    expect(await told.mock.results[0].value).toEqual(['exercise/a'])
  })
})

describe('a database that fails also when it is opened again', () => {
  /** The app has lost its connection, and opening the database fails until the test calls `answer`. */
  const gone = async () => {
    const connection = await breakableConnection()
    connection.drop()
    connection.refuse()
    return connection
  }

  it('D8: the store runs from memory with everything it shows, and stores it, in its order, when the tab comes to the front and IndexedDB works again', async () => {
    const connection = await gone()
    deviceStore().change(append('x', 'a'))
    deviceStore().change(append('x', 'b'))
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['ab'])

    connection.answer()
    await comesToTheFront()

    expect(deviceStore().mode()).toBe('stored')
    expect(titles()).toEqual(['ab'])
    expect(await storedTitles()).toEqual(['ab'])
  })

  it('D8: at the next change the store tries again: what waited is stored first, and then the change', async () => {
    const connection = await gone()
    deviceStore().change(append('x', 'a'))
    await deviceStore().settled()
    connection.answer()

    deviceStore().change(append('x', 'b'))
    expect(titles()).toEqual(['ab'])
    await deviceStore().settled()

    expect(deviceStore().mode()).toBe('stored')
    expect(await storedTitles()).toEqual(['ab'])
  })

  it('D4: another tab that has changed something shows that IndexedDB works: the store tries again, and shows what both have changed', async () => {
    const tab = await otherTab()
    const connection = await gone()
    deviceStore().change(append('x', 'a'))
    await deviceStore().settled()
    connection.answer()

    tab.change(save('y'))
    await tab.settled()
    await deviceStore().settled()

    expect(deviceStore().mode()).toBe('stored')
    expect(titles()).toEqual(['a', 'y'])
    expect(titles(tab)).toEqual(['a', 'y'])
  })

  it('D11: what waited is made to the records as they are by then: a version that arrived meanwhile is kept, and the save is set aside (rule Y12)', async () => {
    const synced = (title: string, version: number): DeviceRecord => ({ ...exercise('a'), arrival: version, state: 'synced', doc: own('a', title), savedAt: 1, base: version })
    const arrives = (record: DeviceRecord): Step => () => [[record, record]]
    deviceStore().change(arrives(synced('As opened', 1)))
    await deviceStore().settled()
    const connection = await gone()
    deviceStore().change(saving(exercise('a'), own('a', 'Mine'), { arrival: 1 }, NOW))
    await deviceStore().settled()
    expect(titles()).toEqual(['Mine'])

    connection.answer()
    await behindTab((tab) => tab.change(arrives(synced('Theirs', 2))))
    await comesToTheFront()

    expect(heldAt(deviceStore().records(), exercise('a'))).toMatchObject({ state: 'swapped', arrival: 2, account: { doc: own('a', 'Theirs') }, swap: { doc: own('a', 'Mine') } })
  })

  it('D8: a try that fails too changes nothing: everything goes on waiting, and is stored once, at the first try that works', async () => {
    const connection = await gone()
    const modes = new Set<string>()
    deviceStore().subscribe(() => modes.add(deviceStore().mode()))
    for (const letter of 'abc') {
      deviceStore().change(append('x', letter))
      await deviceStore().settled()
      await comesToTheFront()
    }
    expect(modes).toEqual(new Set(['stored', 'memory']))
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['abc'])

    connection.answer()
    await comesToTheFront()

    expect(await storedTitles()).toEqual(['abc'])
  })

  it('D8: the store says that everything is stored only when it is: with half of what waited it still runs from memory', async () => {
    const connection = await gone()
    deviceStore().change(append('x', 'a'))
    deviceStore().change(append('x', 'b'))
    await deviceStore().settled()
    const modes: string[] = []
    deviceStore().subscribe(() => modes.push(deviceStore().mode()))

    // This time the database opens and goes once more after the first of the two is stored.
    connection.answer()
    connection.dropNext('aborted', 1)
    connection.refuse(1)
    await comesToTheFront()
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['ab'])

    connection.answer()
    expect(await storedTitles()).toEqual(['a'])
    await comesToTheFront()
    expect(await storedTitles()).toEqual(['ab'])
    expect(modes).toEqual(['stored'])
  })

  it('Y1: whoever listens for this tab’s changes is told of what waited once it is stored: then a run finds it', async () => {
    const connection = await gone()
    const told = vi.fn()
    deviceStore().whenChanged(told)
    deviceStore().change(append('x', 'a'))
    deviceStore().change(append('x', 'b'))
    await deviceStore().settled()
    expect(told).not.toHaveBeenCalled()

    connection.answer()
    await comesToTheFront()

    expect(told).toHaveBeenCalledTimes(2)
  })

  it('D8: a step that whoever asked waits for fails, stores nothing of itself later, and the next one finds everything that waited', async () => {
    const connection = await gone()
    deviceStore().change(save('a'))
    const adds =
      (id: string): DeviceStep<string[]> =>
      ({ held, unreadable }) => ({ changes: save(id)(held, unreadable), answer: [...held.keys()] })
    await expect(deviceStore().carryOut(adds('b'))).rejects.toThrow('Internal error')
    await deviceStore().settled()
    connection.answer()

    // What asks next is a try of its own.
    expect(await deviceStore().carryOut(adds('c'))).toEqual(['exercise/a'])

    expect(deviceStore().mode()).toBe('stored')
    expect(await storedTitles()).toEqual(['a', 'c'])
  })

  it('A14: what was changed under an account goes with its data when another tab removes that before the change is stored', async () => {
    const tab = await otherTab()
    await tab.carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    const connection = await gone()
    deviceStore().change(save('a'))
    await deviceStore().settled()
    expect(titles()).toEqual(['a'])

    connection.answer()
    await tab.carryOut(removingAccountData)
    await deviceStore().settled()

    // Nothing of hers is left for whoever signs in next.
    expect(deviceStore().mode()).toBe('stored')
    expect(titles()).toEqual([])
    expect((await inIndexedDB()).records).toEqual([])
  })

  /** The app's tab has changed something while the device was connected to an account, and could not store it. Another tab can. */
  const waitingUnder = async (account: { id: string; email: string }) => {
    const tab = await otherTab()
    await tab.carryOut(connecting(account))
    const connection = await gone()
    deviceStore().change(save('a'))
    await deviceStore().settled()
    expect(titles()).toEqual(['a'])
    connection.answer()
    return tab
  }

  it('A17: what was changed under an account stays when another tab has the device forget that account before the change is stored: nothing was removed', async () => {
    const tab = await waitingUnder({ id: 'anna', email: 'anna@example.com' })

    await tab.carryOut(forgettingAccount(freshIds()))
    await deviceStore().settled()

    expect(titles()).toEqual(['a'])
    expect(await storedTitles()).toEqual(['a'])
    expect(deviceStore().connected()).toBeUndefined()
  })

  it('A10: so it does when the address is signed in to the account that came after that one, and a run adds it to that account', async () => {
    const server = standInServer()
    const [anna, next] = [await server.signInToNewAccount(), await server.signInToNewAccount()]
    const tab = await waitingUnder(accountOf(anna))

    await tab.carryOut(hearing({ account: { ...accountOf(anna), id: next.account } }, freshIds()))
    await deviceStore().settled()
    expect(await runOnce(deviceStore(), unreliable(next))).toEqual({ ended: 'synced', kept: [] })

    expect(titles()).toEqual(['a'])
    expect((await pull(next)).live).toEqual([['exercise', 'a']])
  })

  // In the rest the app's tab is asleep meanwhile, and finds out when it comes to the front.
  it('A14: what was changed under an account goes with its data when another account takes the device over before the change is stored', async () => {
    await waitingUnder({ id: 'anna', email: 'anna@example.com' })
    await behindTab((tab) => {
      void tab.carryOut(withSession({ waiting: { id: 'ben', email: 'ben@example.com' } }))
      void tab.carryOut(takingOver(0))
    })

    await comesToTheFront()

    expect(titles()).toEqual([])
    expect((await inIndexedDB()).records).toEqual([])
    expect(deviceStore().connected()).toMatchObject({ account: 'ben' })
  })

  it('A14: what was changed without an account is nobody’s data: it stays also when somebody signed in and out again meanwhile', async () => {
    const connection = await gone()
    deviceStore().change(save('a'))
    await deviceStore().settled()
    connection.answer()
    await behindTab((tab) => {
      void tab.carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
      void tab.carryOut(removingAccountData)
    })

    await comesToTheFront()

    expect(await storedTitles()).toEqual(['a'])
  })

  it('A9: what was changed under an account is stored when that account is signed in again by then, although its data was removed in between', async () => {
    const anna = { id: 'anna', email: 'anna@example.com' }
    await waitingUnder(anna)
    await behindTab((tab) => {
      void tab.carryOut(removingAccountData)
      void tab.carryOut(connecting(anna))
    })

    await comesToTheFront()

    expect(await storedTitles()).toEqual(['a'])
  })

  it('A11: what was changed without an account is stored also when the device was connected to one meanwhile', async () => {
    const tab = await otherTab()
    const connection = await gone()
    deviceStore().change(save('a'))
    await deviceStore().settled()

    connection.answer()
    await tab.carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    await deviceStore().settled()

    expect(await storedTitles()).toEqual(['a'])
    expect(deviceStore().connected()).toMatchObject({ account: 'anna' })
  })

  it('D8: a full disk is no lost connection: opening the database again does not help, so the store runs from memory at once, and stores everything once there is room', async () => {
    const connection = await breakableConnection()
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('No room', 'QuotaExceededError')
    })
    deviceStore().change(append('x', 'a'))
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    expect(connection.opened()).toBe(1)
    expect(await storedTitles()).toEqual([])

    full.mockRestore()
    deviceStore().change(append('x', 'b'))
    await deviceStore().settled()

    expect(deviceStore().mode()).toBe('stored')
    expect(await storedTitles()).toEqual(['ab'])
  })

  it('D8: a store that found no IndexedDB when it was loaded runs from memory for the whole visit: it asks the browser once', async () => {
    const opening = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await startAgain()

    deviceStore().change(append('x', 'a'))
    await comesToTheFront()
    deviceStore().change(append('x', 'b'))
    await deviceStore().settled()

    expect(opening).toHaveBeenCalledTimes(1)
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['ab'])
  })

  it('D8: a store that is closed opens nothing any more, and what it could not store is stored nowhere', async () => {
    const connection = await gone()
    const store = deviceStore()
    store.change(append('x', 'a'))
    await store.settled()
    const opened = connection.opened()

    store.close()
    connection.answer()
    document.dispatchEvent(new Event('visibilitychange'))
    store.change(append('x', 'b'))
    await store.settled()

    expect(connection.opened()).toBe(opened)
    expect(titles(store)).toEqual(['ab'])
    expect(await storedTitles()).toEqual([])
  })

  it('D8: a store that is closed while it is loaded stays closed: it stores nothing, and hears nothing', async () => {
    const connection = await breakableConnection()
    const store = createDeviceStore()
    const loading = store.load()
    store.close()
    await loading
    const opened = connection.opened()

    store.change(save('a'))
    document.dispatchEvent(new Event('visibilitychange'))
    await store.settled()

    expect(connection.opened()).toBe(opened)
    expect(await storedTitles()).toEqual([])
  })

  it('D8: a store that is closed while changes are being stored still stores them', async () => {
    deviceStore().change(append('x', 'a'))
    deviceStore().change(append('x', 'b'))
    deviceStore().close()
    await deviceStore().settled()
    expect(await storedTitles()).toEqual(['ab'])
  })

  it('D8: a store that is closed does not open the database again for a change that fails then', async () => {
    const connection = await breakableConnection()
    connection.dropDuring('aborted')
    deviceStore().change(append('x', 'a'))
    deviceStore().close()
    await deviceStore().settled()

    expect(connection.opened()).toBe(0)
    expect(await storedTitles()).toEqual([])
  })
})

describe('a step that was stored although the browser said that it was not', () => {
  const synced: DeviceRecord = { ...exercise('a'), arrival: 4, state: 'synced', doc: own('a', 'As opened'), savedAt: 1, base: 3 }

  it.each<[string, DeviceRecord | undefined, Step]>([
    ['a save of a new exercise', undefined, save('a')],
    ['a save onto the version that was opened', synced, saving(exercise('a'), own('a', 'Mine'), { arrival: 4 }, NOW)],
    ['a save onto a version that arrived since', synced, saving(exercise('a'), own('a', 'Mine'), { arrival: 2 }, NOW)],
    ['a delete of what the account has', synced, removing(exercise('a'), NOW)],
    ['a delete of what the account never had', { ...exercise('a'), arrival: 0, state: 'unsent', doc: own('a'), savedAt: 1, base: null }, removing(exercise('a'), NOW)],
  ])('D8: is carried out once more, and nobody can tell: %s', async (_, before, step) => {
    if (before) deviceStore().change(() => [[before, before]])
    await deviceStore().settled()
    const once = step(deviceStore().records(), deviceStore().unreadable())[0][1]
    const connection = await breakableConnection()
    const told = vi.fn()
    deviceStore().whenChanged(told)

    connection.dropDuring('stored and not said')
    deviceStore().change(step)
    await deviceStore().settled()

    expect(connection.opened()).toBe(1)
    expect((await inIndexedDB()).records).toEqual(once ? [once] : [])
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('D8: whoever asked for a step gets what it gave back when it was carried out, not what it gives back on its own result', async () => {
    const connection = await breakableConnection()
    connection.dropDuring('stored and not said')
    expect(await deviceStore().carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))).toBe('connected')
    expect(connection.opened()).toBe(1)
  })
})

describe('what a step gives back when its connection goes', () => {
  /** Writes one more exercise, and gives back how many there were. */
  const adding =
    (id: string): DeviceStep<number> =>
    ({ held, unreadable }) => ({ changes: save(id)(held, unreadable), answer: held.size })

  it('D8: is what it gave back when it was stored, on a device that held something before too', async () => {
    deviceStore().change(save('a'))
    await deviceStore().settled()
    const connection = await breakableConnection()
    connection.dropDuring('stored and not said')
    expect(await deviceStore().carryOut(adding('b'))).toBe(1)
    expect(connection.opened()).toBe(1)
    expect(await storedTitles()).toEqual(['a', 'b'])
  })

  it('D11: is about what IndexedDB holds when it can be asked again, when the step only looks and another tab has changed it meanwhile', async () => {
    const tab = await otherTab()
    const connection = await breakableConnection()
    // It has looked once already when the connection goes.
    connection.dropDuring('stored and not said')
    connection.hold()
    const looking = deviceStore().carryOut(({ held }) => ({ changes: [], answer: held.size }))
    await vi.waitFor(() => expect(connection.opened()).toBe(1))
    tab.change(save('a'))
    await tab.settled()
    connection.answer()
    expect(await looking).toBe(1)
  })
})

describe('the removal of an account’s data that loses its connection', () => {
  const ofAnAccount: DeviceRecord = { ...exercise('a'), arrival: 1, state: 'synced', doc: own('a'), savedAt: 1, base: 1 }

  // The others are told that the data was removed, and not only that something changed: a tab that cannot
  // read the database has to know (see `App.removedElsewhere.test.tsx`).
  it.each<['aborted' | 'stored and not said', string, boolean]>([
    ['aborted', 'that names its account', true],
    ['stored and not said', 'that names its account', true],
    ['aborted', 'that names none and yet holds what came from one', false],
    ['stored and not said', 'that names none and yet holds what came from one', false],
  ])('A14: is stored, and the other tabs are told what it was: %s, on a device %s', async (ending, _, names) => {
    if (names) await deviceStore().carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    deviceStore().change(() => [[ofAnAccount, ofAnAccount]])
    await deviceStore().settled()
    const connection = await breakableConnection()
    const told: unknown[] = []
    new BroadcastChannel('stick-figures.store').onmessage = ({ data }) => void told.push(data)

    connection.dropDuring(ending)
    await deviceStore().carryOut(removingAccountData)

    expect(connection.opened()).toBe(1)
    expect((await inIndexedDB()).records).toEqual([])
    expect(told).toEqual(['removed'])
    expect(deviceStore().removals()).toEqual({ times: 1, here: true })
  })

  it('A14: is told by its count to have been stored, also when another tab has saved something since: that stays, and nothing is removed twice', async () => {
    await deviceStore().carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    const tab = await otherTab()
    const connection = await breakableConnection()
    connection.dropDuring('stored and not said')
    connection.hold()

    const removing = deviceStore().carryOut(removingData(0))
    await vi.waitFor(() => expect(connection.opened()).toBe(1))
    // The other tab comes to the front, and finds the data gone.
    document.dispatchEvent(new Event('visibilitychange'))
    await tab.settled()
    expect(tab.connected()).toBeUndefined()
    tab.change(save('since'))
    await tab.settled()
    connection.answer()

    expect(await removing).toBe('removed')
    expect(await storedTitles()).toEqual(['since'])
    expect(deviceStore().removals()).toEqual({ times: 1, here: true })
  })
})

describe('another account’s taking the device over that loses its connection', () => {
  const ben = { id: 'ben', email: 'ben@example.com' }

  it.each<['aborted' | 'stored and not said']>([['aborted'], ['stored and not said']])('A10: is stored once, whoever asked hears that the data was removed, and so do the other tabs: %s', async (ending) => {
    await deviceStore().carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    deviceStore().change(save('a'))
    await deviceStore().carryOut(withSession({ waiting: ben }))
    const connection = await breakableConnection()
    const told: unknown[] = []
    new BroadcastChannel('stick-figures.store').onmessage = ({ data }) => void told.push(data)

    connection.dropDuring(ending)
    expect(await deviceStore().carryOut(takingOver(1))).toBe('removed')

    expect(connection.opened()).toBe(1)
    expect(deviceStore().connected()).toMatchObject({ account: 'ben', session: 'holds' })
    expect((await inIndexedDB()).records).toEqual([])
    expect(told).toEqual(['removed'])
  })

  it('A8: a session that waits for the answer is stored once too, although it is more than a word', async () => {
    await deviceStore().carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    const connection = await breakableConnection()
    let times = 0
    connection.dropDuring('stored and not said')
    await deviceStore().carryOut((device) => {
      times += 1
      return withSession({ waiting: ben })(device)
    })
    expect(connection.opened()).toBe(1)
    expect(times).toBe(1)
  })
})

describe('a sync run that loses the connection between or during its steps', () => {
  /**
   * A run in which everything happens that a run can bring: it sends a new exercise, sets one aside that
   * the account has another version of, drops a delete, and receives two exercises. `breaks` is done to the
   * connection right before it. Gives everything that can be told of it afterwards.
   */
  async function ranWith(breaks: (connection: Connection) => void) {
    await freshBrowser()
    const connection = await breakableConnection()
    const account = await newAccount()
    /** What another device sends, saved at the same time in every run. */
    const elsewhere = (...mutations: Mutation[]) => push(account, mutations.map((mutation) => ({ ...mutation, savedAt: 2 })))
    await elsewhere(create('exercise', 'edited', own('edited')), create('exercise', 'deleted', own('deleted')))
    const { store, sync, save: saveNow, line } = await signedIn(account)
    await sync()
    await elsewhere(edit('exercise', 'edited', 1, own('edited', 'Theirs')), edit('exercise', 'deleted', 1, own('deleted', 'Theirs')), create('exercise', 'received', own('received')))
    saveNow(exercise('new'), own('new'))
    saveNow(exercise('edited'), own('edited', 'Mine'))
    store.change(removing(exercise('deleted'), NOW))
    await store.settled()
    line.requests.length = 0

    const transactions = vi.spyOn(IDBDatabase.prototype, 'transaction')
    breaks(connection)
    const outcome = await sync()
    const made = transactions.mock.calls.length
    transactions.mockRestore()

    await store.settled()
    const { records, meta } = await inIndexedDB()
    const told = {
      outcome,
      mode: store.mode(),
      records,
      shown: [...store.records().values()],
      arrival: meta.get(ARRIVAL),
      cursor: store.connected()?.cursor,
      requests: line.requests.map((request) => Object.keys(request)[0]),
      sent: pushes(line).map((mutations) => mutations.map(({ id, base }) => [id, base])),
      inTheAccount: (await pull(account)).changed.map(({ id, version, doc }) => [id, version, doc]),
    }
    return { made, told }
  }

  it.each<['aborted' | 'stored and not said']>([['aborted'], ['stored and not said']])(
    'D8: ends as if nothing had happened, whichever of its transactions the connection goes with: %s',
    async (ending) => {
      const undisturbed = await ranWith(() => {})
      expect(undisturbed.told).toMatchObject({ outcome: { ended: 'synced', kept: [exercise('deleted')] }, mode: 'stored', requests: ['push', 'pull'] })
      expect(undisturbed.told.records).toHaveLength(4)
      expect(undisturbed.made).toBeGreaterThan(3)

      for (let at = 0; at < undisturbed.made; at++) {
        const { told } = await ranWith((connection) => connection.dropDuring(ending, at))
        expect(told, `transaction ${at + 1} of ${undisturbed.made}`).toEqual(undisturbed.told)
      }
    },
  )

  it('D8: ends as not stored when the database cannot be opened again, and the next run after that sends the same mutation, which the account applies once', async () => {
    const connection = await breakableConnection()
    const account = await newAccount()
    const { save: saveNow, sync, line, held } = await signedIn(account)
    saveNow(exercise('a'), own('a'))
    await deviceStore().settled()
    line.whileOnItsWay(() => {
      connection.drop()
      connection.refuse()
    })
    expect(await sync()).toEqual({ ended: 'not-stored', kept: [] })
    expect(deviceStore().mode()).toBe('memory')

    connection.answer()
    await comesToTheFront()
    expect(await sync()).toEqual({ ended: 'synced', kept: [] })

    const [[first], [again]] = pushes(line)
    expect(again).toEqual(first)
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', base: 1 })
    expect((await pull(account)).changed).toHaveLength(1)
  })
})
