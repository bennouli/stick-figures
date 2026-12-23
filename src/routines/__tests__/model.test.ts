import { describe, expect, it } from 'vitest'
import { moveItem, removeItem, type Routine, routinesUsing, setItemNote, setItemTempo, withoutMissingItems } from '../model'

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

/** A routine whose items are named by their ids: `items('a', 'b')`. All point at the same exercise. */
const withItems = (...ids: string[]): Routine => ({ id: 'r', name: 'Warm-up', items: ids.map((id) => ({ id, exerciseId: 'paradiddle', tempo: 60 })) })
const order = (r: Routine) => r.items.map((item) => item.id)

describe('moveItem', () => {
  it('puts an item where it was dropped: on a later item it lands after it, on an earlier one before it', () => {
    expect(order(moveItem(withItems('a', 'b', 'c', 'd'), 'a', 'c'))).toEqual(['b', 'c', 'a', 'd'])
    expect(order(moveItem(withItems('a', 'b', 'c', 'd'), 'd', 'b'))).toEqual(['a', 'd', 'b', 'c'])
    expect(order(moveItem(withItems('a', 'b', 'c', 'd'), 'b', 'c'))).toEqual(['a', 'c', 'b', 'd'])
  })

  it('goes by the items themselves, so one that is not shown between them does not shift the place', () => {
    // 'gone' points at an exercise that cannot be found: it has no row, and the rows are a, b, c.
    const routine: Routine = { ...withItems('a', 'gone', 'b', 'c'), items: withItems('a', 'gone', 'b', 'c').items.map((i) => (i.id === 'gone' ? { ...i, exerciseId: 'gone' } : i)) }
    expect(order(moveItem(routine, 'c', 'b'))).toEqual(['a', 'gone', 'c', 'b'])
    expect(order(moveItem(routine, 'a', 'c'))).toEqual(['gone', 'b', 'c', 'a'])
  })

  it('changes nothing when dropped on itself or when either item is not in the routine', () => {
    const routine = withItems('a', 'b', 'c')
    expect(moveItem(routine, 'b', 'b')).toBe(routine)
    expect(moveItem(routine, 'x', 'b')).toBe(routine)
    expect(moveItem(routine, 'b', 'x')).toBe(routine)
  })

  it('leaves the routine it was given as it was', () => {
    const routine = withItems('a', 'b', 'c')
    moveItem(routine, 'a', 'c')
    expect(order(routine)).toEqual(['a', 'b', 'c'])
  })
})

describe('removeItem', () => {
  it('removes that item and no other item of the same exercise', () => {
    expect(order(removeItem(withItems('a', 'b', 'c'), 'b'))).toEqual(['a', 'c'])
  })
})

describe('setItemTempo', () => {
  it("sets that item's tempo and no other item's", () => {
    expect(setItemTempo(withItems('a', 'b'), 'b', 72).items).toEqual([
      { id: 'a', exerciseId: 'paradiddle', tempo: 60 },
      { id: 'b', exerciseId: 'paradiddle', tempo: 72 },
    ])
  })

  it("keeps the tempo inside the metronome's range, 20 to 300", () => {
    expect(setItemTempo(withItems('a'), 'a', 17).items[0].tempo).toBe(20)
    expect(setItemTempo(withItems('a'), 'a', 304).items[0].tempo).toBe(300)
  })
})

describe('setItemNote', () => {
  it("sets that item's note and no other item's", () => {
    expect(setItemNote(withItems('a', 'b'), 'a', 'Slow and even.').items).toEqual([
      { id: 'a', exerciseId: 'paradiddle', tempo: 60, note: 'Slow and even.' },
      { id: 'b', exerciseId: 'paradiddle', tempo: 60 },
    ])
  })

  it('an emptied note is no note, so the item is as if none was ever written', () => {
    const noted = setItemNote(withItems('a'), 'a', 'Slow')
    expect(setItemNote(noted, 'a', '').items).toEqual(withItems('a').items)
    expect('note' in setItemNote(noted, 'a', '').items[0]).toBe(false)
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
