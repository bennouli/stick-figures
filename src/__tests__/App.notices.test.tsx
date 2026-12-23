import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { comesToTheFront } from '../test/account'
import { aMoment, heading, notices, open, tap } from '../test/app'
import { breakableConnection, newerVersion, recordsIn } from '../test/connection'
import { own, store, storedOwn, storeOwn, warmUpOfTwo, whenStored } from '../test/routines'
import { inIndexedDB, startAgain } from '../test/tabs'

// The app's notices: short messages at the edge of the screen that go away by themselves. alphaTab does
// not run in jsdom, so the notation is left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

const CANNOT_STORE = 'This browser does not let the app save your changes. They are lost when you close it.'

/** A browser that offers no usable IndexedDB, with the app's store started in it. */
const withoutIndexedDB = async () => {
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  })
  await startAgain()
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the notice that the browser cannot store data', () => {
  it('D8: says that changes are lost when the app is closed, in a browser that offers no usable IndexedDB', async () => {
    await withoutIndexedDB()
    open('/exercises')
    expect(await screen.findByText(CANNOT_STORE)).toBeTruthy()
    expect(notices()).toHaveLength(1)
  })

  it('D8: says nothing in a browser that stores the changes', async () => {
    open('/routines')
    await tap('New routine')
    await tap('Save')
    await whenStored()
    await aMoment()
    expect(notices()).toEqual([])
  })

  it('D8: says it when a change cannot be written later in the visit, and the change stays shown', async () => {
    open('/routines')
    await aMoment()
    expect(notices()).toEqual([])
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('No room', 'QuotaExceededError')
    })
    await tap('New routine')
    await tap('Save')
    expect(await screen.findByText(CANNOT_STORE)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'New routine' })).toBeTruthy()
  })

  it('D8: goes when IndexedDB works again and everything is stored, and says it again if the store fails once more', async () => {
    const connection = await breakableConnection()
    open('/routines')
    connection.drop()
    connection.refuse()
    await tap('New routine')
    await tap('Save')
    expect(await screen.findByText(CANNOT_STORE)).toBeTruthy()

    connection.answer()
    comesToTheFront()
    await waitFor(() => expect(notices()).toEqual([]))
    expect((await inIndexedDB()).records).toHaveLength(1)

    connection.drop()
    connection.refuse()
    comesToTheFront()
    expect(await screen.findByText(CANNOT_STORE)).toBeTruthy()
    expect(notices()).toHaveLength(1)
  })

  it('D8: says nothing when the connection to IndexedDB is lost and can be opened again', async () => {
    const connection = await breakableConnection()
    const { reload } = open('/routines')
    connection.drop()
    await tap('New routine')
    await tap('Save')
    await whenStored()
    await aMoment()
    expect(notices()).toEqual([])
    await reload()
    expect(screen.getByRole('heading', { name: 'New routine' })).toBeTruthy()
  })

  it('D8: says it once per visit, also when the app is drawn more than once', async () => {
    await withoutIndexedDB()
    const drawn = () => render(<StrictMode>{<RouterProvider router={createMemoryRouter([{ path: '*', Component: App }], { initialEntries: ['/exercises'] })} />}</StrictMode>)
    const first = drawn()
    await screen.findByText(CANNOT_STORE)
    first.unmount()
    drawn()
    await aMoment()
    expect(notices()).toHaveLength(1)
  })

  it('P7: needs no answer and blocks nothing: the app is used as before while it is shown', async () => {
    await withoutIndexedDB()
    storeOwn(own('own-1', 'My fill'))
    open('/exercises/own-1')
    const notice = await screen.findByText(CANNOT_STORE)
    expect(notice.closest('[data-sonner-toast]')?.querySelector('button')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await tap('Delete')
    expect(storedOwn()).toEqual([])
  })
})

describe('what a notice is to the page below it', () => {
  it('P7: taps, clicks and hovering go through it, except on a button that it has', async () => {
    open('/exercises')
    act(() => void toast.info('Something happened', { action: { label: 'Look', onClick: () => {} } }))
    const notice = await screen.findByText('Something happened')

    await expect(userEvent.click(notice)).rejects.toThrow('pointer-events: none')
    await expect(userEvent.hover(notice)).rejects.toThrow('pointer-events: none')
    await tap('Look')
    await waitFor(() => expect(notices()).toEqual([]))
  })

  it('P7: screen readers are told of it', async () => {
    await withoutIndexedDB()
    open('/exercises')
    expect((await screen.findByText(CANNOT_STORE)).closest('[aria-live]')?.getAttribute('aria-live')).toBe('polite')
  })
})

describe('the bar that says that a newer version of the app is open in another tab', () => {
  const RELOAD = 'A newer version of Stick Figures is open in another tab. Reload to keep saving your changes.'
  /** The bar, once it is there. */
  const theBar = async () => {
    const bar = await screen.findByRole('alert')
    expect(within(bar).getByText(RELOAD)).toBeTruthy()
    return bar
  }

  it('D8: says that a reload is needed to go on saving, when the newer version needs to change the database: what was saved before is stored, and what is saved after is shown', async () => {
    open('/routines')
    await tap('New routine')
    await tap('Save')

    const newer = await newerVersion()

    await theBar()
    expect(await recordsIn(newer)).toHaveLength(1)
    await tap('Edit')
    await userEvent.type(screen.getByRole('textbox', { name: 'Routine name' }), ' two')
    await tap('Save')
    expect(await heading('New routine two')).toBeTruthy()
  })

  it('D8: its button reloads the page, and the bar stays until then: the browser may have asked, and the user may have stayed', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    open('/exercises')
    await newerVersion()
    await theBar()

    await tap('Reload')
    expect(reload).toHaveBeenCalledTimes(1)

    await aMoment()
    await theBar()
  })

  it('D8: stays, however long the user goes on', async () => {
    // Before the bar is there: what would take it away is a timer it starts then.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true })
    try {
      open('/exercises')
      await newerVersion()
      await theBar()
      await act(() => vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000))
      await theBar()
    } finally {
      vi.useRealTimers()
    }
  })

  it('D8: takes the place of the notice that the browser cannot store data', async () => {
    const connection = await breakableConnection()
    open('/exercises')
    connection.drop()
    connection.refuse()
    comesToTheFront()
    await screen.findByText(CANNOT_STORE)

    connection.answer()
    await newerVersion()
    comesToTheFront()

    await theBar()
    await waitFor(() => expect(notices()).toEqual([]))
  })

  it('P7: is no notice over the page: it comes before the header, and pushes the page down', async () => {
    open('/exercises')
    expect(screen.queryByRole('alert')).toBeNull()
    await newerVersion()

    const bar = await theBar()
    expect(notices()).toEqual([])
    expect(bar.nextElementSibling).toBe(screen.getByRole('link', { name: 'Exercises' }).closest('header'))
  })

  it('P7: is shown while practising, too, where there is no header', async () => {
    store(warmUpOfTwo())
    open('/routines/r1/practise')
    expect(await screen.findByRole('button', { name: 'Stop practising' })).toBeTruthy()
    await newerVersion()

    expect((await theBar()).nextElementSibling).toBe(screen.getByRole('main'))
  })
})
