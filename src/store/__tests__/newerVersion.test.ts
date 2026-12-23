import { afterEach, describe, expect, it, vi } from 'vitest'
import { breakableConnection, newerTab, newerVersion, recordsIn } from '../../test/connection'
import { newAccount, signedIn } from '../../test/sync'
import { pull } from '../../test/sync.contract'
import { otherTab, startAgain } from '../../test/tabs'
import { connecting, removingAccountData } from '../device'
import { createDeviceStore, deviceStore } from '../deviceStore'
import { contentsOf, saving } from '../held'
import type { RecordKey } from '../record'

// A device store in a tab with an older version of the app, when a newer version needs to change the
// database (rule D8). The newer one waits until every older tab has closed the database.

const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const own = (id: string) => ({ exercise: { id, title: id, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const save = (id: string) => saving(exercise(id), own(id), null, 5000)
const shown = (store = deviceStore()) => contentsOf(store.records(), 'exercise').map(({ content }) => content.exercise.title)
const idsIn = async (database: IDBDatabase) => (await recordsIn(database)).map((record) => (record as RecordKey).id)

afterEach(() => vi.restoreAllMocks())

describe('a newer version of the app in another tab', () => {
  it('D8: gets the database from every older tab, and each of them says that it is outdated', async () => {
    const tab = await otherTab()
    await newerVersion()
    expect([deviceStore().mode(), tab.mode()]).toEqual(['outdated', 'outdated'])
  })

  it('D8: finds everything that the older tab was told before it closed the database, in the middle of its work', async () => {
    const connection = await breakableConnection()
    // The last one is made while the tab knows already that it has to close the database.
    connection.whenNewer(() => deviceStore().change(save('d')))
    for (const id of ['a', 'b', 'c']) deviceStore().change(save(id))

    const newer = await newerVersion()

    expect(await idsIn(newer)).toEqual(['a', 'b', 'c', 'd'])
    expect(deviceStore().mode()).toBe('outdated')
    expect(shown()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('D8: keeps the database: the older tab does not open it again, and shows what the user changes from memory', async () => {
    const connection = await breakableConnection()
    deviceStore().change(save('a'))
    const newer = await newerVersion()

    deviceStore().change(save('b'))
    document.dispatchEvent(new Event('visibilitychange'))
    await expect(deviceStore().carryOut(() => ({ changes: [], answer: 'done' }))).rejects.toThrow('no IndexedDB')
    await deviceStore().settled()

    expect(connection.opened()).toBe(0)
    expect(shown()).toEqual(['a', 'b'])
    expect(await idsIn(newer)).toEqual(['a'])
    expect(deviceStore().mode()).toBe('outdated')
  })

  it('D8: leaves a store closed that is closed already: it hears nothing of the newer tab', async () => {
    const store = await otherTab()
    store.change(save('a'))
    store.close()
    const newer = await newerTab()
    await newer.carryOut(connecting({ id: 'anna', email: 'anna@example.com' }))
    await newer.carryOut(removingAccountData)
    expect(store.mode()).toBe('stored')
    expect(shown(store)).toEqual(['a'])
  })

  it('D8: is noticed by an older tab that starts after it, which never says that the browser cannot store', async () => {
    await newerVersion()
    const modes: string[] = []
    const store = createDeviceStore()
    store.subscribe(() => modes.push(store.mode()))
    await store.load()
    expect(modes).toEqual(['outdated'])
  })

  it('D8: is noticed by an older tab whose connection was lost, as soon as it opens the database again', async () => {
    const connection = await breakableConnection()
    connection.drop()
    await newerVersion()
    const modes: string[] = []
    deviceStore().subscribe(() => modes.push(deviceStore().mode()))

    deviceStore().change(save('a'))
    await deviceStore().settled()
    deviceStore().change(save('b'))
    await deviceStore().settled()

    expect(new Set(modes)).toEqual(new Set(['stored', 'outdated']))
    expect(connection.opened()).toBe(1)
    expect(shown()).toEqual(['a', 'b'])
  })

  it('D8: takes the database from a sync run in the older tab, which ends as not stored: what it sent is there to be sent again', async () => {
    await startAgain()
    const account = await newAccount()
    const { save: saveNow, sync, line } = await signedIn(account)
    saveNow(exercise('a'), own('a'))
    await deviceStore().settled()
    let newer: Promise<IDBDatabase> | undefined
    line.whileOnItsWay(async () => {
      newer = newerVersion()
      await newer
    })

    expect(await sync()).toEqual({ ended: 'not-stored', kept: [] })

    expect((await pull(account)).changed).toHaveLength(1)
    expect(await recordsIn((await newer) as IDBDatabase)).toMatchObject([{ id: 'a', state: 'unsent', sent: expect.anything() }])
  })
})
