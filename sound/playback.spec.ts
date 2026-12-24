import { expect, test } from '@playwright/test'
import type { Beat, Exercise } from '../src/exercise/model'

/** Two frames at 48 kHz: as exact as a browser starts a sound. */
const EXACT = 2 / 48000
/** A click swells for a moment before it is as loud as what counts as heard here. */
const CLICK_SWELLS = 0.0001

const beat = (duration: Beat['duration'], ...drums: Beat['notes'][number]['instrument'][]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const exerciseOf = (measures: Exercise['measures']): Exercise => ({ id: 'test', title: 'Test', tempo: { start: 120 }, timeSignature: { beats: 4, unit: 4 }, measures })
const FOUR = exerciseOf([{ voices: [[beat(4, 'snare'), beat(4, 'snare'), beat(4, 'snare'), beat(4, 'snare')]] }])

/** Fails unless each time is within `most` of the one that is expected. */
function expectTimes(heard: number[], expected: number[], most = EXACT) {
  expect(heard.length, `heard at ${heard.map((time) => time.toFixed(4)).join(', ')}`).toBe(expected.length)
  const late = heard.map((time, index) => time - expected[index])
  expect(Math.max(...late.map(Math.abs)), `late by ${late.map((seconds) => `${(seconds * 1000).toFixed(3)} ms`).join(', ')}`).toBeLessThanOrEqual(most)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html')
  await page.waitForFunction(() => window.tools !== undefined)
})

for (const rate of [44100, 48000]) {
  test(`strokes sound when the notation says, at ${rate} Hz: triplets, a flam, a repeat and a bar in 3/4 (rules C3, T1, T2, T4)`, async ({ page }) => {
    const exercise = exerciseOf([
      // The flam is on the third beat.
      { voices: [[beat(4, 'snare'), beat(8, 'hihat'), beat(16, 'hihat'), beat(16, 'hihat'), { ...beat(4, 'snare'), grace: 1 }, beat(4)], [beat(4), beat(4), beat(4), beat(4, 'kick')]] },
      { timeSignature: { beats: 3, unit: 4 }, repeatEnd: 2, voices: [[...Array.from({ length: 3 }, () => ({ ...beat(8, 'hihat'), tuplet: { n: 3 } })), beat(2)]] },
    ])
    const heard = await page.evaluate(
      async ({ exercise, rate }) => {
        const { record, playThrough, steady, onsets, sideOf } = window.tools
        const set = await steady(rate, 0.002)
        const recording = await record(8, rate, (sound) => playThrough(sound, { ...set, exercise, bpm: 120 }).tick)
        return onsets(sideOf(recording, 'left'), rate)
      },
      { exercise, rate },
    )
    // At 120 a quarter lasts half a second.
    const first = [0, 0.5, 0.75, 0.875, 1 - 0.03, 1, 1.5]
    const second = [2, 2 + 0.5 / 3, 2 + 1 / 3]
    expectTimes(heard, [...first, ...second, ...[...first, ...second].map((time) => time + 3.5)].map((time) => time + 0.1))
  })
}

test('a loop is still in time after a minute (rule P5)', async ({ page }) => {
  const heard = await page.evaluate(async (exercise) => {
    const { record, playThrough, steady, onsets, sideOf } = window.tools
    const set = await steady(48000, 0.002)
    const recording = await record(61, 48000, (sound) => playThrough(sound, { ...set, exercise, bpm: 170, loop: true }).tick)
    return onsets(sideOf(recording, 'left'), 48000)
  }, FOUR)
  expectTimes(heard, Array.from({ length: heard.length }, (_, index) => 0.1 + (index * 60) / 170))
  expect(heard.length).toBeGreaterThan(170)
})

test('the count-in is one bar of clicks, and clicks and strokes stay together through changes of tempo (rules C1, P2, P6)', async ({ page }) => {
  const { clicks, strokes, changed } = await page.evaluate(async (exercise) => {
    const { record, playThrough, steady, onsets, sideOf } = window.tools
    const set = await steady(48000, 0.002)
    const changed: number[] = []
    const recording = await record(14, 48000, (sound) => {
      const { run, tick } = playThrough(sound, { ...set, exercise, bpm: 120, loop: true, countIn: true, click: true })
      return (now) => {
        for (const [index, [at, bpm]] of ([[4.3, 90], [8, 200]] as const).entries()) {
          if (now < at || changed.length > index) continue
          changed.push(now)
          run.setBpm(bpm)
        }
        tick(now)
      }
    })
    return { clicks: onsets(sideOf(recording, 'right'), 48000), strokes: onsets(sideOf(recording, 'left only'), 48000), changed }
  }, FOUR)
  expectTimes(clicks.slice(0, 4), [0.1, 0.6, 1.1, 1.6], CLICK_SWELLS)
  expectTimes(strokes.slice(0, 5), [2.1, 2.6, 3.1, 3.6, 4.1])
  // The click and the snare are both on every beat from there on.
  expectTimes(clicks.slice(4), strokes, CLICK_SWELLS)
  // From 200 ms after a change on, the beats are as far apart as the new tempo says.
  const gapsBetween = (from: number, to: number) => strokes.flatMap((at, index) => (at > from && strokes[index + 1] < to ? [strokes[index + 1] - at] : []))
  const [slow, fast] = [gapsBetween(changed[0] + 0.2, changed[1]), gapsBetween(changed[1] + 0.2, 14)]
  expectTimes(slow, slow.map(() => 60 / 90))
  expectTimes(fast, fast.map(() => 60 / 200))
  expect([slow.length, fast.length]).toEqual([5, 18])
})

for (const closing of ['hihat', 'hihatPedal', 'hihatHalf'] as const) {
  test(`${closing} stops an open hi-hat of the built-in set within 20 ms, and not before (rule S3)`, async ({ page }) => {
    const measured = await page.evaluate(async (closing) => {
      const { builtIn, record, strike, difference, peak } = window.tools
      const { set, samples } = await builtIn(48000)
      const recordingOf = (...strokes: Parameters<typeof strike>[3]) => record(2, 48000, (sound) => void strike(sound, set, samples, strokes))
      const open: Parameters<typeof strike>[3][number] = ['hihatOpen', 0.1]
      const [openAlone, closingAlone, both] = await Promise.all([recordingOf(open), recordingOf([closing, 0.6]), recordingOf(open, [closing, 0.6])])
      return {
        // It would ring on.
        ringsOn: peak(openAlone, 0.62),
        changedBefore: difference(openAlone, both, 0, 0.6),
        // What is left beside the stroke that closes it.
        left: difference(closingAlone, both, 0.62),
      }
    }, closing)
    expect(measured.ringsOn).toBeGreaterThan(0.01)
    expect(measured.changedBefore).toBeLessThan(0.0001)
    expect(measured.left).toBeLessThan(0.0001)
  })
}

test('Stop is silent within 10 ms, without breaking off, and nothing that was scheduled is heard after it (rule P8)', async ({ page }) => {
  const exercise = exerciseOf([{ voices: [[beat(8, 'crash', 'snare'), ...Array.from({ length: 7 }, () => beat(8, 'hihatOpen', 'snare'))], [beat(2, 'kick'), beat(2, 'kick')]] }])
  const measured = await page.evaluate(async (exercise) => {
    const { builtIn, record, playThrough, peak, steepest } = window.tools
    const set = await builtIn(48000)
    let [stopped, scheduled] = [0, 0]
    const recording = await record(4, 48000, (sound) => {
      const { tick, stop, strokes, clicks } = playThrough(sound, { ...set, exercise, bpm: 240, loop: true, click: true })
      return (now) => {
        if (now < 1.5 || stopped) return tick(now)
        stopped = now
        stop()
        scheduled = [...strokes.map(({ at }) => at), ...clicks.map(({ time }) => time)].filter((at) => at > now).length
      }
    })
    return {
      scheduled,
      before: peak(recording, stopped - 0.1, stopped),
      after: peak(recording, stopped + 0.0101),
      steepestBefore: steepest(recording, 0, stopped),
      steepestInFade: steepest(recording, stopped, stopped + 0.02),
    }
  }, exercise)
  expect(measured.scheduled).toBeGreaterThan(0)
  expect(measured.before).toBeGreaterThan(0.1)
  expect(measured.after).toBe(0)
  expect(measured.steepestInFade).toBeLessThan(measured.steepestBefore)
})

test('a muted drum is silent at once, the others go on, and it comes back in time (rules P11, T6)', async ({ page }) => {
  const exercise = exerciseOf([{ voices: [[beat(4), beat(4, 'snare'), beat(4), beat(4, 'snare')], [beat(4, 'kick'), beat(4), beat(4, 'kick'), beat(4)]] }])
  const heard = await page.evaluate(async (exercise) => {
    const { record, playThrough, steady, onsets, sideOf } = window.tools
    const set = await steady(48000, 0.002)
    const recording = await record(8, 48000, (sound) => {
      const { tick, drums } = playThrough(sound, { ...set, exercise, bpm: 120, loop: true })
      const mutes = [{ at: 2, muted: true }, { at: 4, muted: false }]
      return (now) => {
        if (mutes[0] && now >= mutes[0].at) {
          const { muted } = mutes.shift()!
          drums.mute((drum) => muted && drum === 'kick')
        }
        tick(now)
      }
    })
    return onsets(sideOf(recording, 'left'), 48000)
  }, exercise)
  // The kick is on every full second. The one at 2.1 s was handed to the browser before it was muted, and the one at 4.1 s before it was turned on again.
  const kicks = [0, 1, 5, 6, 7].map((second) => second + 0.1)
  const snares = [0, 1, 2, 3, 4, 5, 6, 7].map((second) => second + 0.6)
  expectTimes(heard, [...kicks, ...snares].sort((a, b) => a - b))
})

test('the exercises that come with the app are too quiet for the bend of the master to be heard, as loud as playback and the click are at first (rule C2)', async ({ page }) => {
  const peaks = await page.evaluate(async () => {
    const { builtIn, defaultExercises, record, playThrough, peak } = window.tools
    const set = await builtIn(48000)
    const peaks: [string, number][] = []
    for (const exercise of defaultExercises) {
      const recording = await record(8, 48000, (sound) => playThrough(sound, { ...set, exercise, bpm: exercise.tempo.target ?? 120, loop: true, click: true, volume: 0.8 }).tick)
      peaks.push([exercise.id, peak(recording)])
    }
    return peaks
  })
  // It begins at 0.8, and up to here it takes less than 0.1 dB away (src/audio/__tests__/output.test.ts).
  for (const [id, peak] of peaks) expect(peak, id).toBeLessThan(0.85)
})

test('every drum at once, as loud as it can be, with the click stays 1 dB below full scale (rule C2)', async ({ page }) => {
  const measured = await page.evaluate(async () => {
    const { builtIn, DRUMS, record, playThrough, peak } = window.tools
    const set = await builtIn(48000)
    const notes = DRUMS.map((instrument) => ({ instrument, accent: 'marcato' as const }))
    const exercise = { id: 'all', title: 'All', tempo: { start: 120 }, timeSignature: { beats: 4 as const, unit: 4 as const }, measures: [{ voices: [Array.from({ length: 8 }, () => ({ duration: 8 as const, notes }))] as [never[]] }] }
    const recording = await record(5, 48000, (sound) => playThrough(sound, { ...set, exercise, bpm: 120, loop: true, click: true, clickVolume: 1 }).tick)
    return peak(recording)
  })
  expect(measured).toBeGreaterThan(0.8)
  expect(measured).toBeLessThan(0.892)
})
