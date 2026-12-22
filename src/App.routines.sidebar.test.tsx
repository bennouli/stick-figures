import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Routine, RoutineItem } from './routines/model'

// The sidebar with the list of items in edit state, inside the app (test 15 of the spec, for edit state).
vi.mock('./components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

const ROUTINES = 'stick-figures.routines'
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
const warmUp = () => routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 })

/**
 * The width the screen has for the paper and the sidebar together. jsdom lays nothing out, so the test
 * says it: every element reports this width, and `resizeTo` tells whoever watches a size.
 */
let room = 0
const watchers = new Set<() => void>()
class WatchedSize implements ResizeObserver {
  private watched = new Set<Element>()
  private changed: () => void
  constructor(callback: ResizeObserverCallback) {
    const entry = (target: Element) => ({ target, contentRect: { width: room, height: 0 } }) as ResizeObserverEntry
    this.changed = () => callback([...this.watched].map(entry), this)
  }
  observe(target: Element) {
    this.watched.add(target)
    watchers.add(this.changed)
  }
  unobserve(target: Element) {
    this.watched.delete(target)
  }
  disconnect() {
    watchers.delete(this.changed)
  }
}
const resizeTo = (width: number) =>
  act(() => {
    room = width
    for (const changed of watchers) changed()
  })

beforeEach(() => {
  localStorage.clear()
  room = 0
  watchers.clear()
  vi.stubGlobal('ResizeObserver', WatchedSize)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const sidebar = () => screen.queryByRole('complementary', { name: 'Exercise list' })
const paper = () => screen.getByRole('article')
/** Whether the sidebar stands beside the paper or floats over it. */
const placement = () => sidebar()?.getAttribute('data-placement')

// Beside the sidebar the paper keeps at least 456 px (the 760 px sheet at 60 %), the sidebar is 448 px wide,
// and 24 px lie between them: side by side they need 928 px.
const BOTH_FIT = 928
/** What a 1180 px and a 820 px wide window leave between the page's paddings. */
const LANDSCAPE = 1132
const PORTRAIT = 772

describe('the sidebar in edit state', () => {
  it('is open when edit state is entered, with the list of items and Add exercises in it', () => {
    store(warmUp())
    open('/routines/r1/edit')
    const rows = within(within(sidebar()!).getByRole('list', { name: 'Exercises in this routine' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(sidebar()!).getByRole('button', { name: 'Add exercises' })).toBeTruthy()
    expect(sidebar()!.contains(paper())).toBe(false)
  })

  it('is hidden with Hide list and shown again with Show list, and the paper stays', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    const hide = screen.getByRole('button', { name: 'Hide list' })
    expect(hide.getAttribute('aria-expanded')).toBe('true')
    expect(hide.getAttribute('aria-controls')).toBe(sidebar()!.id)

    await userEvent.click(hide)
    expect(sidebar()).toBeNull()
    expect(screen.queryByRole('list', { name: 'Exercises in this routine' })).toBeNull()
    expect(paper()).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show list' }).getAttribute('aria-expanded')).toBe('false')

    await tap('Show list')
    expect(within(sidebar()!).getByRole('list', { name: 'Exercises in this routine' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hide list' })).toBeTruthy()
  })

  it('stands beside the paper where both fit, and floats over it below that width', () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/edit')
    expect(placement()).toBe('standing')
    expect(sidebar()!.style.width).toBe('448px')

    resizeTo(BOTH_FIT)
    expect(placement()).toBe('standing')
    resizeTo(BOTH_FIT - 1)
    expect(placement()).toBe('floating')
    expect(sidebar()!.style.width).toBe('448px')
    resizeTo(PORTRAIT)
    expect(placement()).toBe('floating')
    resizeTo(2512)
    expect(placement()).toBe('standing')
    expect(sidebar()!.style.width).toBe('448px')
  })

  it('floats from the start when edit state is entered on a narrow screen, and is open there too', () => {
    store(warmUp())
    room = PORTRAIT
    open('/routines/r1/edit')
    expect(placement()).toBe('floating')
    expect(within(sidebar()!).getByRole('list', { name: 'Exercises in this routine' })).toBeTruthy()
  })

  it('stays open through a change of width, with what is being typed in a row', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/edit')
    await userEvent.click(within(sidebar()!).getAllByRole('button', { name: 'Add note' })[0])
    await userEvent.keyboard('Slow and')

    resizeTo(PORTRAIT)
    expect(placement()).toBe('floating')
    const note = within(sidebar()!).getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' })
    expect(document.activeElement).toBe(note)
    await userEvent.keyboard(' even.')
    expect(note.value).toBe('Slow and even.')

    resizeTo(LANDSCAPE)
    expect(placement()).toBe('standing')
    expect(document.activeElement).toBe(note)
  })

  it('stays hidden through a change of width, and comes back in the place the new width gives it', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/edit')
    await tap('Hide list')

    resizeTo(PORTRAIT)
    expect(sidebar()).toBeNull()
    await tap('Show list')
    expect(placement()).toBe('floating')

    await tap('Hide list')
    resizeTo(LANDSCAPE)
    expect(sidebar()).toBeNull()
    await tap('Show list')
    expect(placement()).toBe('standing')
  })

  it('is hidden and shown at a width where it floats', async () => {
    store(warmUp())
    room = PORTRAIT
    open('/routines/r1/edit')
    await tap('Hide list')
    expect(sidebar()).toBeNull()
    expect(paper()).toBeTruthy()
    await tap('Show list')
    expect(placement()).toBe('floating')
  })

  it('is open again when edit state is entered again, and nothing about it is stored', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    const before = { ...localStorage }
    await tap('Hide list')
    expect({ ...localStorage }).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})
    expect(document.cookie).toBe('')

    await tap('Cancel')
    await tap('Edit')
    expect(sidebar()).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hide list' })).toBeTruthy()
  })

  it('is hidden and shown with the keyboard, and the focus stays on the button that does it', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    screen.getByRole('button', { name: 'Hide list' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(sidebar()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show list' }))
    await userEvent.keyboard(' ')
    expect(sidebar()).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide list' }))
  })

  it('does not hide on Escape or on a tap on the paper while it floats', async () => {
    store(warmUp())
    room = PORTRAIT
    open('/routines/r1/edit')
    await userEvent.click(within(sidebar()!).getAllByRole('button', { name: 'Add note' })[0])
    await userEvent.keyboard('{Escape}')
    await userEvent.click(paper())
    expect(placement()).toBe('floating')
  })

  it('hiding it changes nothing in the routine: Save and Cancel are as without it', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    await tap('Hide list')
    await tap('Cancel')
    // No Discard question: hiding the list is not a change.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy()
  })
})
