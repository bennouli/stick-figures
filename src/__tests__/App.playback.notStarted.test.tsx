import { act, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { button, isPressed, notices, open } from '../test/app'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'

// A browser that never starts the sound (rule C5), on the Exercises page. The seconds that the app waits pass at once.
// In a file of its own: jsdom asks for no frame any more once one was asked for while the timers stood still.

vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))

const NOT_STARTED = 'The browser did not start the sound. Try again.'

beforeEach(standInSound)
beforeEach(async () => {
  await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
  sound.resuming = 'never'
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  open('/exercises/rock-8ths')
})
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(console.error).mockRestore()
})
afterEach(removeSound)

const press = (name: string) => act(async () => fireEvent.click(button(name)))
const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

it('Play says so after a while and not before, and can be tried again (rule P12)', async () => {
  await press('Play')
  await wait(4)
  expect([button('Loading sounds, press to cancel') !== null, notices()]).toEqual([true, []])
  await wait(2)
  expect([button('Play') !== null, notices()]).toEqual([true, [NOT_STARTED]])
  sound.resuming = 'at once'
  await press('Play')
  await vi.waitFor(() => act(async () => expect(button('Stop')).toBeTruthy()))
  expect(sound.heard).toHaveLength(1)
})

it('Play waits for a slow phone, which needs a few seconds', async () => {
  sound.resuming = 'when let'
  await press('Play')
  await wait(3)
  await sound.letOpen()
  await vi.waitFor(() => act(async () => expect(button('Stop')).toBeTruthy()))
  await wait(6)
  expect([button('Stop') !== null, notices()]).toEqual([true, []])
})

it('Click says so, too, and stays off', async () => {
  await press('Click')
  await wait(6)
  expect([isPressed('Click'), notices()]).toEqual(['false', [NOT_STARTED]])
})

it('nothing is said when Play was cancelled meanwhile', async () => {
  await press('Play')
  await wait(1)
  await press('Loading sounds, press to cancel')
  await wait(6)
  expect([button('Play') !== null, notices()]).toEqual([true, []])
})
