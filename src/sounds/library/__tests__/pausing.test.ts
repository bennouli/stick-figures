import { afterEach, expect, test, vi } from 'vitest'
import { fileOf } from '../../archive/files'
import { make } from '../make'
import { pausing } from '../pausing'
import { programsIn } from '../readers'
import { libraryOf, librarySound, pcmOf } from '@/test/library'

afterEach(() => vi.restoreAllMocks())

/** Every look at the clock takes this long, in milliseconds. */
function slowClock(step: number) {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += step))
}
/** How often the page gets its turn meanwhile. */
async function turnsDuring(work: () => Promise<unknown>): Promise<number> {
  const turns = vi.spyOn(globalThis, 'setTimeout')
  await work()
  return turns.mock.calls.length
}

test('the page gets its turn when enough time has passed, and not before', async () => {
  slowClock(20)
  const pause = pausing()
  expect(await turnsDuring(async () => { for (let step = 0; step < 9; step++) await pause() })).toBe(3)
})

test('what is cancelled ends at once', async () => {
  const cancelling = new AbortController()
  const pause = pausing(cancelling.signal)
  await pause()
  cancelling.abort(new Error('cancelled'))
  await expect(async () => pause()).rejects.toThrow('cancelled')
})

test('the page gets its turn while the regions of an SFZ program are read (rule I4)', async () => {
  const files = [fileOf(new Blob(['<region> key=36 sample=kick.wav\n'.repeat(100)]), 'kit.sfz'), fileOf(new Blob(['kick']), 'kick.wav')]
  slowClock(1000)
  expect(await turnsDuring(() => programsIn(files))).toBeGreaterThan(200)
})

test('the page gets its turn while a single region is mixed (rule I4)', async () => {
  const long = pcmOf(new Float32Array(48000 * 4).fill(0.5))
  const library = libraryOf([librarySound('Kick', { regions: [{ sample: 'Kick', cents: 4 }] }), librarySound('Snare')], { Kick: long })
  slowClock(1000)
  expect(await turnsDuring(() => make(library, { kick: 'Kick', snare: 'Snare' }, { decode: () => Promise.reject(new Error('decoded')), keep: async () => {} }))).toBeGreaterThan(20)
})
