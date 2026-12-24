import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changePlaybackSettings } from '../playback/settings'
import { aMoment, button, isPressed, open, tap } from '../test/app'
import { place } from '../test/routineScreens'
import { routine, store } from '../test/routines'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'

/** What alphaTab was asked to draw. */
const drawings = vi.hoisted((): string[] => [])

// Playback while practising a routine, down to the browser's sound, which src/test/sound.ts stands in for. alphaTab
// does not run in jsdom, so a stand-in for it says where the first bar of every exercise is: four quarters, 20 px apart.

vi.mock('@coderline/alphatab', async () => {
  const { drawnBounds, quarters } = await import('../test/drawnBounds')
  const event = { on: () => () => {} }
  class AlphaTabApi {
    uiFacade = { canRender: true, canRenderChanged: event }
    renderer = { boundsLookup: drawnBounds([[quarters(0)]]) }
    error = event
    renderFinished = event
    postRenderFinished = event
    tex(tex: string) {
      drawings.push(tex)
    }
    destroy() {}
  }
  return { AlphaTabApi }
})
vi.mock('../components/alphaTabSettings', () => ({ alphaTabSettings: () => ({ core: {} }), SCORE_HIDDEN: [] }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

beforeEach(() => void drawings.splice(0))
beforeEach(standInSound)
beforeEach(async () => {
  await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
  changePlaybackSettings({ countIn: false })
})
afterEach(removeSound)

/** The rock beat twice, at a tempo of its own each time, around a groove in 6/8. The rock beat has its kick on 1 and 3. */
const warmUp = (keepRunning?: boolean) => ({
  ...routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'rock-8ths', tempo: 120 }, { id: 'i2', exerciseId: 'six-eight', tempo: 60 }, { id: 'i3', exerciseId: 'rock-8ths', tempo: 60 }),
  ...(keepRunning === undefined ? {} : { keepRunning }),
})

function practise(keepRunning?: boolean) {
  store(warmUp(keepRunning))
  return open('/routines/r1/practise')
}

const ms = (seconds: number) => Math.round(seconds * 1000)
const clicks = () => sound.heard.filter(({ kind }) => kind === 'click').map(({ at }) => ms(at))
const strokes = () => sound.heard.filter(({ kind }) => kind === 'stroke')
/** When the kick is heard, in milliseconds after `from`. */
const kicks = (from: number) => strokes().filter(({ sample }) => sample === 'kick-1-1').map(({ at }) => ms(at - from))
/** The distances between numbers that follow each other. */
const distances = (times: number[]) => times.slice(1).map((time, i) => time - times[i])

/** Waits until it plays, and gives the time it was asked at. */
async function playing(ask: () => unknown = () => tap('Play')) {
  const from = sound.now
  await ask()
  await screen.findByRole('button', { name: 'Stop' })
  return from
}

/** Nothing sounds from now on, also not what was begun and had to wait. */
async function expectSilence() {
  const from = sound.now
  await aMoment()
  await sound.pass(3)
  expect(sound.heard.filter(({ at, until }) => at > from || until > from + 0.011)).toEqual([])
  expect(sound.ticking).toBe(false)
}

describe('Play while practising', () => {
  it('plays the exercise at the tempo of its item', async () => {
    practise()
    const from = await playing()
    await sound.pass(2.2)
    expect(kicks(from)).toEqual([100, 1100, 2100])
  })

  it('takes a tempo that is tried at once, and goes on (rule P6)', async () => {
    practise()
    const from = await playing()
    await sound.pass(1)
    for (let i = 0; i < 6; i++) await tap('5 BPM faster')
    await sound.pass(3)
    expect(button('Stop')).toBeTruthy()
    // 150 BPM: two beats last 800 ms.
    expect(distances(kicks(from)).slice(-2)).toEqual([800, 800])
  })

  it('does not draw the notation again for a tempo that is tried while it plays, which could hold up the sound, but after Stop (rule P6)', async () => {
    practise()
    await waitFor(() => expect(drawings).toHaveLength(1))
    expect(drawings[0]).toContain('\\tempo 120')
    await playing()
    for (let i = 0; i < 3; i++) await tap('5 BPM faster')
    await sound.pass(1)
    expect(drawings).toHaveLength(1)
    await tap('Stop')
    expect(drawings).toHaveLength(2)
    expect(drawings[1]).toContain('\\tempo 135')
    // Without playback the mark follows at once, as before.
    await tap('5 BPM faster')
    expect(drawings[2]).toContain('\\tempo 140')
  })

  it('draws the next item with its own tempo when it is moved to while this one plays', async () => {
    practise()
    await playing()
    await tap('5 BPM faster')
    await tap('Next')
    expect(drawings.at(-1)).toContain('\\tempo 60')
  })

  it('counts in with the beats of the item, a bar at its tempo (rules P2 and P7)', async () => {
    changePlaybackSettings({ countIn: true })
    practise()
    await tap('Next')
    const from = await playing()
    await sound.pass(3.05)
    // An eighth at 60 quarters a minute.
    expect(clicks().map((at) => at - ms(from))).toEqual([100, 600, 1100, 1600, 2100, 2600])
    expect(Math.min(...strokes().map(({ at }) => ms(at - from)))).toBe(3100)
  })

  it('has the settings of playback beside it, with the drums of the exercise (rule P11)', async () => {
    practise()
    await tap('Playback settings')
    const settings = within(await screen.findByRole('dialog', { name: 'Playback settings' }))
    expect(settings.getByRole('switch', { name: 'Loop' })).toBeTruthy()
    expect(within(settings.getByRole('group', { name: 'Drums' })).getAllByRole('switch')).toHaveLength(3)
  })

  it('shows the playhead on the paper, from Play to Stop, at the tempo of the item (rule H1)', async () => {
    practise()
    // alphaTab comes with a file of its own.
    await waitFor(() => expect(screen.queryByText('Loading notation…')).toBeNull())
    expect(screen.queryByTestId('playhead')).toBeNull()
    await playing()
    // A beat and a half after the start: between the second and the third quarter, at 40 and 60 px.
    await sound.pass(0.85)
    await new Promise((frame) => requestAnimationFrame(frame))
    await new Promise((frame) => requestAnimationFrame(frame))
    const playhead = screen.getByTestId('playhead')
    expect(screen.getByRole('article').contains(playhead)).toBe(true)
    const x = parseFloat((playhead.lastElementChild as HTMLElement).style.transform.slice('translate('.length)) + 1.5
    expect(x).toBeGreaterThan(45)
    expect(x).toBeLessThan(55)
    await tap('Stop')
    expect(screen.queryByTestId('playhead')).toBeNull()
  })

  it('is what the space bar does, which plays and stops (rule P10)', async () => {
    practise()
    const space = () => fireEvent.keyDown(document.body, { key: ' ' })
    await playing(space)
    await sound.pass(1)
    expect(strokes().length).toBeGreaterThan(0)
    space()
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy()
    await expectSilence()
  })
})

describe('moving to another item (rule P9)', () => {
  it.each([
    ['with Next', () => tap('Next'), 2],
    // The item there has the same exercise, so nothing but the move tells.
    [
      'in the list, to an item with the same exercise',
      async () => {
        await tap('Show list')
        await tap('3. Rock beat – eighths')
      },
      3,
    ],
  ])('stops playback, and the next item does not start: %s', async (_how, move, number) => {
    practise()
    await playing()
    await sound.pass(1)
    await move()
    expect(place()).toContain(`${number} of 3`)
    expect(button('Play')).toBeTruthy()
    expect(screen.queryByTestId('playhead')).toBeNull()
    await expectSilence()
  })

  it('cancels the loading, too', async () => {
    sound.decoding = 'when let'
    practise()
    await tap('Play')
    await screen.findByRole('button', { name: 'Loading sounds, press to cancel' })
    await tap('Next')
    expect(button('Play')).toBeTruthy()
    await sound.letDecode()
    await expectSilence()
    expect(sound.asked).toEqual([])
  })

  it('does not happen when the item that is practised is tapped in the list: playback goes on', async () => {
    practise()
    await playing()
    await tap('Show list')
    await tap('1. Rock beat – eighths')
    expect(button('Stop')).toBeTruthy()
  })

  it('leaves the click running with Keep running, without a gap and at the tempo of the next item', async () => {
    practise()
    await tap('Click')
    await sound.pass(0.2)
    await playing()
    await sound.pass(4)
    const moved = sound.now
    await tap('Next')
    await tap('Next')
    await sound.pass(4)
    expect(isPressed('Click')).toBe('true')
    expect(button('Play')).toBeTruthy()
    expect(strokes().every(({ at }) => at <= moved)).toBe(true)
    // Half a second a beat, and from the first click on that was not handed out yet, a second.
    const between = distances(clicks())
    const slower = between.indexOf(1000)
    expect(between.slice(0, slower).every((distance) => distance === 500)).toBe(true)
    expect(between.slice(slower).every((distance) => distance === 1000)).toBe(true)
    expect(between.length - slower).toBeGreaterThan(2)
  })

  it('stops the click with playback without Keep running', async () => {
    practise(false)
    await tap('Click')
    await sound.pass(0.2)
    await playing()
    await sound.pass(3)
    await tap('Next')
    expect(isPressed('Click')).toBe('false')
    await expectSilence()
  })
})

describe('leaving practice while it plays (rule P9)', () => {
  it.each(['Stop practising', 'the back button'])('is silent at once, the click as well: %s', async (how) => {
    store(warmUp())
    const { path, back } = open('/routines/r1')
    await tap('Practise')
    await tap('Click')
    await sound.pass(0.2)
    await playing()
    await sound.pass(3)
    expect(strokes().length).toBeGreaterThan(0)
    if (how === 'the back button') await back()
    else await tap(how)
    expect(path()).toBe('/routines/r1')
    await expectSilence()
  })
})
