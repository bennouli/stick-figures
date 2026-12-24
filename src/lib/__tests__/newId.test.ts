import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId, newMutationId } from '../newId'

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

describe('the id of a mutation', () => {
  it('Y4: is 128 random bits from the browser’s own source of them, as 32 hex digits', () => {
    const bits = vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => {
      if (bytes instanceof Uint8Array) bytes.set([0, 1, 15, 16, 255, 128, 7, 200, 9, 10, 11, 12, 13, 14, 171, 205])
      return bytes
    })
    expect(newMutationId()).toBe('00010f10ff8007c8090a0b0c0d0eabcd')
    expect(bits).toHaveBeenCalledExactlyOnceWith(expect.any(Uint8Array))
    expect(bits.mock.calls[0][0]).toHaveLength(16)
  })

  it('Y4: is another one every time', () => {
    const made = new Set(Array.from({ length: 200 }, newMutationId))
    expect(made.size).toBe(200)
    for (const id of made) expect(id).toMatch(/^[0-9a-f]{32}$/)
  })
})
