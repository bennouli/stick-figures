import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { deviceStore } from '../store/deviceStore'
import { heldAt } from '../store/held'
import type { DeviceRecord } from '../store/record'
import { elsewhere, routine, store, storedOwn, storeOwn } from '../test/routines'
import { inIndexedDB, startAgain, storeAsItIs } from '../test/tabs'

// Stand-ins for the alphaTab-based views, which do not run in jsdom.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({
  default: ({ initial, onSave, onClose }: { initial: Exercise; onSave: (item: StoredExercise) => void; onClose: () => void }) => (
    <section aria-label="Sheet editor">
      <p>Editing {initial.title}</p>
      <button onClick={() => onSave({ exercise: { ...initial, title: 'My groove' }, source: { editor: 'sheet', doc: initial } })}>Save</button>
      <button onClick={onClose}>Close editor</button>
    </section>
  ),
}))

const tab = (name: string) => screen.getByRole('link', { name })
const current = (name: string) => tab(name).getAttribute('aria-current') === 'page'
const button = (name: string) => screen.getByRole('button', { name })
const heading = (name: string) => screen.findByRole('heading', { name })
const editor = () => screen.findByRole('region', { name: 'Sheet editor' })

/** The app opened at `url`, with the browser's back button, reload and address bar. */
function open(url = '/') {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const address = () => page.router.state.location.pathname + page.router.state.location.search
  return {
    address,
    back: () => act(() => page.router.navigate(-1)),
    forward: () => act(() => page.router.navigate(1)),
    reload: async () => {
      const here = address()
      page.unmount()
      await startAgain()
      page = start(here)
    },
  }
}

const grooveOf = (id: string, title: string): StoredExercise => ({
  exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] },
})

// Metronome settings and own exercises persist in localStorage; start each test fresh.
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('routes', () => {
  it.each(['/', '/nowhere'])('%s leads to the exercises', (url) => {
    const { address } = open(url)
    expect(address()).toBe('/exercises')
    expect(current('Exercises')).toBe(true)
    expect(button('Edit a copy')).toBeTruthy()
  })

  it('every tab has its own address, and back and forward move between them', async () => {
    const { address, back, forward } = open()
    await userEvent.click(tab('Metronome'))
    expect(address()).toBe('/metronome')
    expect(current('Metronome')).toBe(true)
    expect(current('Exercises')).toBe(false)
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeTruthy()
    await userEvent.click(tab('Editor'))
    await editor()
    expect(address()).toMatch(/^\/editor\/own-/)
    expect(current('Editor')).toBe(true)
    await back()
    expect(current('Metronome')).toBe(true)
    await back()
    expect(current('Exercises')).toBe(true)
    await forward()
    expect(current('Metronome')).toBe(true)
  })

  it.each([
    ['Impressum', '/impressum', 'Impressum'],
    ['Privacy', '/privacy', 'Datenschutzerklärung'],
  ])('the footer links to the %s page', async (link, path, title) => {
    const { address } = open()
    await userEvent.click(tab(link))
    expect(address()).toBe(path)
    expect(await heading(title)).toBeTruthy()
  })

  it('opens the metronome directly', () => {
    open('/metronome')
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeTruthy()
  })

  it('the address names the exercise shown, so reload and back return to it', async () => {
    const { address, back, reload } = open()
    await userEvent.click(button('6/8 groove'))
    expect(address()).toBe('/exercises/six-eight')
    await reload()
    expect(await heading('6/8 groove')).toBeTruthy()
    await userEvent.click(button('Edit a copy'))
    await editor()
    await back()
    expect(await heading('6/8 groove')).toBeTruthy()
  })

  it('picking exercises adds no back steps', async () => {
    const { back } = open('/metronome')
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('Shuffle'))
    await userEvent.click(button('6/8 groove'))
    await back()
    expect(current('Metronome')).toBe(true)
  })

  it('a tab returns to what it last showed', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    open('/editor/own-1')
    await screen.findByText('Editing First groove')
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('Shuffle'))
    await userEvent.click(tab('Metronome'))
    await userEvent.click(tab('Exercises'))
    expect(await heading('Shuffle')).toBeTruthy()
    await userEvent.click(tab('Editor'))
    expect(await screen.findByText('Editing First groove')).toBeTruthy()
  })
})

describe('editor', () => {
  it('opens a new exercise and closes to the exercises; the tab then starts another', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    const { address } = open('/editor/own-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Close editor' }))
    expect(address()).toBe('/exercises/own-1')
    await userEvent.click(tab('Editor'))
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
  })

  it('E1: a new exercise gets an id of the time it was made and six random characters, so two made in the same millisecond differ', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_798_000_000_000)
    const made = new RegExp(`^/editor/own-${(1_798_000_000_000).toString(36)}[0-9a-z]{6}$`)
    const { address } = open('/editor')
    const first = address()
    expect(first).toMatch(made)
    await userEvent.click(await screen.findByRole('button', { name: 'Close editor' }))
    await userEvent.click(tab('Editor'))
    expect(address()).toMatch(made)
    expect(address()).not.toBe(first)
  })

  it('a saved exercise survives a reload of its address', async () => {
    const { reload } = open('/editor')
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(screen.getByText('Editing New exercise')).toBeTruthy()
    await reload()
    expect(await screen.findByText('Editing My groove')).toBeTruthy()
  })

  it('a saved copy reopens as saved, not as a fresh copy', async () => {
    const { reload } = open()
    await userEvent.click(button('Edit a copy'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await reload()
    expect(await screen.findByText('Editing My groove')).toBeTruthy()
  })

  it('keeps what the editor saves among my exercises, across reloads', async () => {
    const { reload } = open()
    await userEvent.click(tab('Editor'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close editor' }))
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
    await reload()
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
  })

  it('edits a copy of a built-in exercise', async () => {
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Edit a copy' }))
    expect(await screen.findByText('Editing Rock beat – eighths (copy)')).toBeTruthy()
  })

  it('opens an exercise the old grid editor saved in the sheet editor', async () => {
    storeOwn({ ...grooveOf('own-grid', 'Grid groove'), source: { editor: 'grid', doc: { rows: [] } } })
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Grid groove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText('Editing Grid groove')).toBeTruthy()
  })
})

// An editor address makes a new exercise under its id when no exercise has that id. Rule E11: never under
// an id that belongs to something else, or saving the new exercise would take over what belongs to it.
describe('an editor address whose id belongs to something else', () => {
  /** The address of a new exercise: an id that was just made. The E1 test pins the id's exact form. */
  const FRESH = /^\/editor\/own-\w{12,14}$/
  const ownIds = () => storedOwn().map((o) => o.exercise.id)
  const usedInWarmUp = () => store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 80 }))
  /** Puts a record into the store as it is, in a state that nothing on this device can bring about yet. */
  const hold = (record: DeviceRecord) => deviceStore().change(() => [[record, record]])

  it('E11: of a deleted exercise that a stored routine item still names, opens a new exercise under a fresh id, in place of the address', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    usedInWarmUp()
    const { address, back, forward, reload } = open('/metronome')
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('First groove'))
    await userEvent.click(button('Edit'))
    expect(await screen.findByText('Editing First groove')).toBeTruthy()
    // The exercise is deleted while the Editor tab still remembers its address.
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('Delete'))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete exercise' }))
    await userEvent.click(tab('Editor'))
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
    const fresh = address()
    expect(fresh).toMatch(FRESH)
    // Back and forward do not return to the id that is taken.
    await back()
    expect(address()).toMatch(/^\/exercises/)
    await forward()
    expect(address()).toBe(fresh)
    // Saving the new exercise takes over nothing: the routine's item still has no exercise.
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(ownIds()).toEqual([fresh.slice('/editor/'.length)])
    await reload()
    expect(address()).toBe(fresh)
    expect(await screen.findByText('Editing My groove')).toBeTruthy()
  })

  it('E11: of an exercise whose delete is waiting to be sent, opens a new exercise under a fresh id', async () => {
    const waiting: DeviceRecord = { kind: 'exercise', id: 'own-1', arrival: 4, state: 'unsent', doc: null, savedAt: 1, base: 3 }
    hold(waiting)
    const { address } = open('/editor/own-1')
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
    expect(address()).toMatch(FRESH)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    // The delete still waits.
    expect(heldAt(deviceStore().records(), waiting)).toEqual(waiting)
  })

  it('E11: makes a copy that is asked for there under a fresh id too', async () => {
    usedInWarmUp()
    const { address } = open('/editor/own-1?copyOf=shuffle')
    expect(await screen.findByText('Editing Shuffle (copy)')).toBeTruthy()
    expect(address()).toMatch(/^\/editor\/own-\w{12,14}\?copyOf=shuffle$/)
  })

  it('E11: is asked when the editor opens and not again: an editor whose exercise is deleted in another tab keeps its id, and saving brings the exercise back', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    usedInWarmUp()
    const { address } = open('/editor/own-1')
    expect(await screen.findByText('Editing First groove')).toBeTruthy()
    await elsewhere(() => storeOwn())
    expect(address()).toBe('/editor/own-1')
    expect(screen.getByText('Editing First groove')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(ownIds()).toEqual(['own-1'])
  })

  it('E11: an id that nothing holds and no routine item names is no such case: a new exercise is made under it', async () => {
    storeOwn(grooveOf('own-2', 'Another groove'))
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-2', tempo: 80 }))
    const { address } = open('/editor/own-1')
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
    expect(address()).toBe('/editor/own-1')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(ownIds()).toEqual(['own-1', 'own-2'])
  })

  it('E11: the address of a swapped exercise is no such case either, also when a routine item names it: it asks the question of rule W4, and opens the exercise under its id', async () => {
    usedInWarmUp()
    hold({ kind: 'exercise', id: 'own-1', arrival: 4, state: 'swapped', account: null, swap: { doc: grooveOf('own-1', 'Set aside'), savedAt: 1 } })
    const { address } = open('/editor/own-1')
    expect(await screen.findByRole('dialog', { name: '‘Set aside’ was deleted on another device. This device has a version that was never sent.' })).toBeTruthy()
    expect(address()).toBe('/editor/own-1')
    await userEvent.click(screen.getByRole('button', { name: 'Open this device’s' }))
    expect(await screen.findByText('Editing Set aside')).toBeTruthy()
    expect(address()).toBe('/editor/own-1')
  })

  it('D10: of an exercise this version of the app cannot read, opens a new exercise under a fresh id, so saving does not write over it', async () => {
    const newer = { kind: 'exercise', id: 'own-1', arrival: 0, state: 'unsent', doc: { exercise: { id: 'own-1', title: 'From a newer version', bars: [] } }, savedAt: 1, base: null }
    await storeAsItIs(newer)
    await startAgain()
    const { address } = open('/editor/own-1')
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
    expect(address()).toMatch(FRESH)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await act(() => deviceStore().settled())
    expect((await inIndexedDB()).records).toContainEqual(newer)
  })
})
