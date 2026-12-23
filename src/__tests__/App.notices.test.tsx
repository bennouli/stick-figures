import { render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { comesToTheFront } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { breakableConnection } from '../test/connection'
import { own, storedOwn, storeOwn, whenStored } from '../test/routines'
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

afterEach(() => vi.restoreAllMocks())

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
