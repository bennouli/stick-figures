import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise, Instrument } from '../../exercise/model'
import { forgetNotations, useLeastWidth } from '../leastWidths'

// The setup of every test stands in for this module; here it is the real one, and what stands in is the
// measuring it asks for, which needs alphaTab.
vi.unmock('../leastWidths')

const measuring = vi.hoisted(() => ({
  /** Every measuring asked for, in order. */
  asked: [] as { tex: string; scale: number }[],
  /** What a measuring answers: by default 100 px for each drum hit in the notation, times the scale. */
  answer: undefined as undefined | ((tex: string, scale: number) => Promise<number | null>),
}))
vi.mock('../measureNotation', () => ({
  measureNotation: (tex: string, scale: number) => {
    measuring.asked.push({ tex, scale })
    return measuring.answer ? measuring.answer(tex, scale) : Promise.resolve((tex.match(/hit/g) ?? []).length * 100 * scale)
  },
}))

// The score's code needs alphaTab as well. What stands in for loading it counts how often it was asked for.
const scoreCode = vi.hoisted(() => ({ loads: 0 }))
vi.mock('../scoreCode', () => ({
  loadScore: () => {
    scoreCode.loads++
    return Promise.resolve()
  },
}))

beforeEach(() => {
  measuring.asked.length = 0
  measuring.answer = undefined
  scoreCode.loads = 0
})

/** An exercise of one bar with these drums, a quarter each. Every test has drums of its own: what was measured stays known. */
const exercise = (title: string, drums: Instrument[], start = 80): Exercise => ({
  id: title,
  title,
  tempo: { start },
  timeSignature: { beats: drums.length, unit: 4 },
  measures: [{ voices: [drums.map((instrument) => ({ duration: 4, notes: [{ instrument }] }))] }],
})

describe('useLeastWidth', () => {
  it('is not known until the notation is measured, and then what the measuring said', async () => {
    const { result } = renderHook(() => useLeastWidth([exercise('One', ['snare', 'kick'])], 1))
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toBe(200))
  })

  // The score that waits for the width is then shown the moment the width is known: see `loadScore`.
  it('has the score\'s code loaded by the time a notation is measured, before its width is known', async () => {
    let loadsWhenMeasured = 0
    measuring.answer = (_, scale) => {
      loadsWhenMeasured = scoreCode.loads
      return Promise.resolve(200 * scale)
    }
    const { result } = renderHook(() => useLeastWidth([exercise('Awaited', ['crash', 'kick'])], 1))
    await waitFor(() => expect(result.current).toBe(200))
    expect(loadsWhenMeasured).toBe(1)
  })

  it('is the widest of several notations, and not known before each of them is', async () => {
    let answerLong: (width: number) => void = () => {}
    measuring.answer = (tex, scale) => ((tex.match(/hit/g) ?? []).length === 4 ? new Promise((resolve) => (answerLong = resolve)) : Promise.resolve(300 * scale))
    const short = exercise('Short', ['snare', 'snare', 'kick'])
    const long = exercise('Long', ['snare', 'snare', 'snare', 'kick'])
    const { result } = renderHook(() => useLeastWidth([short, long], 1))
    await waitFor(() => expect(measuring.asked).toHaveLength(2))
    expect(result.current).toBeUndefined()
    await act(async () => answerLong(400))
    expect(result.current).toBe(400)
  })

  it('measures a notation once for each scale, whatever its tempo mark and its title', async () => {
    const drums: Instrument[] = ['tomHigh', 'tomMid', 'tomFloor']
    const first = renderHook(() => useLeastWidth([exercise('Toms', drums, 80)], 1))
    await waitFor(() => expect(first.result.current).toBe(300))
    // The same notes at another item tempo, in a copy under another name, and twice on one sheet.
    const again = renderHook(() => useLeastWidth([exercise('Toms', drums, 132), exercise('Copy of Toms', drums), exercise('Toms', drums)], 1))
    expect(again.result.current).toBe(300)
    expect(measuring.asked).toHaveLength(1)

    const larger = renderHook(() => useLeastWidth([exercise('Toms', drums)], 1.5))
    await waitFor(() => expect(larger.result.current).toBe(450))
    expect(measuring.asked.map((asked) => asked.scale)).toEqual([1, 1.5])
  })

  it('knows at once what was measured before', async () => {
    const ride = exercise('Crash', ['crash2'])
    const first = renderHook(() => useLeastWidth([ride], 1))
    await waitFor(() => expect(first.result.current).toBe(100))
    const later = renderHook(() => useLeastWidth([ride], 1))
    expect(later.result.current).toBe(100)
  })

  it('has no least width for a notation that cannot be measured, and does not wait for it', async () => {
    measuring.answer = (tex) => (tex.includes('splash') ? Promise.resolve(null) : Promise.resolve(250))
    const failing = renderHook(() => useLeastWidth([exercise('Splash', ['splash'])], 1))
    await waitFor(() => expect(failing.result.current).toBeNull())
    // Among others it does not count.
    const among = renderHook(() => useLeastWidth([exercise('Splash', ['splash']), exercise('Crash', ['crash'])], 1))
    await waitFor(() => expect(among.result.current).toBe(250))
    // It is an answer: the notation is not measured again.
    expect(measuring.asked.filter(({ tex }) => tex.includes('splash'))).toHaveLength(1)
  })

  it('has no least width while a measuring failed, as on a slow first load, and measures again the next time the notation is shown', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const china = exercise('China', ['china', 'china'])
    measuring.answer = () => Promise.reject(new Error('alphaTab did not lay the notation out within 10 s'))
    const slow = renderHook(() => useLeastWidth([china], 1))
    await waitFor(() => expect(slow.result.current).toBeNull())
    expect(warned).toHaveBeenCalledOnce()
    slow.unmount()

    measuring.answer = undefined
    const later = renderHook(() => useLeastWidth([china], 1))
    await waitFor(() => expect(later.result.current).toBe(200))
    expect(measuring.asked).toHaveLength(2)
    warned.mockRestore()
  })

  it('measures one notation after the other, each in a turn of its own, though a paper asks for all of its notations at once', async () => {
    const answers: ((width: number) => void)[] = []
    measuring.answer = () => new Promise((resolve) => answers.push(resolve))
    const { result } = renderHook(() => useLeastWidth([exercise('Bell', ['rideBell', 'kick']), exercise('Bells', ['rideBell', 'rideBell', 'kick']), exercise('One bell', ['rideBell'])], 1))
    // Only the first is being measured.
    await waitFor(() => expect(measuring.asked).toHaveLength(1))
    await act(async () => {
      answers[0](200)
      // What only waits for that answer goes on here: the next measuring does not, it waits for its turn.
      for (let i = 0; i < 20; i++) await Promise.resolve()
      expect(measuring.asked).toHaveLength(1)
    })
    await waitFor(() => expect(measuring.asked).toHaveLength(2))
    await act(async () => answers[1](300))
    await waitFor(() => expect(measuring.asked).toHaveLength(3))
    expect(result.current).toBeUndefined()
    await act(async () => answers[2](100))
    expect(result.current).toBe(300)
    // In the order they stand on the paper.
    expect(measuring.asked.map(({ tex }) => (tex.match(/hit|bell/g) ?? []).length)).toEqual([2, 3, 1])
  })

  it('gives up on the notations that wait when one measuring is given up on, and measures each again the next time it is shown', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const splashes = [exercise('Splashes', ['splash', 'splash']), exercise('More splashes', ['splash', 'splash', 'splash'])]
    let giveUp = () => {}
    measuring.answer = () => new Promise((_, reject) => (giveUp = () => reject(new Error('alphaTab did not lay the notation out within 10 s'))))
    const slow = renderHook(() => useLeastWidth(splashes, 1))
    await waitFor(() => expect(measuring.asked).toHaveLength(1))
    await act(async () => giveUp())
    // What kept alphaTab from the first keeps it from the second: that one does not wait ten seconds of its own.
    expect(slow.result.current).toBeNull()
    expect(measuring.asked).toHaveLength(1)
    expect(warned).toHaveBeenCalledOnce()
    slow.unmount()

    measuring.answer = undefined
    const later = renderHook(() => useLeastWidth(splashes, 1))
    await waitFor(() => expect(later.result.current).toBe(300))
    expect(measuring.asked).toHaveLength(3)
    warned.mockRestore()
  })

  describe('once every notation is forgotten, as an account’s data was removed', () => {
    it('A14: knows nothing of what was measured before: the notation is measured anew', async () => {
      const cowbell = exercise('Forgotten', ['tomFloor', 'tomFloor'])
      const first = renderHook(() => useLeastWidth([cowbell], 1))
      await waitFor(() => expect(first.result.current).toBe(200))
      first.unmount()

      forgetNotations()

      const later = renderHook(() => useLeastWidth([cowbell], 1))
      expect(later.result.current).toBeUndefined()
      await waitFor(() => expect(later.result.current).toBe(200))
      expect(measuring.asked).toHaveLength(2)
    })

    it('A14: measures the notation of a paper that is still shown anew, so the paper does not stay empty', async () => {
      const shown = exercise('Still shown', ['tomFloor', 'tomMid'])
      const { result } = renderHook(() => useLeastWidth([shown], 1))
      await waitFor(() => expect(result.current).toBe(200))

      act(forgetNotations)

      expect(result.current).toBeUndefined()
      await waitFor(() => expect(result.current).toBe(200))
    })

    it('A14: does not measure what still waited, and does not keep the answer that was on its way', async () => {
      const answers: ((width: number) => void)[] = []
      measuring.answer = () => new Promise((resolve) => answers.push(resolve))
      const [measured, waits] = [exercise('On its way', ['tomFloor', 'kick']), exercise('Waits', ['tomFloor', 'snare'])]
      const first = renderHook(() => useLeastWidth([measured, waits], 1))
      await waitFor(() => expect(answers).toHaveLength(1))
      first.unmount()

      forgetNotations()
      await act(async () => {
        answers[0](200)
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
      expect(measuring.asked).toHaveLength(1)

      const later = renderHook(() => useLeastWidth([measured], 1))
      expect(later.result.current).toBeUndefined()
      await waitFor(() => expect(answers).toHaveLength(2))
      await act(async () => answers[1](200))
      expect(later.result.current).toBe(200)
    })

    it('A14: does not keep that a measuring on its way failed either', async () => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
      let giveUp = () => {}
      measuring.answer = () => new Promise((_, reject) => (giveUp = () => reject(new Error('No layout'))))
      const drums = exercise('Given up', ['tomFloor', 'crash'])
      const first = renderHook(() => useLeastWidth([drums], 1))
      await waitFor(() => expect(measuring.asked).toHaveLength(1))
      first.unmount()
      forgetNotations()
      await act(async () => giveUp())

      expect(renderHook(() => useLeastWidth([drums], 1)).result.current).toBeUndefined()
      warned.mockRestore()
    })
  })

  it('has no least width where there is no notation, and measures nothing', () => {
    const { result } = renderHook(() => useLeastWidth([], 1))
    expect(result.current).toBeNull()
    expect(measuring.asked).toEqual([])
  })
})
