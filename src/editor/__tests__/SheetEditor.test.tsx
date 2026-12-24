import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Beat, Exercise } from '../../exercise/model'
import { SoundProvider } from '../../playback/SoundProvider'
import { deviceStore } from '../../store/deviceStore'
import { userSettings } from '../../store/userSettings'
import { HEADER_SLOT_ID } from '../HeaderActions'
import SheetEditor from '../SheetEditor'
import { newSheetExercise } from '../sheet'

// alphaTab does not run in jsdom: the sheet lists each voice's beats as text instead, with the
// cursor beat marked, and keeps the controls toggle.
vi.mock('../SheetSurface', () => ({
  SheetSurface: (p: {
    ex: Exercise
    cursor: { measure: number; voice: number; beat: number }
    onSelect: (c: { measure: number; voice: 0 | 1; beat: number }) => void
    controls: boolean
    onToggleControls: () => void
  }) => {
    const text = (b: Beat) => `${b.duration}${b.dots ? '.' : ''}${b.tuplet ? `t${b.tuplet.n}` : ''}:${b.notes.map((n) => n.instrument + (n.accent ? `>${n.accent}` : '') + (n.ghost ? '(g)' : '')).join('+') || '-'}`
    return (
      <div>
        {p.ex.measures.map((m, mi) =>
          m.voices.map((beats, vi) => (
            <ol key={`${mi}-${vi}`} aria-label={`bar ${mi + 1} ${vi ? 'feet' : 'hands'}`}>
              {beats.map((b, bi) => (
                <li
                  key={bi}
                  aria-current={p.cursor.measure === mi && p.cursor.voice === vi && p.cursor.beat === bi}
                  onClick={() => p.onSelect({ measure: mi, voice: vi as 0 | 1, beat: bi })}
                >
                  {text(b)}
                </li>
              ))}
            </ol>
          )),
        )}
        <button aria-expanded={p.controls} onClick={p.onToggleControls}>
          {p.controls ? 'Hide controls' : 'Show controls'}
        </button>
      </div>
    )
  },
}))

beforeEach(() => localStorage.clear())

/** The editor on its own page, reached from a page before it; closing goes on to a third. */
function setup(initial: Exercise = newSheetExercise()) {
  const onSave = vi.fn()
  const router = createMemoryRouter(
    [
      { path: '/before', element: <p>Page before</p> },
      {
        path: '/editor',
        element: (
          <SoundProvider>
            <header>
              <span id={HEADER_SLOT_ID} />
            </header>
            <SheetEditor initial={initial} onSave={onSave} onClose={() => router.navigate('/closed')} />
          </SoundProvider>
        ),
      },
      { path: '/closed', element: <p>Closed</p> },
    ],
    { initialEntries: ['/before', '/editor'] },
  )
  render(<RouterProvider router={router} />)
  return { onSave, back: () => act(() => router.navigate(-1)) }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const beats = (bar = 1, voice = 'hands') => within(screen.getByRole('list', { name: `bar ${bar} ${voice}` })).getAllByRole('listitem').map((li) => li.textContent)
const cursorBeat = () => screen.getAllByRole('listitem').find((li) => li.getAttribute('aria-current') === 'true')?.textContent
const pressed = (name: string) => button(name).getAttribute('aria-pressed') === 'true'
const tap = (name: string) => userEvent.click(button(name))
/** Shift+click; user-event's pointer events don't carry a held Shift key. */
const shiftTap = (name: string) => {
  fireEvent.pointerDown(button(name), { pointerId: 9, button: 0, shiftKey: true })
  fireEvent.pointerUp(window, { pointerId: 9 })
}

describe('an exercise without bars', () => {
  it('D10: opens with one bar of rests that can be written on, and with nothing to save', async () => {
    const { back } = setup({ ...newSheetExercise(), measures: [] })
    expect(beats()).toEqual(['1:-'])
    await tap('Quarter')
    await tap('Snare')
    expect(beats()).toEqual(['4:snare', '2.:-'])
    await tap('Undo')
    await tap('Undo')
    await back()
    expect(screen.getByText('Page before')).toBeTruthy()
  })
})

describe('note buttons', () => {
  it('come in groups, in order: Kick, Snare, Hats, Cymbals, Toms', () => {
    setup()
    const groups = ['Kick', 'Snare', 'Hats', 'Cymbals', 'Toms'].map((name) => screen.getByRole('group', { name }))
    expect(groups.map((g) => within(g).getAllByRole('button').map((b) => b.getAttribute('aria-label')))).toEqual([
      ['Kick'],
      ['Snare', 'Snare rimshot', 'Cross-stick'],
      ['Hi-hat closed', 'Hi-hat half open', 'Hi-hat open', 'Hi-hat pedal'],
      ['Ride', 'Ride bell', 'Crash', 'Crash 2', 'Splash', 'China'],
      ['High tom', 'Mid tom', 'Floor tom'],
    ])
  })

  it('add the drum and move on, and show the cursor beat’s drums as pressed', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    expect(beats()).toEqual(['4:snare', '2.:-'])
    expect(cursorBeat()).toBe('2.:-')
    expect(pressed('Snare')).toBe(false)
    await tap('Previous beat')
    expect(pressed('Snare')).toBe(true)
  })

  it('build a chord with Shift', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    shiftTap('Kick')
    expect(beats()[0]).toBe('4:snare+kick')
  })

  it('build a chord with a second finger while the first is down', async () => {
    setup()
    await tap('Quarter')
    fireEvent.pointerDown(button('Snare'), { pointerId: 1, button: 0 })
    fireEvent.pointerDown(button('Kick'), { pointerId: 2, button: 0 })
    fireEvent.pointerUp(window, { pointerId: 1 })
    fireEvent.pointerUp(window, { pointerId: 2 })
    fireEvent.pointerDown(button('Hi-hat closed'), { pointerId: 3, button: 0 })
    expect(beats()).toEqual(['4:snare+kick', '4:hihat', '2:-'])
  })

  it('work with Enter and Space', async () => {
    setup()
    await tap('Quarter')
    button('Snare').focus()
    await userEvent.keyboard('{Enter}')
    button('Kick').focus()
    await userEvent.keyboard(' ')
    expect(beats()).toEqual(['4:snare', '4:kick', '2:-'])
  })

  it('remove a drum the beat already has', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    await tap('Previous beat')
    await tap('Snare')
    expect(beats()[0]).toBe('4:-')
  })
})

describe('toolbar', () => {
  it('shows the value of the beat under the cursor, rests included', async () => {
    setup()
    expect(pressed('Whole')).toBe(true)
    await tap('Quarter')
    await tap('Snare')
    // The cursor moved on to the dotted-half rest; the next note keeps the value picked.
    expect(cursorBeat()).toBe('2.:-')
    expect(pressed('Quarter')).toBe(true)
    await tap('Previous beat')
    expect(pressed('Quarter')).toBe(true)
    expect(pressed('Dotted')).toBe(false)
    await tap('Next ▶')
    expect(pressed('Half')).toBe(true)
    expect(pressed('Dotted')).toBe(true)
  })

  it('values apply to the cursor beat and show as selected', async () => {
    setup()
    await tap('Eighth')
    expect(pressed('Eighth')).toBe(true)
    expect(pressed('Quarter')).toBe(false)
    expect(beats()[0]).toBe('8:-')
  })

  it('the dot always shows a dotted quarter and toggles the dot of the selected value', async () => {
    setup()
    const dottedQuarter = `${button('Quarter').textContent}\uE1E7`
    expect(button('Dotted').textContent).toBe(dottedQuarter)
    await tap('Half')
    expect(button('Dotted').textContent).toBe(dottedQuarter)
    await tap('Dotted')
    expect(pressed('Dotted')).toBe(true)
    expect(beats()[0]).toBe('2.:-')
  })

  it('a tap on the tuplet button toggles a triplet', async () => {
    setup()
    await tap('Eighth')
    await tap('3-tuplet')
    expect(pressed('3-tuplet')).toBe(true)
    expect(beats().slice(0, 3)).toEqual(['8t3:-', '8t3:-', '8t3:-'])
  })

  it('a long press opens the divisions; picking one turns it on', async () => {
    vi.useFakeTimers()
    try {
      setup()
      fireEvent.pointerDown(button('3-tuplet'), { button: 0 })
      act(() => vi.advanceTimersByTime(450))
      fireEvent.pointerUp(button('3-tuplet'))
      const menu = screen.getByRole('menu', { name: 'Tuplet division' })
      expect(within(menu).getAllByRole('menuitemradio').map((b) => b.getAttribute('aria-label'))).toEqual(['3-tuplet', '5-tuplet', '6-tuplet', '7-tuplet'])
      fireEvent.click(within(menu).getByRole('menuitemradio', { name: '5-tuplet' }))
      expect(screen.queryByRole('menu')).toBeNull()
      expect(pressed('5-tuplet')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('sliding a finger off the tuplet button cancels the press', () => {
    setup()
    const target = button('3-tuplet')
    // Touch captures the pointer, which would keep pointerleave from firing.
    target.hasPointerCapture = () => true
    target.releasePointerCapture = vi.fn()
    fireEvent.pointerDown(target, { button: 0, pointerId: 5 })
    expect(target.releasePointerCapture).toHaveBeenCalledWith(5)
    fireEvent.pointerLeave(target)
    fireEvent.pointerUp(target)
    expect(pressed('3-tuplet')).toBe(false)
  })

  it('a short press does not open the divisions, even after the long-press time', () => {
    vi.useFakeTimers()
    try {
      setup()
      fireEvent.pointerDown(button('3-tuplet'), { button: 0 })
      fireEvent.pointerUp(button('3-tuplet'))
      act(() => vi.advanceTimersByTime(1000))
      expect(screen.queryByRole('menu')).toBeNull()
      expect(pressed('3-tuplet')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a short press does not open the divisions, a right-click does', async () => {
    setup()
    await tap('3-tuplet')
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(button('3-tuplet'))
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('articulation is disabled on a rest and acts on the focused drum', async () => {
    setup()
    expect(button('Accent')).toHaveProperty('disabled', true)
    await tap('Quarter')
    await tap('Snare')
    shiftTap('Kick')
    await tap('Previous beat')
    expect(screen.getByRole('toolbar').textContent).toContain('Snare')
    await tap('Accent')
    expect(beats()[0]).toBe('4:snare>accent+kick')
    await tap('Ghost note')
    expect(beats()[0]).toBe('4:snare(g)+kick')
  })
})

describe('dock', () => {
  it('beat tools need a hand-played drum', async () => {
    setup()
    await tap('Kick')
    await tap('Previous beat')
    expect(button('R')).toHaveProperty('disabled', true)
    shiftTap('Snare')
    expect(button('R')).toHaveProperty('disabled', false)
    await tap('Flam')
    expect(pressed('Flam')).toBe(true)
    await tap('R')
    expect(pressed('R')).toBe(true)
    expect(pressed('L')).toBe(false)
    await tap('Buzz')
    expect(pressed('Buzz')).toBe(true)
  })

  it('bar tools edit the cursor bar', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    await tap('Duplicate')
    expect(beats(2)).toEqual(['4:snare', '2.:-'])
    await tap('+ Empty bar')
    expect(beats(3)).toEqual(['1:-'])
    expect(within(screen.getByRole('group', { name: 'Bar 3' })).getByRole('button', { name: 'Delete bar' })).toBeTruthy()
    await tap('Delete bar')
    expect(screen.queryByRole('list', { name: 'bar 3 hands' })).toBeNull()
  })

  it('is not rendered while the controls are hidden, and that is remembered', async () => {
    setup()
    await tap('Hide controls')
    expect(screen.queryByRole('button', { name: 'Snare' })).toBeNull()
    expect(localStorage.getItem('stick-figures.editor.controls')).toBe('hidden')
  })

  it('offers the voice switch only with separate voices', async () => {
    setup()
    expect(screen.queryByRole('button', { name: /Switch to/ })).toBeNull()
    await tap('Exercise settings')
    await tap('Separate hand and feet voices')
    await tap('Done')
    expect(button('Kick')).toHaveProperty('disabled', true)
    await tap('Switch to feet voice')
    expect(button('Snare')).toHaveProperty('disabled', true)
    await tap('Kick')
    expect(beats(1, 'feet')[0]).toBe('1:kick')
  })
})

describe('dock tools', () => {
  it('insert before, delete beat and the bar tools act on the cursor', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    await tap('Insert before')
    expect(beats()).toEqual(['4:snare', '4:-', '2.:-'])
    await tap('Previous beat')
    await tap('Delete beat')
    expect(beats()[0]).toBe('4:-')
    await tap('|: Repeat start')
    expect(pressed('|: Repeat start')).toBe(true)
    await tap(':| Repeat end')
    expect(pressed(':| Repeat end')).toBe(true)
    await tap('Clear bar')
    expect(beats()).toEqual(['1:-'])
  })
})

describe('an emptied bar (autofill off)', () => {
  it('keeps the dock working with no beat under the cursor', async () => {
    setup()
    await tap('Exercise settings')
    await tap('Autofill rests')
    await tap('Done')
    await tap('Delete beat')
    expect(within(screen.getByRole('list', { name: 'bar 1 hands' })).queryAllByRole('listitem')).toHaveLength(0)
    expect(pressed('Snare')).toBe(false)
    expect(button('R')).toHaveProperty('disabled', true)
    expect(button('Delete beat')).toHaveProperty('disabled', true)
    await tap('Snare')
    expect(beats()[0]).toMatch(/:snare$/)
  })
})

describe('the sheet', () => {
  it('a tap on a beat selects it, and the toolbar shows its value', async () => {
    setup()
    await tap('Quarter')
    await tap('Snare')
    await userEvent.click(screen.getAllByRole('listitem')[0])
    expect(cursorBeat()).toBe('4:snare')
    expect(pressed('Quarter')).toBe(true)
    await userEvent.click(screen.getAllByRole('listitem')[1])
    expect(pressed('Half')).toBe(true)
    expect(pressed('Dotted')).toBe(true)
  })
})

describe('header', () => {
  it('undo and redo are disabled until there is something to undo or redo', async () => {
    setup()
    expect(button('Undo')).toHaveProperty('disabled', true)
    await tap('Snare')
    await tap('Undo')
    expect(beats()[0]).toBe('1:-')
    expect(button('Undo')).toHaveProperty('disabled', true)
    await tap('Redo')
    expect(beats()[0]).toBe('1:snare')
  })

  it('save stores the exercise and reads “Saved ✓” until the next change', async () => {
    const { onSave } = setup()
    await tap('Snare')
    await tap('Save')
    expect(onSave).toHaveBeenCalledOnce()
    expect(button('Saved ✓')).toBeTruthy()
    await tap('Kick')
    expect(button('Save')).toBeTruthy()
  })

  it('closes right away when nothing changed', async () => {
    setup()
    await tap('Close editor')
    expect(screen.getByText('Closed')).toBeTruthy()
  })

  it('asks before discarding unsaved changes, with Cancel focused', async () => {
    setup()
    await tap('Snare')
    await tap('Close editor')
    const dialog = screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(beats()[0]).toBe('1:snare')
    await tap('Close editor')
    await tap('Discard')
    expect(screen.getByText('Closed')).toBeTruthy()
  })

  it('the browser’s back button asks too, and discarding goes back', async () => {
    const { back } = setup()
    await tap('Snare')
    await back()
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeTruthy()
    await tap('Cancel')
    expect(beats()[0]).toBe('1:snare')
    await back()
    await tap('Discard')
    // Waited for: the held step back is taken again only after the tap, so the page before is drawn later.
    expect(await screen.findByText('Page before')).toBeTruthy()
  })

  it('saved changes leave without asking', async () => {
    const { back } = setup()
    await tap('Snare')
    await tap('Save')
    await back()
    expect(screen.getByText('Page before')).toBeTruthy()
  })

  it('undoing back to the opened state closes without asking', async () => {
    setup()
    await tap('Snare')
    await tap('Undo')
    await tap('Close editor')
    expect(screen.getByText('Closed')).toBeTruthy()
  })

  it('reloading or closing the browser tab asks only with unsaved changes', async () => {
    setup()
    const leavePage = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(leavePage()).toBe(false)
    await tap('Snare')
    expect(leavePage()).toBe(true)
    await tap('Save')
    expect(leavePage()).toBe(false)
  })
})

describe('settings', () => {
  it('edits title, time signature and tempo', async () => {
    const { onSave } = setup()
    await tap('Exercise settings')
    const dialog = screen.getByRole('dialog', { name: 'Exercise settings' })
    const title = within(dialog).getByRole('textbox', { name: 'Title' })
    await userEvent.clear(title)
    await userEvent.type(title, 'Groove')
    await tap('Fewer beats')
    await tap('Switch to /8')
    const tempo = within(dialog).getByRole('spinbutton', { name: 'Start tempo (BPM)' })
    await userEvent.clear(tempo)
    await userEvent.type(tempo, '120')
    expect(within(dialog).getByText('3/8')).toBeTruthy()
    await tap('More beats')
    expect(within(dialog).getByText('4/8')).toBeTruthy()
    await tap('Done')
    expect(screen.queryByRole('dialog')).toBeNull()
    await tap('Save')
    const { exercise } = onSave.mock.calls[0][0]
    expect(exercise.title).toBe('Groove')
    expect(exercise.tempo.start).toBe(120)
    expect(exercise.timeSignature).toEqual({ beats: 4, unit: 8 })
  })

  it('a tempo out of range is not taken, and leaving the field shows the tempo again', async () => {
    const { onSave } = setup()
    await tap('Exercise settings')
    const tempo = screen.getByRole('spinbutton', { name: 'Start tempo (BPM)' })
    await userEvent.clear(tempo)
    await userEvent.type(tempo, '9')
    await tap('Done')
    await tap('Exercise settings')
    expect(screen.getByRole('spinbutton', { name: 'Start tempo (BPM)' })).toHaveProperty('value', '80')
    await tap('Done')
    await tap('Save')
    expect(onSave.mock.calls[0][0].exercise.tempo.start).toBe(80)
  })

  it('the tempo field follows an undo', async () => {
    setup()
    await tap('Exercise settings')
    const tempo = screen.getByRole('spinbutton', { name: 'Start tempo (BPM)' })
    await userEvent.clear(tempo)
    await userEvent.type(tempo, '130')
    act(() => button('Done').focus())
    for (let i = 0; i < 5 && (tempo as HTMLInputElement).value !== '80'; i++) await userEvent.keyboard('{Control>}z{/Control}')
    expect(tempo).toHaveProperty('value', '80')
  })

  it('autofill can be turned off, and is remembered', async () => {
    setup()
    await tap('Exercise settings')
    expect(pressed('Autofill rests')).toBe(true)
    await tap('Autofill rests')
    expect(pressed('Autofill rests')).toBe(false)
    expect(userSettings(deviceStore().records())).toEqual({ autofill: false, voices: 'single' })
  })
})
