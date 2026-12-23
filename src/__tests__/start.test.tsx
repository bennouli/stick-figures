import { act, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askedFor, rememberCodeStep } from '../account/codeStep'
import { start } from '../start'
import { createDeviceStore, deviceStore, replaceDeviceStore } from '../store/deviceStore'
import { own, storedOwn, storeOwn } from '../test/routines'

// How the app starts in a browser: `main.tsx` calls `start` and nothing else. alphaTab does not run in
// jsdom, so the notation is left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

let app: Awaited<ReturnType<typeof start>> | undefined
/** Every state of the list of the user's own exercises that was drawn, as the titles in it. */
const drawn: string[][] = []

/** The browser opens the app: the page is empty and the store has read nothing yet. */
async function opened(store = createDeviceStore()) {
  await deviceStore().settled()
  replaceDeviceStore(store)
  const container = document.body.appendChild(document.createElement('div'))
  const titles = () => [...container.querySelectorAll('button')].map((button) => button.textContent ?? '').filter((name) => name.startsWith('My '))
  const watching = new MutationObserver(() => container.querySelector('h1, h2') && drawn.push(titles()))
  watching.observe(container, { childList: true, subtree: true })
  await act(async () => {
    app = await start(container)
  })
  await screen.findByRole('link', { name: 'Exercises' })
  watching.disconnect()
}

afterEach(() => {
  act(() => app?.unmount())
  app = undefined
  drawn.length = 0
  document.body.replaceChildren()
})

describe('starting the app', () => {
  it('D2: loads the store before the first screen is drawn, so the list never shows empty first', async () => {
    storeOwn(own('own-1', 'My fill'), own('own-2', 'My groove'))
    await opened()
    expect(screen.getByRole('button', { name: 'My fill' })).toBeTruthy()
    expect(drawn.length).toBeGreaterThan(0)
    for (const titles of drawn) expect(titles).toEqual(['My fill', 'My groove'])
  })

  it('D5: has carried over what an older version kept in localStorage before the first screen is drawn', async () => {
    localStorage.setItem('stick-figures.exercises', JSON.stringify([own('own-1', 'My fill')]))
    await opened()
    for (const titles of drawn) expect(titles).toEqual(['My fill'])
    expect(storedOwn()).toEqual([own('own-1', 'My fill')])
    // The old key goes once IndexedDB holds the exercise, and nothing waits for that.
    await act(() => deviceStore().settled())
    await vi.waitFor(() => expect(localStorage.getItem('stick-figures.exercises')).toBeNull())
  })

  it('P3: removes the address a code was asked for once that code has expired, on a device that is connected to no account and wherever the app opens', async () => {
    rememberCodeStep(askedFor('anna@example.com', Date.now() - 5 * 60 * 1000))
    await opened()
    expect(localStorage.getItem('stick-figures.account.code-step')).toBeNull()
  })

  it('P3: keeps the code step while its code is valid: switching to Mail for the code can make the app start again', async () => {
    rememberCodeStep(askedFor('anna@example.com', Date.now() - 60 * 1000))
    await opened()
    expect(localStorage.getItem('stick-figures.account.code-step')).toContain('anna@example.com')
  })

  it('D8: still starts in a browser without a usable IndexedDB', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    localStorage.setItem('stick-figures.exercises', JSON.stringify([own('own-1', 'My fill')]))
    await opened()
    vi.restoreAllMocks()
    expect(deviceStore().mode()).toBe('memory')
    expect(screen.getByRole('button', { name: 'My fill' })).toBeTruthy()
    expect(localStorage.getItem('stick-figures.exercises')).not.toBeNull()
  })

  // Before this the app waited for the browser without a limit, and drew nothing until it answered.
  it('D8: still starts in a browser whose IndexedDB does not answer when it is opened: from memory, and it says so', async () => {
    vi.spyOn(indexedDB, 'open').mockReturnValue({} as IDBOpenDBRequest)
    localStorage.setItem('stick-figures.exercises', JSON.stringify([own('own-1', 'My fill')]))
    // The app waits 3 seconds for the answer. This store waits 20 ms, so that the test need not wait 3 seconds.
    await opened(createDeviceStore(20))
    vi.restoreAllMocks()
    expect(deviceStore().mode()).toBe('memory')
    expect(screen.getByRole('button', { name: 'My fill' })).toBeTruthy()
    expect(await screen.findByText('This browser does not let the app save your changes. They are lost when you close it.')).toBeTruthy()
    expect(localStorage.getItem('stick-figures.exercises')).not.toBeNull()
  })
})
