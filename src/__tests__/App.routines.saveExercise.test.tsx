import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import type { StoredExercise } from '../exercise/store'
import type { Routine } from '../routines/model'
import { open, tap } from '../test/app'
import { store, stored, storedOwn, storeOwn } from '../test/routines'

// Saving an exercise that routines use, through the app with the real editor and its guard; only the
// alphaTab views, which do not run in jsdom, are stubbed.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

/** An exercise of the user's own, as the editor stores it. */
const own = (id: string, title: string): StoredExercise => ({ exercise: { ...newSheetExercise(id), title } })
/** A routine with one item per exercise id, in that order. */
const routine = (id: string, name: string, ...exerciseIds: string[]): Routine => ({
  id,
  name,
  items: exerciseIds.map((exerciseId, i) => ({ id: `${id}-item-${i}`, exerciseId, tempo: 80 })),
})

const GROOVE = own('own-1', 'Groove')
const ROUTINES_STORED = [
  routine('r1', 'Warm-up', 'own-1', 'paradiddle', 'own-1'),
  routine('r2', 'Rudiments', 'paradiddle'),
  routine('r3', '', 'own-1'),
]

beforeEach(() => {
  localStorage.clear()
  storeOwn(GROOVE)
  store(...ROUTINES_STORED)
})

const warning = () => screen.queryByRole('alertdialog')
/** The routines the warning lists, as their names. */
const listed = () =>
  within(screen.getByRole('alertdialog'))
    .getAllByRole('listitem')
    .map((row) => row.textContent)

describe('saving an exercise that routines use', () => {
  it('warns first, listing each routine that uses it once and no other, and writes nothing yet', async () => {
    open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    expect(listed()).toEqual(['Warm-up', 'Untitled'])
    expect(storedOwn()).toEqual([GROOVE])
  })

  it('warns on every save, also one with nothing changed, as the rule goes by use alone', async () => {
    open('/editor/own-1')
    await tap('Save')
    expect(listed()).toEqual(['Warm-up', 'Untitled'])
    await tap('Overwrite')
    await tap('Saved ✓')
    expect(listed()).toEqual(['Warm-up', 'Untitled'])
  })

  it('overwriting saves the exercise under its id, so the routines change with it', async () => {
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await tap('Overwrite')
    expect(warning()).toBeNull()
    expect(storedOwn().map((o) => [o.exercise.id, o.exercise.title])).toEqual([['own-1', 'Groove']])
    expect(storedOwn()[0].exercise.measures).not.toEqual(GROOVE.exercise.measures)
    expect(stored()).toEqual(ROUTINES_STORED)
    expect(path()).toBe('/editor/own-1')
    expect(screen.getByRole('button', { name: 'Saved ✓' })).toBeTruthy()
  })

  it("saving as a new copy stores a new exercise of the user's own and leaves the original and the routines as they were", async () => {
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await tap('Save as a new copy')
    // Neither the warning nor the question about unsaved changes.
    expect(warning()).toBeNull()
    expect(storedOwn()).toHaveLength(2)
    const [original, copy] = storedOwn()
    expect(original).toEqual(GROOVE)
    expect(copy.exercise.id).not.toBe('own-1')
    expect(copy.exercise.title).toBe('Groove (copy)')
    expect(copy.exercise.measures).not.toEqual(GROOVE.exercise.measures)
    expect(stored()).toEqual(ROUTINES_STORED)
    expect(path()).toBe(`/editor/${copy.exercise.id}`)
  })

  it('Back from the new copy leads to where the editor was opened from, not to the exercise it was made from', async () => {
    const { path, goTo, back } = open('/metronome')
    await goTo('/editor/own-1')
    await tap('Save')
    await tap('Save as a new copy')
    await back()
    expect(path()).toBe('/metronome')
  })

  it('after saving as a new copy the editor carries on with the copy, which saves without a warning', async () => {
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await tap('Save as a new copy')
    const copy = storedOwn()[1].exercise
    await tap('Exercise settings')
    expect(screen.getByDisplayValue('Groove (copy)')).toBeTruthy()
    await tap('Done')
    // The copy is saved already, and Save says so, as after any save.
    await tap('Saved ✓')
    expect(warning()).toBeNull()
    expect(storedOwn().map((o) => o.exercise)).toEqual([GROOVE.exercise, copy])
    await tap('Close editor')
    expect(warning()).toBeNull()
    expect(path()).toBe(`/exercises/${copy.id}`)
  })

  it('backing out saves nothing and keeps the changes in the editor', async () => {
    open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await tap('Cancel')
    expect(warning()).toBeNull()
    expect(storedOwn()).toEqual([GROOVE])
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    // Still unsaved: leaving asks about the changes.
    await tap('Close editor')
    expect(await screen.findByRole('heading', { name: 'Discard unsaved changes?' })).toBeTruthy()
  })

  it('a copy saved under a new title keeps that title', async () => {
    open('/editor/own-1')
    await tap('Exercise settings')
    await userEvent.type(screen.getByDisplayValue('Groove'), ' with ghost notes')
    await tap('Done')
    await tap('Save')
    await tap('Save as a new copy')
    expect(storedOwn().map((o) => o.exercise.title)).toEqual(['Groove', 'Groove with ghost notes'])
  })
})

describe('saving an exercise that no routine uses', () => {
  it('saves at once, without a warning', async () => {
    store(routine('r2', 'Rudiments', 'paradiddle'))
    open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    expect(warning()).toBeNull()
    expect(storedOwn()).toHaveLength(1)
    expect(storedOwn()[0].exercise.measures).not.toEqual(GROOVE.exercise.measures)
    expect(screen.getByRole('button', { name: 'Saved ✓' })).toBeTruthy()
  })

  it('a built-in exercise is edited as a copy, so saving it never warns, whichever routines use it', async () => {
    const { path } = open('/editor/paradiddle')
    await tap('Kick')
    await tap('Save')
    expect(warning()).toBeNull()
    expect(storedOwn().map((o) => o.exercise.title)).toEqual(['Groove', 'Single paradiddle (copy)'])
    expect(path()).toBe(`/editor/${storedOwn()[1].exercise.id}`)
    expect(stored()).toEqual(ROUTINES_STORED)
  })
})
