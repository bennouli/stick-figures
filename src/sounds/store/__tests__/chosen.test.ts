import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { imported } from '@/test/importedSets'
import type { SoundSource } from '../../model'
import { chooseSoundSet, openChosen, useChosenSoundSet } from '../chosen'
import { createSoundSetStore, soundSetStore } from '../soundSetStore'

vi.mock('../../builtIn', () => {
  const BUILT_IN = { id: 'built-in', name: 'The built-in one' }
  return { BUILT_IN, openBuiltIn: async (): Promise<SoundSource> => ({ set: { ...BUILT_IN, drums: {} }, sample: () => Promise.reject(new Error('Silent')) }) }
})

const KEY = 'stick-figures.playback'
const idOfChosen = async () => (await openChosen()).set.id

test('the built-in set is used until another one is chosen, and the choice is there when the app is started again (rule K3)', async () => {
  const { id } = await imported('a')
  const { result } = renderHook(useChosenSoundSet)
  expect(result.current).toEqual({ id: 'built-in', name: 'The built-in one' })
  expect(await idOfChosen()).toBe('built-in')

  act(() => chooseSoundSet(id))
  expect(result.current).toMatchObject({ id, name: 'a' })
  expect(await idOfChosen()).toBe(id)
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ soundSet: id })
  act(() => chooseSoundSet('built-in'))
  expect(await idOfChosen()).toBe('built-in')
})

test('playback goes back to the built-in set when the chosen one is removed (rule K3)', async () => {
  const { id } = await imported('a')
  chooseSoundSet(id)
  const { result } = renderHook(useChosenSoundSet)
  await waitFor(() => expect(result.current?.id).toBe(id))
  await act(() => soundSetStore().remove(id))
  expect(result.current?.id).toBe('built-in')
  expect(await idOfChosen()).toBe('built-in')
})

test('and when another tab removes it (rules K3 and K5)', async () => {
  const { id } = await imported('a')
  chooseSoundSet(id)
  const { result } = renderHook(useChosenSoundSet)
  await waitFor(() => expect(result.current?.id).toBe(id))
  const other = createSoundSetStore()
  await other.remove(id)
  other.close()
  await waitFor(() => expect(result.current?.id).toBe('built-in'))
})

test('a chosen set that is missing gives the built-in one, and nothing is said of it before the sets are read (rule K3)', async () => {
  chooseSoundSet('gone')
  const { result } = renderHook(useChosenSoundSet)
  expect(result.current).toBeUndefined()
  await waitFor(() => expect(result.current?.id).toBe('built-in'))
  expect(await idOfChosen()).toBe('built-in')
  // Only the user changes the choice.
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ soundSet: 'gone' })
})
