import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MetronomeSettings } from '../audio/metronome'
import type { Beat, Instrument, Measure } from '../exercise/model'
import type { DrumSwitch } from '../playback/drumSwitches'
import { changePlaybackSettings, type PlaybackSettings } from '../playback/settings'
import { aMoment, button, notices, open, tap } from '../test/app'
import { imported } from '../test/importedSets'
import { METRONOME } from '../test/metronomeEngine'
import { own, storeOwn } from '../test/routines'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'
import { chooseSoundSet } from '../sounds/store/chosen'

// Playback on the Exercises page, down to the browser's sound, which src/test/sound.ts stands in for. The exercise
// is the first one, a bar of rock in eighths that is repeated: hi-hat on every eighth, kick on 1 and 3, snare on 2
// and 4. At 120 a beat is half a second and a bar two.

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))

let network: Awaited<ReturnType<typeof answerWithSounds>>
/** The wake locks that keep the screen on now. */
let locks: number

beforeEach(standInSound)
beforeEach(async () => {
  localStorage.setItem(METRONOME, JSON.stringify({ bpm: 120 }))
  network = await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
  locks = 0
  const request = async () => {
    locks++
    return { released: false, release: async () => void locks-- }
  }
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
})
afterEach(removeSound)
afterEach(() => void Reflect.deleteProperty(navigator, 'wakeLock'))

/** Sets the metronome up as the user has left it. */
const metronome = (settings: Partial<MetronomeSettings>) => localStorage.setItem(METRONOME, JSON.stringify({ bpm: 120, ...settings }))
/** The pitches of the clicks that are heard: 1800 is an accent, 1200 a normal beat. */
const pitches = () => sound.heard.filter(({ kind }) => kind === 'click').map(({ pitch }) => pitch)
/** Which of the beat lights is on, from 0; -1 when none is. */
const light = () => [...document.querySelectorAll('span[aria-hidden] > i')].findIndex(({ className }) => className.includes('bg-brand'))
const click = (pressed: boolean) => screen.getByRole('button', { name: 'Click', pressed })
const settings = (changes: Partial<PlaybackSettings>) => act(() => changePlaybackSettings(changes))
const ms = (seconds: number) => Math.round(seconds * 1000)
/** When clicks are heard, in milliseconds after `from`. */
const clicks = (from = 0) => sound.heard.filter(({ kind }) => kind === 'click').map(({ at }) => ms(at - from))
/** When a drum is heard, in milliseconds after `from`. */
const strokes = (drum: Instrument, from = 0) => sound.heard.filter(({ sample }) => sample === `${drum}-1-1`).map(({ at }) => ms(at - from))
/** Numbers with the same distance. */
const every = (distance: number, from: number, to: number) => Array.from({ length: Math.floor((to - from) / distance) + 1 }, (_, i) => from + i * distance)

/** Presses Play and waits until it plays. Gives the time it was pressed at. */
async function play() {
  const pressedAt = sound.now
  await tap('Play')
  await screen.findByRole('button', { name: 'Stop' })
  return pressedAt
}

describe('Play on the Exercises page', () => {
  it('loads no sound before it is pressed, and then what the exercise needs (rule P12)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(1)
    expect(network).not.toHaveBeenCalled()
    await play()
    expect(network).toHaveBeenCalledTimes(1)
    expect(sound.decoded).toBe(3)
    // Nothing is loaded again for the next run.
    await tap('Stop')
    await play()
    expect([network.mock.calls.length, sound.decoded]).toEqual([1, 3])
  })

  it('counts in with a bar of clicks and plays the exercise at the BPM shown, again and again (rules P1, P2 and P5)', async () => {
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(20)
    expect(clicks(from)).toEqual([100, 600, 1100, 1600])
    expect(strokes('kick', from)).toEqual(every(1000, 2100, 20100))
    expect(strokes('snare', from)).toEqual(every(1000, 2600, 19600))
    expect(strokes('hihat', from)).toEqual(every(250, 2100, 20100))
    expect(click(false)).toBeTruthy()
  })

  it.each<[MetronomeSettings['accents'], number[]]>([
    [[2, 0, 0, 0], [1800, 1200, 1200, 1200]],
    [[0, 0, 0, 0], [1200, 1200, 1200, 1200]],
    [[1, 0, 2, 0], [1200, 1200, 1800, 1200]],
  ])('counts in with every beat of the bar, also with those that are muted in the metronome: %j (rule P2)', async (accents, expected) => {
    metronome({ accents })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(4)
    expect(clicks(from)).toEqual([100, 600, 1100, 1600])
    expect(pitches()).toEqual(expected)
  })

  it('counts in so that it is heard also with the volume of the metronome at 0, and whatever is switched meanwhile (rule P2)', async () => {
    metronome({ volume: 0 })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(0.7)
    await tap('Click')
    await sound.pass(3)
    const levels = sound.heard.filter(({ kind }) => kind === 'click').map(({ at, level }) => [ms(at - from), level > 0.1])
    // The clicks after it are the metronome's, which was turned down.
    expect(levels).toEqual([...[100, 600, 1100, 1600].map((at) => [at, true]), ...[2100, 2600, 3100, 3600].map((at) => [at, false])])
  })

  it('counts in as loud as the metronome is set, where that can be heard (rule P2)', async () => {
    metronome({ volume: 0.5, accents: [2, 1, 1, 1] })
    open('/exercises/rock-8ths')
    await play()
    expect(sound.heard[0].level).toBeCloseTo(0.5)
  })

  it('without the count-in begins at once (rule P2)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(1)
    expect([clicks(), strokes('kick', from)]).toEqual([[], [100, 1100]])
  })

  it('without the loop ends after the last bar, and what sounds rings out (rule P5)', async () => {
    settings({ countIn: false, loop: false })
    open('/exercises/rock-8ths')
    const from = await play()
    // Four times two seconds.
    await sound.pass(8)
    expect(button('Stop')).toBeTruthy()
    await sound.pass(0.2)
    expect(button('Play')).toBeTruthy()
    expect(strokes('hihat', from)).toEqual(every(250, 100, 7850))
    expect(sound.heard.every(({ until }) => until === Infinity)).toBe(true)
    expect(sound.ticking).toBe(false)
  })

  it('becomes Stop, which is silent within 10 ms, with nothing after it (rules P8 and P14)', async () => {
    open('/exercises/rock-8ths')
    await play()
    await sound.pass(3.05)
    const stopped = sound.now
    await tap('Stop')
    await sound.pass(2)
    expect(button('Play')).toBeTruthy()
    expect(sound.asked.some(({ at }) => at > stopped + 0.01)).toBe(true)
    expect(Math.max(...sound.heard.map(({ at }) => at))).toBeLessThanOrEqual(stopped)
    expect(Math.max(...sound.heard.filter(({ kind }) => kind === 'stroke').map(({ until }) => until))).toBeCloseTo(stopped + 0.01)
    expect(sound.ticking).toBe(false)
  })

  it('has its row stay in view while it plays, where the page scrolls (rule P13)', async () => {
    open('/exercises/rock-8ths')
    const row = button('Play').parentElement!
    expect(row.className).not.toContain('sticky')
    await play()
    expect(button('Stop').parentElement).toBe(row)
    expect(row.className).toContain('sticky top-0')
    await tap('Stop')
    expect(row.className).not.toContain('sticky')
  })

  it('takes a new tempo at once, for strokes and clicks alike (rule P6)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    await tap('Click')
    await play()
    await sound.pass(3)
    const nudged = sound.now
    for (let i = 0; i < 6; i++) await tap('5 BPM faster')
    await sound.pass(3)
    const later = clicks(nudged + 0.2).filter((at) => at > 0)
    // 150 BPM: a beat lasts 400 ms.
    expect(later.slice(1).map((at, i) => at - later[i])).toEqual(every(400, 0, (later.length - 2) * 400).map(() => 400))
    expect(strokes('hihat', nudged + 0.2)).toEqual(expect.arrayContaining(later))
  })

  it('is as loud as it is set, while it runs (rule P11)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    await play()
    await sound.pass(1)
    settings({ volume: 0.4 })
    await sound.pass(1)
    const [first] = sound.heard
    expect(sound.heard.at(-1)!.level! / first.level!).toBeCloseTo(0.5)
  })

  it('has the loop switched off while it plays (rules P5 and P11)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(1)
    settings({ loop: false })
    await sound.pass(9)
    expect(button('Play')).toBeTruthy()
    expect(strokes('kick', from)).toEqual(every(1000, 100, 7100))
  })

  // A pass takes eight seconds, and the next one is handed to the browser 200 ms before it begins.
  it.each([
    ['before the next pass begins', 7.95, 0],
    ['after it has begun, which is not heard yet', 8.2, 0.15],
  ])('has the loop switched off in the last moment, and ends with this pass all the same: %s (rule P5)', async (_when, after, latency) => {
    sound.latency = latency
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(after)
    const switched = sound.now
    settings({ loop: false })
    await sound.pass(0.5)
    expect(button('Play')).toBeTruthy()
    await sound.pass(2)
    // What had begun is faded out at once, and nothing else of the next pass is heard.
    for (const { at, until } of sound.heard.filter(({ at }) => at > from + 8.05)) expect([at <= switched, until <= switched + 0.021]).toEqual([true, true])
    expect(strokes('kick', from).filter((at) => at < 8050)).toEqual(every(1000, 100, 7100))
    // What sounds of this pass rings out.
    expect(sound.heard.findLast(({ at }) => at < from + 8.05)!.until).toBe(Infinity)
  })

  it.each([
    ['before the next pass begins', 7.95, 0],
    ['after it has begun, which is not heard yet', 8.2, 0.15],
  ])('has the loop switched off in the last moment, and a click that is on goes on without a gap or a double: %s (rules P4 and P5)', async (_when, after, latency) => {
    sound.latency = latency
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await tap('Click')
    await sound.pass(after)
    settings({ loop: false })
    await sound.pass(3)
    expect(button('Play')).toBeTruthy()
    expect(clicks(from)).toEqual(every(500, 600, 600 + Math.floor((after * 1000 + 3200 - 600) / 500) * 500))
  })

  it('has the loop switched off and on again long before the end, and goes on (rule P5)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(3)
    settings({ loop: false })
    settings({ loop: true })
    await sound.pass(8)
    expect(strokes('kick', from)).toEqual(every(1000, 100, 11100))
  })

  it('plays the chosen sound set, and the built-in one is not loaded', async () => {
    chooseSoundSet((await imported('Mine')).id)
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    await play()
    await sound.pass(2)
    expect(network).not.toHaveBeenCalled()
    // Its samples are 16-bit ones, which need no decoding.
    expect(sound.decoded).toBe(0)
    expect(sound.heard.filter(({ kind }) => kind === 'stroke').length).toBeGreaterThan(3)
  })
})

describe('muted drums', () => {
  const hit = (...drums: Instrument[]): Beat => ({ duration: 4, notes: drums.map((instrument) => ({ instrument })) })
  const rest: Beat = { duration: 4, notes: [] }

  /** Plays one bar of the user's own, again and again, and gives when Play was pressed. A beat is half a second, the first at 100 ms. */
  async function playBar(voices: Measure['voices'], muted: DrumSwitch[] = []) {
    const { exercise } = own('own-1', 'Mine')
    storeOwn({ exercise: { ...exercise, measures: [{ voices }] } })
    network = await answerWithSounds(soundSetOf('kick', 'snare', 'snareRim', 'hihat', 'hihatOpen', 'hihatPedal'))
    settings({ countIn: false, muted })
    open('/exercises/own-1')
    return play()
  }

  it('are left out and heard again while it runs, and the others go on (rules T6 and P11)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(1)
    settings({ muted: ['kick'] })
    await sound.pass(2)
    settings({ muted: ['hihat'] })
    await sound.pass(2)
    expect(strokes('kick', from)).toEqual([100, 4100, 5100])
    expect(strokes('hihat', from)).toEqual(every(250, 100, 2850))
    expect(strokes('snare', from)).toEqual([600, 1600, 2600, 3600, 4600])
  })

  it('go by the drum and not by the voice it is written in: a kick in either is the kick (rule T6)', async () => {
    const from = await playBar([[hit('snare', 'kick'), hit('snare'), hit('kick'), hit('snare')], [rest, hit('kick'), rest, hit('hihatPedal')]], ['kick'])
    await sound.pass(2)
    expect(strokes('kick')).toEqual([])
    expect(strokes('snare', from)).toEqual([100, 600, 1600, 2100])
    expect(strokes('hihatPedal', from)).toEqual([1600])
  })

  it('go by the drum also when hands and feet share one voice (rule T6)', async () => {
    const from = await playBar([[hit('hihat', 'kick'), hit('hihat', 'snare'), hit('hihat', 'kick'), hit('hihat', 'snare')]], ['snare'])
    await sound.pass(1.9)
    expect([strokes('kick', from), strokes('snare', from), strokes('hihat', from)]).toEqual([[100, 1100], [], [100, 600, 1100, 1600]])
  })

  it('are muted however they are struck: a rimshot with the snare (rule P11)', async () => {
    const from = await playBar([[hit('snare'), hit('snareRim'), hit('kick'), hit('snareRim')]], ['snare'])
    await sound.pass(1.9)
    expect([strokes('snare', from), strokes('snareRim', from), strokes('kick', from)]).toEqual([[], [], [1100]])
  })

  it('that are all of the exercise leave it to go on in silence, with its click (rule P11)', async () => {
    const from = await playBar([[hit('snare', 'kick'), rest, rest, rest]], ['snare', 'kick'])
    await tap('Click')
    await sound.pass(3.8)
    expect(button('Stop')).toBeTruthy()
    expect(sound.heard.filter(({ kind }) => kind === 'stroke')).toEqual([])
    expect(clicks(from)).toEqual(every(500, 600, 3600))
    settings({ muted: [] })
    await sound.pass(1)
    expect(strokes('kick', from)).toEqual([4100])
  })
})

describe('while the sounds are loaded', () => {
  it('the button says so, and pressed again it cancels (rule P12)', async () => {
    sound.decoding = 'when let'
    open('/exercises/rock-8ths')
    await tap('Play')
    await userEvent.click(button('Loading sounds, press to cancel'))
    expect(button('Play')).toBeTruthy()
    await vi.waitFor(async () => {
      await sound.letDecode()
      expect(sound.decoded).toBe(3)
    })
    await sound.pass(1)
    expect([button('Play').textContent, sound.asked.length, notices()]).toEqual(['Play', 0, []])
  })

  it('choosing another exercise cancels, too (rule P9)', async () => {
    sound.resuming = 'when let'
    open('/exercises/rock-8ths')
    await tap('Play')
    await tap('Shuffle')
    expect(button('Play')).toBeTruthy()
    await sound.letOpen()
    await aMoment()
    await sound.pass(1)
    expect(sound.asked).toEqual([])
  })

  it('and cannot be, a notice says so and nothing plays (rule P12)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    open('/exercises/rock-8ths')
    await tap('Play')
    await vi.waitFor(() => expect(notices()).toEqual(['The drum sounds could not be loaded.']))
    expect(button('Play')).toBeTruthy()
    await sound.pass(1)
    expect(sound.asked).toEqual([])
    // It can be tried again.
    await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
    await play()
    vi.mocked(console.error).mockRestore()
  })
})

describe('Click', () => {
  it('says "Click" and whether it is on, also while playback runs (rule P14)', async () => {
    open('/exercises/rock-8ths')
    expect(click(false)).toBeTruthy()
    await tap('Click')
    expect(click(true)).toBeTruthy()
    await play()
    expect(click(true)).toBeTruthy()
    await tap('Click')
    expect(click(false)).toBeTruthy()
    expect(button('Stop')).toBeTruthy()
  })

  it('running, is joined at its next bar line, without a count-in and without a gap, and goes on after Stop (rules P2, P3 and P4)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.7)
    await play()
    await sound.pass(4)
    await tap('Stop')
    await sound.pass(4)
    expect(clicks()).toEqual(every(500, 50, 8550))
    expect(strokes('kick')).toEqual([2050, 3050, 4050])
    // The accents stay on the bar lines.
    expect(sound.heard.filter(({ pitch }) => pitch === 1800).map(({ at }) => ms(at))).toEqual([50, 2050, 4050, 6050, 8050])
    expect(click(true)).toBeTruthy()
  })

  it.each([0.3, 1.2, 1.9, 2.1, 3.98])('goes on without a gap or a double, whenever Stop is pressed: %d s after Play (rule P4)', async (after) => {
    localStorage.setItem(METRONOME, JSON.stringify({ bpm: 120, subdivision: 2 }))
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.7)
    await play()
    await sound.pass(after)
    await tap('Stop')
    await sound.pass(3)
    expect(clicks()).toEqual(every(250, 50, 50 + Math.floor((after * 1000 + 3700 + 150) / 250) * 250))
  })

  it('does not sound twice when Stop is pressed right before a beat (rules P4 and P8)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await play()
    // The next beat is 4 ms away.
    await sound.pass(3.046 - sound.now)
    await tap('Stop')
    await sound.pass(1)
    expect(clicks()).toEqual(every(500, 50, 4050))
  })

  it.each([
    ['opened by its address', '/exercises/six-eight', async () => {}],
    ['chosen from the list', '/exercises/rock-8ths', () => tap('6/8 groove')],
  ])('accents the one of an exercise in 6/8 when the accents of the metronome do not fit, before, during and after playback: %s (rule T7)', async (_how, url, choose) => {
    metronome({ beats: 4, accents: [1, 2, 1, 2] })
    open(url)
    await choose()
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await sound.pass(3.5)
    await tap('Stop')
    await sound.pass(2)
    // A bar of 6/8 takes a second and a half at 120.
    expect(sound.heard.filter(({ pitch }) => pitch === 1800).map(({ at }) => ms(at))).toEqual([50, 1550, 3050, 4550])
    // They are still the user's.
    await tap('Click')
    await tap('Rock beat – eighths')
    const from = sound.now
    await tap('Click')
    await sound.pass(2)
    expect(sound.heard.filter(({ pitch, at }) => pitch === 1800 && at > from).map(({ at }) => ms(at - from))).toEqual([550, 1550])
  })

  it('is joined at its bar line also when the tempo changes before it comes (rules P3 and P6)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    for (let i = 0; i < 6; i++) await tap('5 BPM faster')
    await sound.pass(4)
    // The beat after the one at 50 was going to come at 550; from there on a beat lasts 400 ms.
    expect(clicks()).toEqual([50, ...every(400, 550, 4150)])
    expect(strokes('kick')).toEqual(every(800, 1750, 4150))
  })

  it('switched off and on again while Play waits for the bar line, clicks on in time up to it (rules P3 and P4)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await tap('Click')
    expect(click(false)).toBeTruthy()
    await sound.pass(0.5)
    expect(clicks()).toEqual([50])
    await tap('Click')
    expect(click(true)).toBeTruthy()
    await sound.pass(3.2)
    expect(clicks()).toEqual([50, ...every(500, 1050, 4050)])
    expect(strokes('kick')).toEqual([2050, 3050, 4050])
    expect(sound.heard.filter(({ pitch }) => pitch === 1800).map(({ at }) => ms(at))).toEqual([50, 2050, 4050])
  })

  it('switched off while Play waits for the bar line, stays off, also after Stop (rule P4)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await tap('Click')
    await sound.pass(0.5)
    await tap('Stop')
    await sound.pass(3)
    expect([clicks(), strokes('kick'), sound.ticking]).toEqual([[50], [], false])
  })

  it('switched off while Play waits for the bar line, does not change when that is, also at another tempo (rules P3 and P6)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await tap('Click')
    for (let i = 0; i < 6; i++) await tap('5 BPM faster')
    await sound.pass(2)
    expect(strokes('kick')).toEqual([1750])
  })

  it('has the beats of an exercise that was opened by its address, so that Play joins at its bar line (rules P3 and P7)', async () => {
    open('/exercises/six-eight')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await sound.pass(4)
    // At 120 an eighth is 250 ms and a bar of 6/8 is 1500: the click begins at 50.
    expect(sound.heard.filter(({ pitch }) => pitch === 1800).map(({ at }) => ms(at))).toEqual([50, 1550, 3050])
    expect(strokes('kick')).toEqual([1550, 3050])
  })

  it('is part of playback when it is switched on and off meanwhile, and in time (rule P4)', async () => {
    settings({ countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(1)
    expect(clicks()).toEqual([])
    await tap('Click')
    await sound.pass(2)
    await tap('Click')
    const off = ms(sound.now - from)
    await sound.pass(1)
    expect(clicks(from)).toEqual([1600, 2100, 2600])
    expect(Math.max(...clicks(from))).toBeLessThanOrEqual(off)
    await tap('Stop')
    await sound.pass(1)
    expect(clicks(from)).toHaveLength(3)
  })

  it('switched off does not take the count-in away (rule P2)', async () => {
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(0.7)
    await tap('Click')
    await tap('Click')
    await sound.pass(3)
    expect(clicks(from)).toEqual([100, 600, 1100, 1600])
  })

  it('goes on in time when playback ends by itself (rules P4 and P5)', async () => {
    settings({ loop: false })
    open('/exercises/rock-8ths')
    await tap('Click')
    await sound.pass(0.2)
    await play()
    await sound.pass(12)
    expect(button('Play')).toBeTruthy()
    expect(strokes('kick').at(-1)).toBe(9050)
    expect(clicks()).toEqual(every(500, 50, 12050))
  })

  it.each([
    ['before the metronome has gone on', 7.85],
    ['after that', 7.95],
    ['when only the ear is not there yet', 8.2],
  ])('switched on in the last moment before the end, is in time with what was played: %s (rules P4 and P5)', async (_when, after) => {
    sound.latency = 0.15
    settings({ loop: false, countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await sound.pass(after)
    expect(button('Stop')).toBeTruthy()
    await tap('Click')
    await sound.pass(2.5)
    expect(button('Play')).toBeTruthy()
    // On the beats of the exercise, from the first one on that was still to come.
    expect(clicks(from)).toEqual(every(500, after < 8.1 ? 8100 : 8600, Math.floor((after + 2.5 + 0.1) * 2) * 500 + 100))
  })

  it('switched off in the last moment and on again, is still in time (rules P4 and P5)', async () => {
    sound.latency = 0.15
    settings({ loop: false, countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await tap('Click')
    await sound.pass(7.95)
    await tap('Click')
    await tap('Click')
    await sound.pass(2)
    expect(clicks(from)).toEqual(every(500, 600, 10100))
  })

  it.each([[true], [false]])('has its lights on the beat up to the last one of playback, also at the fastest tempo (rule C4): click on: %j', async (isOn) => {
    metronome({ bpm: 300 })
    sound.latency = 0.15
    settings({ loop: false, countIn: false })
    open('/exercises/rock-8ths')
    await play()
    if (isOn) await tap('Click')
    // Four bars of 800 ms, and 100 ms before them. The last beat is heard from 3250 to 3450.
    await sound.pass(3.35)
    expect([light(), button('Stop') !== null]).toEqual([3, true])
    await sound.pass(0.2)
    expect(light()).toBe(isOn ? 0 : -1)
  })

  it('switched off in the last moment before the end, stays off (rules P4 and P5)', async () => {
    settings({ loop: false, countIn: false })
    open('/exercises/rock-8ths')
    const from = await play()
    await tap('Click')
    await sound.pass(8)
    await tap('Click')
    await sound.pass(2)
    expect(clicks(from)).toEqual(every(500, 600, 7600))
    expect(click(false)).toBeTruthy()
    expect(button('Play')).toBeTruthy()
  })
})

describe('playback stops', () => {
  const heardLater = async () => {
    const stopped = sound.now
    await sound.pass(1)
    return sound.heard.filter(({ at }) => at > stopped).length
  }

  it('when another exercise is chosen, and the click goes on (rules P9 and P4)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await play()
    await sound.pass(3)
    await tap('Shuffle')
    expect(button('Play')).toBeTruthy()
    expect(click(true)).toBeTruthy()
    const stopped = sound.now
    await sound.pass(1)
    expect(sound.heard.filter(({ kind, at }) => kind === 'stroke' && at > stopped)).toEqual([])
    expect(clicks()).toEqual(every(500, 50, 4050))
  })

  it('when the page is left (rule P9)', async () => {
    const page = open('/exercises/rock-8ths')
    await play()
    await sound.pass(3)
    await page.goTo('/metronome')
    expect(await heardLater()).toBe(0)
    await page.goTo('/exercises/rock-8ths')
    expect(button('Play')).toBeTruthy()
  })

  it('when the browser takes the sound away, and the click with it, and starts again when asked (rule C5)', async () => {
    open('/exercises/rock-8ths')
    await tap('Click')
    await play()
    await sound.pass(3)
    const { contexts } = sound
    await sound.interrupt()
    expect(button('Play')).toBeTruthy()
    expect(click(false)).toBeTruthy()
    expect(await heardLater()).toBe(0)
    expect([sound.ticking, sound.contexts]).toEqual([false, contexts])
    await play()
    expect(await heardLater()).toBeGreaterThan(0)
    // The sounds are kept, whatever became of the context.
    expect(sound.decoded).toBe(3)
  })

})

describe('the screen', () => {
  it('stays awake while playback or the click runs, with one lock for both (rule C6)', async () => {
    open('/exercises/rock-8ths')
    await play()
    expect(locks).toBe(1)
    await tap('Click')
    expect(locks).toBe(1)
    await tap('Stop')
    expect(locks).toBe(1)
    await tap('Click')
    expect(locks).toBe(0)
  })

  it('works in strict mode, where every effect runs twice at first', async () => {
    open('/exercises/rock-8ths', { strict: true })
    await play()
    await sound.pass(3)
    expect(strokes('kick').length).toBeGreaterThan(0)
    await tap('Stop')
    expect(locks).toBe(0)
  })
})
