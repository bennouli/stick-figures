import { describe, expect, it } from 'vitest'
import { type Routine, routinesUsing } from './model'

const routine = (id: string, ...exerciseIds: string[]): Routine => ({
  id,
  name: id,
  items: exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })),
})

describe('routinesUsing', () => {
  it('gives the routines that have the exercise as an item, each once and in their order', () => {
    const routines = [routine('a', 'shuffle', 'paradiddle'), routine('b', 'paradiddle', 'paradiddle'), routine('c'), routine('d', 'shuffle')]
    expect(routinesUsing(routines, 'paradiddle').map((r) => r.id)).toEqual(['a', 'b'])
    expect(routinesUsing(routines, 'shuffle').map((r) => r.id)).toEqual(['a', 'd'])
    expect(routinesUsing(routines, 'flam-accent')).toEqual([])
  })
})
