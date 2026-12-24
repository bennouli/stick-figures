import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultExercises } from '../../exercise/defaults'
import type { Exercise } from '../../exercise/model'
import { useMetronomeContext } from '../../audio/MetronomeContext'
import { removeSound, sound, standInSound } from '../../test/sound'
import { answerWithSounds, soundSetOf } from '../../test/sounds'
import { SoundProvider } from '../SoundProvider'
import { changePlaybackSettings } from '../settings'
import { usePlayback } from '../usePlayback'

// What the screens to come need of playback beyond Exercises: where it is, a start bar, a tempo of the exercise's own.

beforeEach(standInSound)
beforeEach(() => answerWithSounds(soundSetOf('kick', 'snare', 'hihat')))
afterEach(removeSound)

const [rock] = defaultExercises
/** Two bars of rock, each played once. */
const twoBars: Exercise = { ...rock, measures: [0, 1].map(() => ({ voices: rock.measures[0].voices })) }

function playing(asked: Partial<Parameters<typeof usePlayback>[0]> = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => <SoundProvider>{children}</SoundProvider>
  const use = (props: Parameters<typeof usePlayback>[0]) => ({ ...usePlayback(props), metronome: useMetronomeContext(), another: usePlayback(props) })
  const initialProps = { exercise: twoBars, bpm: 120, ...asked }
  const { result, rerender } = renderHook(use, { wrapper, initialProps })
  const play = async () => {
    act(() => result.current.play())
    await vi.waitFor(() => expect(result.current.state).toBe('playing'))
  }
  return { result, play, change: (changes: typeof asked) => rerender({ ...initialProps, ...changes }) }
}

const drums = () => sound.heard.filter(({ kind }) => kind === 'stroke')

it('says which place is heard, by the time that reaches the ear, and stands at the start during the count-in (rules C4 and H6)', async () => {
  sound.latency = 0.1
  const { result, play } = playing()
  expect(result.current.position()).toBeNull()
  await play()
  await sound.pass(1)
  expect(result.current.position()).toMatchObject({ measure: 0, tickInBar: 0, countsIn: true })
  // The first beat is at 2.1 and is heard at 2.2.
  await sound.pass(1.45)
  const place = result.current.position()!
  expect(place).toMatchObject({ measure: 0, countsIn: false, next: { measure: 1 } })
  expect(place.tickInBar).toBeCloseTo(3360 / 2)
  await sound.pass(2)
  expect(result.current.position()).toMatchObject({ measure: 1, next: { measure: 0 } })
  act(() => result.current.stop())
  expect(result.current.position()).toBeNull()
})

it('plays until what is heard has come to the end, and not only what is handed to the browser (rules C4 and P5)', async () => {
  sound.latency = 0.3
  changePlaybackSettings({ loop: false, countIn: false })
  const { result, play } = playing()
  await play()
  await sound.pass(4.3)
  expect(result.current.state).toBe('playing')
  await sound.pass(0.15)
  expect(result.current.state).toBe('stopped')
})

it('begins at a start bar, and goes back to it (rule P1)', async () => {
  changePlaybackSettings({ countIn: false })
  const { result, play } = playing({ startBar: 1 })
  await play()
  await sound.pass(1)
  expect(result.current.position()).toMatchObject({ measure: 1, next: { measure: 1 } })
  await sound.pass(2)
  expect(result.current.position()).toMatchObject({ measure: 1 })
})

it('with a tempo of its own stops the click and starts it again with the count-in (rule P3)', async () => {
  const { result, play } = playing({ bpm: 60, joinsClick: false })
  await act(async () => result.current.metronome.toggle())
  await sound.pass(1)
  const pressed = sound.now
  await play()
  await sound.pass(4.5)
  const clicks = sound.heard.filter(({ kind, at }) => kind === 'click' && at > pressed).map(({ at }) => Math.round((at - pressed) * 1000))
  expect(clicks).toEqual([100, 1100, 2100, 3100, 4100])
  expect(drums()[0].at - pressed).toBeCloseTo(4.1)
})

it('goes on when a sync brings the same exercise as another object, and stops when it is edited (rule P9)', async () => {
  const { result, play, change } = playing()
  await play()
  change({ exercise: structuredClone(twoBars) })
  expect(result.current.state).toBe('playing')
  change({ exercise: { ...twoBars, measures: twoBars.measures.slice(1) } })
  expect(result.current.state).toBe('stopped')
})

it('is one for the whole app: another one that plays takes its place', async () => {
  const { result, play } = playing()
  await play()
  expect(result.current.another.state).toBe('stopped')
  act(() => result.current.another.stop())
  expect(result.current.state).toBe('playing')
  act(() => result.current.another.play())
  expect(result.current.state).toBe('stopped')
  await vi.waitFor(() => expect(result.current.another.state).toBe('playing'))
  expect(result.current.position()).toBeNull()
})

it('of an exercise without a bar does nothing', async () => {
  const { result } = playing({ exercise: { ...rock, measures: [] } })
  await act(async () => result.current.play())
  expect([result.current.state, sound.contexts]).toEqual(['stopped', 0])
})

it('shows the beat that is heard, also with the click off', async () => {
  const { result, play } = playing()
  await play()
  await sound.pass(0.65)
  expect([result.current.metronome.running, result.current.metronome.position]).toEqual([false, { beat: 1, sub: 0 }])
  act(() => result.current.stop())
  expect(result.current.metronome.position).toBeNull()
})
