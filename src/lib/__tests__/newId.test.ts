import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId } from '../newId'

afterEach(() => vi.restoreAllMocks())

/** A moment, as the clock gives it and as an id carries it. */
const TIME = 1_798_000_000_000
const TIME_IN_ID = TIME.toString(36)

describe('a new id', () => {
  it('E1: is its prefix, then the time it was made, then six random characters', () => {
    vi.spyOn(Date, 'now').mockReturnValue(TIME)
    expect(newId('own')).toMatch(new RegExp(`^own-${TIME_IN_ID}[0-9a-z]{6}$`))
    expect(newId('routine')).toMatch(new RegExp(`^routine-${TIME_IN_ID}[0-9a-z]{6}$`))
  })

  it('E1: differs from every other id made in the same millisecond', () => {
    vi.spyOn(Date, 'now').mockReturnValue(TIME)
    const ids = Array.from({ length: 100 }, () => newId('own'))
    expect(new Set(ids).size).toBe(100)
  })

  it('E1: sorts after an id made before it and before one made after it, whatever their random characters', () => {
    const madeAt = (time: number, random: number) => {
      vi.spyOn(Date, 'now').mockReturnValue(time)
      vi.spyOn(Math, 'random').mockReturnValue(random)
      return newId('own')
    }
    const ids = [madeAt(TIME, 0.99), madeAt(TIME + 1, 0.01), madeAt(TIME + 36, 0.5), madeAt(TIME + 36 ** 3, 0.02)]
    expect([...ids].reverse().sort()).toEqual(ids)
  })
})
