import { describe, expect, it } from 'vitest'
import { type Routine, routinesUsing, withoutMissingItems } from './model'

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

describe('withoutMissingItems', () => {
  const has = (id: string) => id !== 'gone'

  it('takes out every item whose exercise is not there, and keeps the rest in order', () => {
    const [a, b] = withoutMissingItems([routine('a', 'gone', 'shuffle', 'gone', 'paradiddle'), routine('b', 'shuffle')], has)
    expect(a.items.map((item) => item.id)).toEqual(['a-1', 'a-3'])
    expect(a).toMatchObject({ id: 'a', name: 'a' })
    expect(b).toEqual(routine('b', 'shuffle'))
  })

  it('keeps a routine that loses its last item, with what else it holds', () => {
    const only: Routine = { ...routine('a', 'gone'), keepRunning: false }
    expect(withoutMissingItems([only], has)).toEqual([{ id: 'a', name: 'a', items: [], keepRunning: false }])
  })

  it('gives back the same list when nothing is missing, so that nothing changes', () => {
    const routines = [routine('a', 'shuffle'), routine('b')]
    expect(withoutMissingItems(routines, has)).toBe(routines)
  })
})
