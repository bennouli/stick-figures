import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ComponentProps, type ReactElement, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMetronomeContext } from '../../audio/MetronomeContext'
import { defaultExercises } from '../../exercise/defaults'
import type { ListedExercise, StoredExercise } from '../../exercise/store'
import { SoundProvider } from '../../playback/SoundProvider'
import { removeSound, sound, standInSound } from '../../test/sound'
import { Exercises } from '../Exercises'
import { Metronome } from '../Metronome'

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('../LazyScore', () => ({ LazyScore: () => null }))

const mine: StoredExercise = {
  exercise: { ...defaultExercises[0], id: 'own-1', title: 'My groove', builtIn: undefined },
}

function BeatsProbe() {
  return <output aria-label="beats per bar">{useMetronomeContext().settings.beats}</output>
}

/** Keeps the picked exercise, as the address does in the app. */
function Page(props: Omit<ComponentProps<typeof Exercises>, 'selectedId' | 'onSelect'>) {
  const [selectedId, setSelectedId] = useState<string>()
  return <Exercises {...props} selectedId={selectedId} onSelect={setSelectedId} />
}

/** The list with these own exercises. `swap` is what the entry of each of them says of its swap, if it has one. */
function renderExercises(own: StoredExercise[] = [], builtIn = defaultExercises, swap?: ListedExercise['swap']) {
  const handlers = { onEdit: vi.fn(), onEditCopy: vi.fn(), onDelete: vi.fn() }
  const ui = (own: StoredExercise[]) => (
    <SoundProvider>
      <Page builtIn={builtIn} own={own.map((content) => ({ id: content.exercise.id, content, swap }))} {...handlers} />
      <BeatsProbe />
    </SoundProvider>
  )
  const { rerender } = render(ui(own))
  return { ...handlers, setOwn: (next: StoredExercise[]) => rerender(ui(next)) }
}

const item = (name: string) => screen.getByRole('button', { name })

// Metronome settings and own exercises persist in localStorage; start each test fresh.
beforeEach(() => localStorage.clear())

describe('Exercises', () => {
  it('shows the first built-in exercise to begin with', () => {
    renderExercises()
    expect(item(defaultExercises[0].title).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
  })

  it('shows the exercise that is picked and takes over its time signature', async () => {
    renderExercises()
    await userEvent.click(item('6/8 groove'))
    expect(screen.getByRole('heading', { name: '6/8 groove' })).toBeTruthy()
    expect(item('6/8 groove').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('beats per bar').textContent).toBe('6')
  })

  it('says so when there are no own exercises', () => {
    renderExercises()
    expect(screen.getByText(/Nothing yet/)).toBeTruthy()
  })

  it('offers a copy of a built-in exercise, not editing or deleting it', async () => {
    const { onEditCopy } = renderExercises()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    await userEvent.click(item('Edit a copy'))
    expect(onEditCopy).toHaveBeenCalledWith(defaultExercises[0])
  })

  it('edits and deletes an own exercise', async () => {
    const { onEdit, onDelete } = renderExercises([mine])
    await userEvent.click(item('My groove'))
    await userEvent.click(item('Edit'))
    expect(onEdit).toHaveBeenCalledWith(mine)
    await userEvent.click(item('Delete'))
    expect(onDelete).toHaveBeenCalledWith('own-1')
    expect(screen.queryByRole('button', { name: 'Edit a copy' })).toBeNull()
  })

  it('falls back to the first exercise once the shown one is gone', async () => {
    const { setOwn } = renderExercises([mine])
    await userEvent.click(item('My groove'))
    setOwn([])
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
    expect(item(defaultExercises[0].title).getAttribute('aria-pressed')).toBe('true')
  })

  it('W3: an own exercise with a swap carries the mark on its entry, and is selected and edited like any other', async () => {
    const { onEdit } = renderExercises([mine], defaultExercises, 'beside')
    const entry = item('My groove Unsent version on this device')
    expect(within(entry).getByRole('img', { name: 'Unsent version on this device' })).toBeTruthy()
    await userEvent.click(entry)
    expect(entry.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: 'My groove' })).toBeTruthy()
    await userEvent.click(item('Edit'))
    expect(onEdit).toHaveBeenCalledWith(mine)
  })

  it('W3: an entry without a swap carries no mark', () => {
    renderExercises([mine])
    expect(screen.queryByRole('img', { name: 'Unsent version on this device' })).toBeNull()
  })

  it('W11: an own exercise with a swap and no account’s version has nothing to look at: its entry carries the mark and opens it instead', async () => {
    const { onEdit } = renderExercises([mine], defaultExercises, 'alone')
    const entry = item('My groove Unsent version on this device')
    await userEvent.click(entry)
    expect(onEdit).toHaveBeenCalledWith(mine)
    expect(entry.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'My groove' })).toBeNull()
  })

  it('W11: the address of an exercise with no account’s version shows the first exercise, as for an id that is unknown', () => {
    const handlers = { onEdit: vi.fn(), onEditCopy: vi.fn(), onDelete: vi.fn() }
    render(
      <SoundProvider>
        <Exercises builtIn={defaultExercises} own={[{ id: 'own-1', content: mine, swap: 'alone' }]} selectedId="own-1" onSelect={vi.fn()} {...handlers} />
      </SoundProvider>,
    )
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('shows only the empty hint when there are no exercises at all', () => {
    renderExercises([], [])
    expect(screen.getByText(/Nothing yet/)).toBeTruthy()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('sets the metronome to the start tempo', async () => {
    renderExercises()
    await userEvent.click(item('Start tempo 70 → goal 120'))
    expect(screen.getByText('70', { exact: false, selector: 'span' }).textContent).toBe('70 BPM')
  })
})

describe('the click on the Exercises page', () => {
  beforeEach(standInSound)
  afterEach(removeSound)

  /** How far apart the clicks are, in milliseconds, from now on. */
  async function clicksApart() {
    const before = sound.asked.length
    await sound.pass(3)
    const [first, second] = sound.asked.slice(before + 1)
    return Math.round((second.at - first.at) * 1000)
  }

  function renderPage(selectedId: string) {
    localStorage.setItem('stick-figures.metronome', JSON.stringify({ bpm: 60, beats: 6, accents: [2, 1, 1, 1, 1, 1] }))
    const handlers = { onSelect: vi.fn(), onEdit: vi.fn(), onEditCopy: vi.fn(), onDelete: vi.fn() }
    const page = (ui: ReactElement) => <SoundProvider>{ui}</SoundProvider>
    const { rerender } = render(page(<Exercises builtIn={defaultExercises} own={[]} selectedId={selectedId} {...handlers} />))
    return { show: (id: string) => rerender(page(<Exercises builtIn={defaultExercises} own={[]} selectedId={id} {...handlers} />)), leave: () => rerender(page(<Metronome />)) }
  }

  it('beats as the exercise on the page is written, also when its address was opened, and as before on the Metronome tab (rule P7)', async () => {
    const { show, leave } = renderPage('six-eight')
    await userEvent.click(item('Click'))
    expect(await clicksApart()).toBe(500)
    show('paradiddle')
    expect(await clicksApart()).toBe(1000)
    show('six-eight')
    expect(await clicksApart()).toBe(500)
    leave()
    expect(await clicksApart()).toBe(1000)
  })

  it('says that nothing clicks once the sound is interrupted (rule C5)', async () => {
    renderPage('six-eight')
    await userEvent.click(item('Click'))
    expect(screen.getByRole('button', { name: 'Click', pressed: true })).toBeTruthy()
    await sound.interrupt()
    expect(screen.getByRole('button', { name: 'Click', pressed: false })).toBeTruthy()
    await userEvent.click(item('Click'))
    expect(screen.getByRole('button', { name: 'Click', pressed: true })).toBeTruthy()
  })
})
