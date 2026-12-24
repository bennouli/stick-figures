import { describe, expect, it } from 'vitest'
import { freshIds } from '../freshIds'

describe('the ids for the swaps that become records of their own', () => {
  it('A17: a record gets the same id however often it is asked for, and every other one another, made as a new exercise’s or routine’s is', () => {
    const freshId = freshIds()
    const [one, other, routine] = [freshId({ kind: 'exercise', id: 'a' }), freshId({ kind: 'exercise', id: 'b' }), freshId({ kind: 'routine', id: 'a' })]

    expect(freshId({ kind: 'exercise', id: 'a' })).toBe(one)
    expect(freshId({ kind: 'routine', id: 'a' })).toBe(routine)
    expect(new Set([one, other, routine]).size).toBe(3)
    expect([one, other, routine].map((id) => id.split('-')[0])).toEqual(['own', 'own', 'routine'])
  })

  it('A17: another step gets others', () => {
    const swapped = { kind: 'exercise', id: 'a' } as const
    expect(freshIds()(swapped)).not.toBe(freshIds()(swapped))
  })
})
