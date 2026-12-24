import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { takingOver } from '../account/decision'
import { connecting, type DeviceStep, removingAccountData } from '../store/device'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { comesToTheFront, saveOwn } from '../test/account'
import { aMoment, open, tap } from '../test/app'
import { breakableConnection, newerTab, newerVersion } from '../test/connection'
import { engine, resetEngine } from '../test/metronomeEngine'
import { elsewhere, own, routine, store, storedOwn, storeOwn, whenStored } from '../test/routines'
import { withSession } from '../test/sync'
import { inIndexedDB, otherTab, startAgain, unheardIn } from '../test/tabs'

// An account's data is removed in another tab (rule A14), and this tab cannot read IndexedDB any more: a
// newer version of the app has the database, or the database fails (rule D8). What this tab shows is all
// from memory then, and nothing would take the account's data off the screen, on a shared computer too.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

// What stands in for the notations' widths counts how often they are forgotten.
const widths = vi.hoisted(() => ({ forgotten: 0 }))
vi.mock('../components/leastWidths', () => ({ useLeastWidth: () => null, forgetNotations: () => void widths.forgotten++ }))

const anna = { id: 'anna', email: 'anna@example.com' }

/** Each time the app is loaded anew: where, what was on the screen, and whether the browser asked the user first. */
let loads: Array<{ at: string; asked: boolean; screen: string | null }> = []

beforeEach(() => {
  resetEngine()
  loads = []
  widths.forgotten = 0
  const loaded = (at: string) => {
    const asked = !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    loads.push({ at, asked, screen: document.body.textContent })
  }
  vi.stubGlobal('location', { ...window.location, replace: loaded, reload: () => loaded('here') })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** The app is loaded anew at the Exercises list, once, with nothing on the screen and without a question. */
const expectANewStart = async () => {
  await waitFor(() => expect(loads).not.toEqual([]))
  await aMoment()
  expect(loads).toEqual([{ at: '/exercises', asked: false, screen: '' }])
}
const expectNoNewStart = async () => {
  await aMoment()
  expect(loads).toEqual([])
}

/** This device is Anna's, and holds an exercise and a routine of hers. */
const annasDevice = async () => {
  await deviceStore().carryOut(connecting(anna))
  storeOwn(own('own-1', 'My fill'))
  store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 60 }))
  await whenStored()
}

/** The user does something in `tab`, and this tab hears of it. */
const does = (tab: DeviceStore, step: DeviceStep<unknown>) => act(async () => void (await tab.carryOut(step)))

describe('a tab that is outdated, when an account’s data is removed in the newer one', () => {
  it.each<[string, string, () => Promise<unknown>]>([
    ['a list', '/exercises', () => screen.findByText('My fill')],
    ['a routine', '/routines/r1', () => screen.findByRole('heading', { name: 'Warm-up' })],
    ['an edit state with unsaved changes', '/routines/r1/edit', async () => userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')],
    ['a practice', '/routines/r1/practise', () => tap('Click')],
  ])('A14: forgets it at once and starts anew at the Exercises list, without a question and without saving: %s', async (_, at, shown) => {
    await annasDevice()
    open(at)
    await shown()
    const newer = await newerTab()

    await does(newer, removingAccountData)

    await expectANewStart()
    expect(storedOwn()).toEqual([])
    expect(deviceStore().connected()).toBeUndefined()
    expect(engine.running).toBe(false)
    expect(newer.records().size).toBe(0)
  })

  it('A14: also when it never heard that the device was connected to an account: what it shows was added to that account', async () => {
    store(routine('r1', 'Warm-up'))
    await whenStored()
    open('/routines/r1/edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')
    const newer = await newerTab()
    await does(newer, connecting(anna))
    await expectNoNewStart()

    await does(newer, removingAccountData)

    await expectANewStart()
  })

  it('A14: also when another account takes the device over there', async () => {
    await annasDevice()
    open('/exercises')
    const newer = await newerTab()
    await does(newer, withSession({ waiting: { id: 'ben', email: 'ben@example.com' } }))
    await expectNoNewStart()

    await does(newer, takingOver(2))

    await expectANewStart()
  })

  it('A14: also when it was outdated from its start: what the user made in it since may be the account’s too', async () => {
    const newer = await newerTab()
    await does(newer, connecting(anna))
    await startAgain()
    expect(deviceStore().mode()).toBe('outdated')
    open('/exercises')
    act(() => saveOwn('own-1', 'My fill'))
    expect(deviceStore().isOnlyHere()).toBe(true)

    await does(newer, removingAccountData)

    await expectANewStart()
    expect(deviceStore().isOnlyHere()).toBe(false)
  })

  it('D8: goes on as it was when anything else changes in the newer tab: a save, a delete, a session that ends', async () => {
    await annasDevice()
    open('/exercises')
    const newer = await newerTab()

    await act(async () => {
      saveOwn('own-2', 'Another fill', newer)
      newer.change(() => [[{ kind: 'exercise', id: 'own-1' }, undefined]])
      await newer.settled()
    })
    await does(newer, withSession('ended'))
    act(comesToTheFront)

    await expectNoNewStart()
    expect(screen.getByText('My fill')).toBeTruthy()
    expect(deviceStore().mode()).toBe('outdated')
  })
})

describe('a tab that runs from memory, when an account’s data is removed in another one', () => {
  /** The app on Anna's device has lost its connection to IndexedDB and cannot open it again. Another tab can. */
  const annasTabFromMemory = async () => {
    await annasDevice()
    const tab = await otherTab()
    const connection = await breakableConnection()
    open('/exercises')
    connection.drop()
    connection.refuse()
    act(() => saveOwn('own-2', 'Another fill'))
    await whenStored()
    expect(deviceStore().mode()).toBe('memory')
    return { tab, connection }
  }

  it('A14: forgets it and starts anew, when it still cannot read what is left: what waited to be stored is gone too', async () => {
    const { tab, connection } = await annasTabFromMemory()

    await does(tab, removingAccountData)

    await expectANewStart()
    expect(storedOwn()).toEqual([])
    connection.answer()
    act(comesToTheFront)
    await whenStored()
    expect((await inIndexedDB()).records).toEqual([])
  })

  it('A14: reads what is left instead, when IndexedDB works again: then it follows like any other tab', async () => {
    const { tab, connection } = await annasTabFromMemory()
    connection.answer()

    await does(tab, removingAccountData)
    await whenStored()

    await waitFor(() => expect(screen.queryByText('My fill')).toBeNull())
    expect(screen.queryByText('Another fill')).toBeNull()
    expect(deviceStore().mode()).toBe('stored')
    await expectNoNewStart()
  })

  it('A14: the same for a tab that finds out only then that it has lost its connection', async () => {
    await annasDevice()
    const tab = await otherTab()
    const connection = await breakableConnection()
    open('/exercises')
    connection.drop()
    connection.refuse()

    await does(tab, removingAccountData)

    await expectANewStart()
  })

  it('D8: goes on as it was when anything else changes in the other tab', async () => {
    await annasTabFromMemory()
    await elsewhere(() => storeOwn(own('own-3', 'From the other tab')))
    await expectNoNewStart()
    expect(screen.getByText('My fill')).toBeTruthy()
    expect(screen.getByText('Another fill')).toBeTruthy()
  })

  it('D8: keeps what the user made in it, when it never had IndexedDB: it has read nothing of any account', async () => {
    const tab = await otherTab()
    await does(tab, connecting(anna))
    const refused = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await startAgain()
    refused.mockRestore()
    open('/exercises')
    act(() => saveOwn('own-2', 'Another fill'))

    await does(tab, removingAccountData)

    await expectNoNewStart()
    expect(screen.getByText('Another fill')).toBeTruthy()
  })
})

/** The browser shows a page again that it had kept whole, as after going back to it. */
const isRestored = (persisted: boolean) => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }))

describe('a tab that was asleep when an account’s data was removed in another one, and has not heard of it', () => {
  const comesBack: Array<[string, () => void]> = [
    ['comes to the front', comesToTheFront],
    ['is shown again as the browser had kept it', () => isRestored(true)],
  ]

  it.each(comesBack)('A14: forgets it and starts anew when it %s and is outdated', async (_, back) => {
    await annasDevice()
    open('/exercises')
    const newer = await newerTab()
    await unheardIn(newer, (tab) => tab.carryOut(removingAccountData))
    await expectNoNewStart()

    act(back)

    await expectANewStart()
    expect(storedOwn()).toEqual([])
  })

  it.each(comesBack)('A14: forgets it and starts anew when it %s and cannot read what is left', async (_, back) => {
    await annasDevice()
    const tab = await otherTab()
    const connection = await breakableConnection()
    open('/exercises')
    await screen.findByText('My fill')
    // The run that the app asks for when it opens has looked into the store.
    await aMoment()
    await unheardIn(tab, (other) => other.carryOut(removingAccountData))
    connection.drop()
    connection.refuse()

    act(back)

    await expectANewStart()
    expect(storedOwn()).toEqual([])
  })

  it('A14: the same as soon as it hears of any other change, when it cannot read', async () => {
    await annasDevice()
    const tab = await otherTab()
    const connection = await breakableConnection()
    open('/exercises')
    await screen.findByText('My fill')
    // The run that the app asks for when it opens has looked into the store.
    await aMoment()
    await unheardIn(tab, (other) => other.carryOut(removingAccountData))
    connection.drop()
    connection.refuse()

    await act(async () => {
      saveOwn('own-3', 'Made since', tab)
      await tab.settled()
    })

    await expectANewStart()
  })

  it('A14: reads what is left when it can, and follows like any other tab', async () => {
    await annasDevice()
    const tab = await otherTab()
    open('/exercises')
    await screen.findByText('My fill')
    // The run that the app asks for when it opens has looked into the store.
    await aMoment()
    await unheardIn(tab, (other) => other.carryOut(removingAccountData))

    act(() => isRestored(true))
    await whenStored()

    await waitFor(() => expect(screen.queryByText('My fill')).toBeNull())
    await expectNoNewStart()
  })

  it('D8: goes on as it was when something was removed before it was opened, however often it comes to the front', async () => {
    await annasDevice()
    await deviceStore().carryOut(removingAccountData)
    const newer = await newerTab()
    await startAgain()
    expect(deviceStore().mode()).toBe('outdated')
    open('/exercises')
    await unheardIn(newer, (tab) => tab.carryOut(connecting(anna)))

    act(comesToTheFront)
    act(() => isRestored(true))

    await expectNoNewStart()
    expect(deviceStore().mode()).toBe('outdated')
  })

  it('D11: a page that is shown for the first time does not read the store once more', async () => {
    const reads = vi.spyOn(IDBDatabase.prototype, 'transaction')
    isRestored(false)
    await whenStored()
    expect(reads).not.toHaveBeenCalled()
  })

  it('A14: beside the device store only a number is kept of a removal, and nothing before the first one', async () => {
    await annasDevice()
    expect(localStorage.getItem('stick-figures.removals')).toBeNull()
    await deviceStore().carryOut(removingAccountData)
    expect(localStorage.getItem('stick-figures.removals')).toBe('1')
  })

  it('A14: a browser that lets nobody read or write its storage loses only that: the removal is stored, and heard', async () => {
    await annasDevice()
    const tab = await otherTab()
    const refuse = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    await deviceStore().carryOut(removingAccountData)
    await tab.settled()
    expect(tab.records().size).toBe(0)
    expect(tab.mode()).toBe('stored')
  })
})

describe('what is kept beside the device store', () => {
  const OLD_KEYS = ['stick-figures.exercises', 'stick-figures.routines', 'stick-figures.editor.autofill', 'stick-figures.editor.voices']
  /** A tab that still runs the old version of the app has written its keys again. */
  const oldTabWrites = () => {
    for (const key of OLD_KEYS) localStorage.setItem(key, '[]')
  }
  const oldKeysLeft = () => OLD_KEYS.filter((key) => localStorage.getItem(key) !== null)

  it('A14: goes in the tab in which the data is removed: what it knows of notations, and what an old version left', async () => {
    await annasDevice()
    open('/exercises')
    oldTabWrites()
    await does(deviceStore(), removingAccountData)
    expect(widths.forgotten).toBe(1)
    expect(oldKeysLeft()).toEqual([])
  })

  it('A14: goes in a tab that only hears of the removal, too', async () => {
    await annasDevice()
    const tab = await otherTab()
    open('/exercises')
    oldTabWrites()
    await does(tab, removingAccountData)
    await whenStored()
    expect(widths.forgotten).toBe(1)
    expect(oldKeysLeft()).toEqual([])
  })

  it('A14: stays while nothing is removed, also when another change is heard of', async () => {
    await annasDevice()
    const tab = await otherTab()
    open('/exercises')
    oldTabWrites()
    await act(async () => {
      saveOwn('own-3', 'Made since', tab)
      await tab.settled()
    })
    await whenStored()
    expect(widths.forgotten).toBe(0)
    expect(oldKeysLeft()).toEqual(OLD_KEYS)
  })

  it('A14: stays when the removal could not be stored', async () => {
    await annasDevice()
    open('/exercises')
    oldTabWrites()
    const connection = await breakableConnection()
    connection.drop()
    connection.refuse()
    await act(async () => void (await deviceStore().carryOut(removingAccountData).catch(() => {})))
    expect(widths.forgotten).toBe(0)
    expect(oldKeysLeft()).toEqual(OLD_KEYS)
  })
})

describe('a tab that stores', () => {
  it('D4: loads nothing anew, whatever is changed or removed in another tab: it reads what is left', async () => {
    await annasDevice()
    open('/exercises')
    const tab = await otherTab()
    await elsewhere(() => storeOwn(own('own-1', 'Theirs')))
    expect(await screen.findByText('Theirs')).toBeTruthy()
    await does(tab, removingAccountData)
    await whenStored()
    await waitFor(() => expect(screen.queryByText('Theirs')).toBeNull())
    await expectNoNewStart()
  })
})

// The one that speaks is a later version of the app than the one that hears it, so these words have to stay.
describe('what a tab tells the others', () => {
  /** What is said on the tabs' channel from now on. */
  const said = () => {
    const words: unknown[] = []
    new BroadcastChannel('stick-figures.store').onmessage = ({ data }) => void words.push(data)
    return words
  }

  it('A14: is one word when an account’s data was removed, and nothing for any other change', async () => {
    const words = said()
    await deviceStore().carryOut(removingAccountData)
    expect(words).toEqual([])
    await deviceStore().carryOut(connecting(anna))
    saveOwn('own-1', 'My fill')
    await deviceStore().settled()
    expect(words).toEqual([null, null])
    await deviceStore().carryOut(withSession({ waiting: { id: 'ben', email: 'ben@example.com' } }))
    await deviceStore().carryOut(takingOver(1))
    await deviceStore().carryOut(removingAccountData)
    expect(words).toEqual([null, null, null, 'removed', 'removed'])
  })

  it.each([['a word it does not know'], [{ removed: true }], [undefined]])('D4: is taken for a change when this version of the app does not know it: %j', async (word) => {
    await annasDevice()
    const channel = new BroadcastChannel('stick-figures.store')
    const reads = vi.spyOn(IDBDatabase.prototype, 'transaction')
    channel.postMessage(word)
    await whenStored()
    expect(reads).toHaveBeenCalledTimes(1)
    open('/exercises')
    await newerVersion()
    channel.postMessage(word)
    await expectNoNewStart()
    expect(screen.getByText('My fill')).toBeTruthy()
  })
})
