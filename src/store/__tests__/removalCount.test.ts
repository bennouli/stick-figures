import { afterEach, describe, expect, it, vi } from 'vitest'
import { countWrittenDown, writeCountDown } from '../removalCount'

const KEY = 'stick-figures.removals'

afterEach(() => vi.restoreAllMocks())

describe('the count of removals that is written down beside IndexedDB', () => {
  it('A14: is what was written last, and none before the first removal', () => {
    expect(countWrittenDown()).toBe(0)
    writeCountDown(0)
    expect(localStorage.getItem(KEY)).toBeNull()
    writeCountDown(2)
    expect(countWrittenDown()).toBe(2)
  })

  it('A14: only goes up: a tab that knows of fewer removals does not take one back', () => {
    writeCountDown(2)
    writeCountDown(1)
    expect(countWrittenDown()).toBe(2)
  })

  it.each(['', 'none', '-1', '1.5', '"3"', 'null', '{}'])('A14: is none when what is stored is no count: %j', (stored) => {
    localStorage.setItem(KEY, stored)
    expect(countWrittenDown()).toBe(0)
  })

  it('A14: is none in a browser that lets nobody read its storage', () => {
    localStorage.setItem(KEY, '1')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    expect(countWrittenDown()).toBe(0)
  })
})
