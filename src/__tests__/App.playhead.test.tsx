import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { changePlaybackSettings } from '../playback/settings'
import { open, tap } from '../test/app'
import { METRONOME } from '../test/metronomeEngine'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'

// The playhead on the Exercises page, from Play to Stop. alphaTab does not run in jsdom, so a stand-in for it says
// where the bar of the first exercise is: four quarters, 20 px apart.

vi.mock('@coderline/alphatab', async () => {
  const { drawnBounds, quarters } = await import('../test/drawnBounds')
  const event = { on: () => () => {} }
  class AlphaTabApi {
    uiFacade = { canRender: true, canRenderChanged: event }
    renderer = { boundsLookup: drawnBounds([[quarters(0)]]) }
    error = event
    renderFinished = event
    postRenderFinished = event
    tex() {}
    destroy() {}
  }
  return { AlphaTabApi }
})
vi.mock('../components/alphaTabSettings', () => ({ alphaTabSettings: () => ({ core: {} }), SCORE_HIDDEN: [] }))

beforeEach(standInSound)
beforeEach(async () => {
  localStorage.setItem(METRONOME, JSON.stringify({ bpm: 120 }))
  await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
})
afterEach(removeSound)

/** How far to the right the line is in the next frame. */
const line = async () => {
  await new Promise((frame) => requestAnimationFrame(frame))
  await new Promise((frame) => requestAnimationFrame(frame))
  return Math.round(parseFloat((screen.getByTestId('playhead').lastElementChild as HTMLElement).style.transform.slice('translate('.length)) + 1.5)
}

it('moves through the notation from Play to Stop, at the tempo of the page (rules H1 and H6)', async () => {
  changePlaybackSettings({ countIn: true })
  open('/exercises/rock-8ths')
  // alphaTab comes with a file of its own.
  await waitFor(() => expect(screen.queryByText('Loading notation…')).toBeNull())
  expect(screen.queryByTestId('playhead')).toBeNull()
  await tap('Play')
  await screen.findByRole('button', { name: 'Stop' })
  expect(await line()).toBe(20)
  // The count-in takes two seconds, and begins 0.1 s after Play.
  await sound.pass(2)
  expect(await line()).toBe(20)
  await sound.pass(0.75)
  expect(await line()).toBeGreaterThan(40)
  expect(await line()).toBeLessThan(50)
  await tap('Stop')
  expect(screen.queryByTestId('playhead')).toBeNull()
})
