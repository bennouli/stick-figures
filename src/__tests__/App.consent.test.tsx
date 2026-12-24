import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { carryOver } from '../store/carryOver'
import { createDeviceStore, deviceStore, replaceDeviceStore } from '../store/deviceStore'
import { comesToTheFront, saveOwn } from '../test/account'
import { aMoment, open, tap } from '../test/app'
import { breakableConnection, newerVersion } from '../test/connection'
import { routine, store, whenStored } from '../test/routines'
import { inIndexedDB } from '../test/tabs'

// Consent to analytics is withdrawn in another tab while this one runs the script, which only a reload ends.
// It never costs the user anything: not what is unsaved, and not what is not stored yet.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => import('../test/EditorWithChanges'))

const KEY = 'stick-figures.analytics-consent.cloudflare'

/** Each time the page is reloaded: whether the browser asked the user first, and whether something would have been lost. */
let reloads: Array<{ asked: boolean; onlyHere: boolean }> = []

const namesStored = async () => (await inIndexedDB()).records.map((record) => String((record as { doc: { name?: string } }).doc.name))

beforeEach(() => {
  reloads = []
  localStorage.setItem(KEY, 'granted')
  const reload = () => void reloads.push({ asked: !window.dispatchEvent(new Event('beforeunload', { cancelable: true })), onlyHere: deviceStore().isOnlyHere() })
  vi.stubGlobal('location', { ...window.location, reload })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const isWithdrawn = () =>
  act(() => {
    localStorage.setItem(KEY, 'denied')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
  })

describe('withdrawing consent to analytics in another tab', () => {
  it('reloads this one at once when nothing would be lost', () => {
    open('/exercises')
    isWithdrawn()
    expect(reloads).toHaveLength(1)
  })

  it('leaves unsaved changes alone, and reloads without a question once they are saved and stored', async () => {
    store(routine('r1', 'Warm-up'))
    await whenStored()
    open('/routines/r1/edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')
    isWithdrawn()
    act(comesToTheFront)
    await aMoment()
    expect(reloads).toEqual([])

    await tap('Save')
    await waitFor(() => expect(reloads).not.toEqual([]))
    expect(reloads[0]).toEqual({ asked: false, onlyHere: false })
    expect(await namesStored()).toEqual(['Warm-up, changed'])
  })

  it('reloads once the user has discarded the changes', async () => {
    store(routine('r1', 'Warm-up'))
    await whenStored()
    open('/routines/r1/edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')
    isWithdrawn()
    await tap('Cancel')
    await aMoment()
    expect(reloads).toEqual([])
    await tap('Discard')
    await waitFor(() => expect(reloads).not.toEqual([]))
    expect(reloads[0].asked).toBe(false)
  })

  it('waits for what is being stored', async () => {
    open('/exercises')
    act(() => saveOwn('own-1', 'My fill'))
    isWithdrawn()
    expect(reloads).toEqual([])
    await waitFor(() => expect(reloads).not.toEqual([]))
    expect(reloads[0].onlyHere).toBe(false)
    expect((await inIndexedDB()).records).toHaveLength(1)
  })

  it('does not reload a tab whose changes could not be stored, until they are', async () => {
    const connection = await breakableConnection()
    open('/exercises')
    connection.drop()
    connection.refuse()
    act(() => saveOwn('own-1', 'My fill'))
    await act(() => deviceStore().settled())
    expect(deviceStore().mode()).toBe('memory')
    isWithdrawn()
    act(comesToTheFront)
    await aMoment()
    expect(reloads).toEqual([])

    connection.answer()
    act(comesToTheFront)
    await waitFor(() => expect(reloads).not.toEqual([]))
    expect(reloads[0].onlyHere).toBe(false)
    expect((await inIndexedDB()).records).toHaveLength(1)
  })

  it('does not reload an outdated tab in which something was changed since: that is nowhere else', async () => {
    open('/exercises')
    await newerVersion()
    await waitFor(() => expect(deviceStore().mode()).toBe('outdated'))
    act(() => saveOwn('own-1', 'My fill'))
    isWithdrawn()
    await aMoment()
    expect(reloads).toEqual([])
  })

  it('reloads an outdated tab in which nothing was changed since', async () => {
    saveOwn('own-1', 'My fill')
    await whenStored()
    open('/exercises')
    await newerVersion()
    await waitFor(() => expect(deviceStore().mode()).toBe('outdated'))
    isWithdrawn()
    expect(reloads).toHaveLength(1)
  })

  describe('in a browser without a usable IndexedDB', () => {
    beforeEach(async () => {
      vi.spyOn(indexedDB, 'open').mockImplementation(() => {
        throw new DOMException('no', 'InvalidStateError')
      })
      replaceDeviceStore(createDeviceStore())
      await deviceStore().load()
      // As at every start of the app: there is nothing to carry over.
      await carryOver(deviceStore(), Date.now())
      expect(deviceStore().mode()).toBe('memory')
    })

    it('reloads a tab in which nothing was changed', () => {
      open('/exercises')
      isWithdrawn()
      expect(reloads).toHaveLength(1)
    })

    it('does not reload a tab in which something was changed: that is nowhere else', async () => {
      open('/exercises')
      act(() => saveOwn('own-1', 'My fill'))
      await act(() => deviceStore().settled())
      isWithdrawn()
      await aMoment()
      expect(reloads).toEqual([])
    })
  })
})
