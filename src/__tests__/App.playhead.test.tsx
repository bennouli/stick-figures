import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

/** Two frames: the playhead has been drawn since time passed. */
const drawn = async () => {
  for (let i = 0; i < 2; i++) await new Promise((frame) => requestAnimationFrame(frame))
}

/** How far to the right the line is in the next frame. */
const line = async () => {
  await drawn()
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

describe('the page follows the playhead', () => {
  const scrolled = vi.fn<(to: ScrollToOptions) => void>()
  let area: HTMLElement

  /** The page is an area 300 px high, and the notation begins 500 px down in it. jsdom lays nothing out, so this does. */
  beforeEach(async () => {
    scrolled.mockReset()
    changePlaybackSettings({ countIn: false })
    open('/exercises/rock-8ths')
    await waitFor(() => expect(screen.queryByText('Loading notation…')).toBeNull())
    area = screen.getByRole('main')
    area.style.overflowY = 'auto'
    const define = (name: string, size: number) => Object.defineProperty(area, name, { configurable: true, value: size })
    define('clientHeight', 300)
    define('scrollHeight', 2000)
    define('clientWidth', 400)
    define('scrollWidth', 400)
    area.scrollTo = ((to: ScrollToOptions) => {
      scrolled(to)
      area.scrollTop = to.top!
      area.dispatchEvent(new Event('scroll'))
    }) as typeof area.scrollTo
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this === area ? new DOMRect(0, 0, 400, 300) : new DOMRect(0, 500 - area.scrollTop, 400, 100)
    })
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
    return () => {
      rect.mockRestore()
      width.mockRestore()
    }
  })

  const play = async () => {
    await tap('Play')
    await screen.findByRole('button', { name: 'Stop' })
    await drawn()
  }
  const scrollByHand = (top: number) =>
    act(async () => {
      area.scrollTop = top
      area.dispatchEvent(new Event('scroll'))
    })

  it('to where the line that plays is seen, and leaves it there while it is (rule H5)', async () => {
    await play()
    // 8 px stay free above it.
    expect(scrolled.mock.calls).toEqual([[{ top: 492, left: 0, behavior: 'smooth' }]])
    await sound.pass(3)
    expect(scrolled).toHaveBeenCalledOnce()
  })

  it('without gliding with reduced motion (rule H4)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion: reduce'), addEventListener() {}, removeEventListener() {} }))
    await play()
    expect(scrolled.mock.calls).toEqual([[{ top: 492, left: 0, behavior: 'instant' }]])
  })

  it('until somebody scrolls, and again from the next Play on (rule H5)', async () => {
    await play()
    // The glide is over by then.
    await sound.pass(2)
    await scrollByHand(0)
    await sound.pass(3)
    expect(scrolled).toHaveBeenCalledOnce()
    await tap('Stop')
    await play()
    expect(scrolled).toHaveBeenCalledTimes(2)
  })
})
