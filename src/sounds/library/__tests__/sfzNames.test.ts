import { expect, test } from 'vitest'
import { namer } from '../sfzNames'

test('a sound is named by what its samples have in common, but for marks and the number of its note', () => {
  const namesOf = namer(() => {})
  expect(namesOf(['Samples/36-Kick-V01.wav', 'Samples/36-Kick-V02.wav'], [], 36)).toEqual({ name: 'Kick' })
  expect(namesOf(['Samples/36-Kick-V01.wav', 'Samples/36-Kick-V02.wav'], [], 40).name).toBe('36 Kick')
  expect(namesOf(['kick1.wav', 'kick02.wav'], [], 36)).toEqual({ name: 'kick' })
  expect(namesOf(['Samples/snare/01.wav', 'Samples/snare/02.wav'], [], 38).name).toBe('snare')
})

test('the path of a sample is taken apart once, however many keys it is on (rule I4)', () => {
  let work = 0
  const namesOf = namer((amount) => (work += amount))
  const samples = Array.from({ length: 1000 }, (_, index) => `${'a_b/'.repeat(100)}${'c '.repeat(250)}snare ${index}.wav`)
  const paths = samples.join('').length
  for (let note = 0; note < 128; note++) namesOf(samples, [], note)
  expect(work).toBeGreaterThanOrEqual(paths)
  expect(work).toBeLessThan(paths + 128 * 1000 * 5)
})

test('names are not longer than a name is (rule I4)', () => {
  const nameOf = (...samples: string[]) => namer(() => {})(samples, [], 38)
  const { name, otherNames = [] } = nameOf(`${'a/'.repeat(300)}${'snare'.repeat(300)}.wav`)
  for (const text of [name, ...otherNames]) expect(text.length).toBeLessThanOrEqual(200)
  for (const text of ['1'.repeat(100_000), 'c'.repeat(100_000), '. '.repeat(50_000)]) expect(nameOf(text, `${text}x`).name.length).toBeLessThanOrEqual(200)
})
