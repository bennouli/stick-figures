import { expect, test } from '@playwright/test'

/**
 * When the loudest frame of the first take of the loudest layer is, in milliseconds, for the drums whose loudest frame
 * stands out clearly. ffmpeg measured it in the files, without the silence that every AAC encoder puts in front and
 * that a decoder has to take away again: it would be 23 ms or more.
 */
const LOUDEST_AT = { hihat: 2.88, hihatHalf: 2.789, hihatOpen: 2.88, ride: 2.676, rideBell: 2.426, crash: 1.156, splash: 0.726, china: 1.633 }
/** AAC comes in blocks of so many frames. Firefox leaves the last one whole, with silence at its end. */
const AAC_BLOCK = 1024

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html')
  await page.waitForFunction(() => window.tools !== undefined)
})

for (const rate of [44100, 48000]) {
  test(`the built-in set decodes at ${rate} Hz, each sample as long as it says and without a delay (rule S6)`, async ({ page }) => {
    const measured = await page.evaluate(async (rate) => {
      const { builtIn, peakAt } = window.tools
      const { set, samples } = await builtIn(rate)
      return Object.entries(set.drums).flatMap(([drum, { layers }]) =>
        layers.flatMap(({ takes }, layer) =>
          takes.map(({ sample, seconds, channels }, take) => {
            const buffer = samples.get(sample)!
            return {
              drum,
              sample,
              isMeasured: layer === layers.length - 1 && take === 0,
              tooLong: buffer.duration - seconds,
              isAsSaid: buffer.numberOfChannels === channels && buffer.sampleRate === rate,
              loudestAt: peakAt(buffer) * 1000,
            }
          }),
        ),
      )
    }, rate)
    expect(measured).toHaveLength(112)
    expect(measured.filter(({ isAsSaid }) => !isAsSaid)).toEqual([])
    // Not shorter by more than a frame, and not longer by more than a block.
    expect(measured.filter(({ tooLong }) => tooLong < -1.5 / rate || tooLong > (AAC_BLOCK + 1) / 44100)).toEqual([])
    for (const [drum, at] of Object.entries(LOUDEST_AT)) {
      const { loudestAt } = measured.find((each) => each.drum === drum && each.isMeasured)!
      expect.soft(Math.abs(loudestAt - at), `${drum}: ${loudestAt} ms`).toBeLessThan(0.1)
    }
  })

  test(`a stroke of the built-in set begins with the first frame of its sample at ${rate} Hz`, async ({ page }) => {
    const apart = await page.evaluate(async (rate) => {
      const { builtIn, record, strike } = window.tools
      const { set, samples } = await builtIn(rate)
      const [{ sample, gain }] = set.drums.snare!.layers.at(-1)!.takes
      const recording = await record(0.6, rate, (sound) => void strike(sound, set, samples, [['snare', 0.1]]))
      const [heard, stored] = [recording.getChannelData(0), samples.get(sample)!.getChannelData(0)]
      // At its level, 6 dB below full (rule C2).
      const level = gain * 10 ** (-6 / 20)
      let most = 0
      for (let frame = 0; frame < heard.length; frame++) most = Math.max(most, Math.abs(heard[frame] - (stored[frame - Math.round(0.1 * rate)] ?? 0) * level))
      return most
    }, rate)
    expect(apart).toBeLessThan(0.001)
  })
}

for (const format of ['sfz', 'sf2', 'hydrogen', 'wav'] as const) {
  test(`a library made as ${format} is read, decoded, mixed and played in time (rules I2, I7, I10)`, async ({ page }) => {
    const measured = await page.evaluate(async (format) => {
      const { importLibrary, decoded, record, strike, onsets, sideOf, peak } = window.tools
      const { source, found, unreadable } = await importLibrary(format)
      const { set, samples } = await decoded(source, 48000)
      const bufferOf = (drum: 'kick' | 'snare' | 'hihat' | 'hihatOpen') => samples.get(set.drums[drum]!.layers.at(-1)!.takes[0].sample)!
      const recording = await record(3, 48000, (sound) => void strike(sound, set, samples, [['kick', 0.5], ['snare', 1], ['hihatOpen', 1.5], ['hihat', 1.75]]))
      const loudest = (channel: number) => bufferOf('snare').getChannelData(channel).reduce((most, level) => Math.max(most, Math.abs(level)), 0)
      return {
        name: set.name,
        found,
        unreadable,
        seconds: Object.fromEntries((['kick', 'snare', 'hihat', 'hihatOpen'] as const).map((drum) => [drum, bufferOf(drum).duration])),
        snareSides: loudest(1) / loudest(0),
        onsets: onsets(sideOf(recording, 'left'), 48000),
        leftOfOpen: peak(recording, 1.75 + 0.05 + 0.001),
      }
    }, format)
    expect(measured).toMatchObject({
      name: 'Test kit',
      found: expect.arrayContaining(['kick', 'snare', 'hihat', 'hihatOpen']),
      unreadable: format === 'wav' ? ['Test kit/Crash.wav'] : [],
      seconds: { kick: expect.closeTo(0.3, 3), snare: expect.closeTo(0.2, 3), hihat: expect.closeTo(0.05, 3), hihatOpen: expect.closeTo(0.6, 3) },
      snareSides: expect.closeTo(0.5, 2),
      // The closed hi-hat begins while the open one still sounds, so it is no beginning of its own.
      onsets: [expect.closeTo(0.5, 3), expect.closeTo(1, 3), expect.closeTo(1.5, 3)],
    })
    // It has stopped the open one, which would have sounded up to 2.1 s (rule S3).
    expect(measured.leftOfOpen).toBeLessThan(0.0001)
  })
}
