// PROTOTYPE for the wayfinder ticket "Building a routine". Throwaway: lives on branch prototype/building-a-routine only.
// Three variants of the Routines tab, switchable via ?variant=, on a new /routines route. State is in memory.
import { useEffect, useState } from 'react'
import { clampBpm } from '../audio/metronome'
import type { Exercise } from '../exercise/model'

export interface Item {
  id: string
  exerciseId: string
  /** Item tempo: starts as the exercise's start tempo. */
  tempo: number
  note?: string
}

export interface Routine {
  id: string
  name: string
  items: Item[]
}

let n = 0
const uid = (p: string) => `${p}-${++n}`

const it = (exerciseId: string, tempo: number, note?: string): Item => ({ id: uid('item'), exerciseId, tempo, note })

const seed = (): Routine[] => [
  {
    id: uid('routine'),
    name: 'Warm-up',
    items: [
      it('paradiddle', 60, 'Slow and even. Left hand lead on the repeat.'),
      it('rock-8ths', 80),
      it('prototype-long', 76, 'The whole piece, no stopping.'),
      it('paradiddle', 100, 'Same again, faster. '.repeat(14).trim()),
    ],
  },
  {
    id: uid('routine'),
    name: 'Tuesday long session',
    items: [
      it('rock-8ths', 70),
      it('ghost-groove', 66, 'Ghost notes really quiet. Count out loud for the first four bars, then stop counting and listen to the hi-hat.'),
      it('prototype-long', 70),
      it('shuffle', 72),
      it('six-eight', 60),
      it('paradiddle', 90),
      it('flam-accent', 56, 'Feet only first'),
      it('drag-buzz', 52),
      it('triplet-fill', 64),
      it('shuffle', 96),
      it('rock-8ths', 120, 'Cool down'),
    ],
  },
  { id: uid('routine'), name: 'Fills to learn', items: [] },
]

// Kept outside React so the routines survive leaving the Routines tab and coming back (they still reset on reload).
let memory: Routine[] | undefined

export function useProtoRoutines() {
  const [routines, setRoutines] = useState(() => (memory ??= seed()))
  useEffect(() => {
    memory = routines
  }, [routines])
  const edit = (rid: string, f: (r: Routine) => Routine) => setRoutines((list) => list.map((r) => (r.id === rid ? f(r) : r)))
  const editItems = (rid: string, f: (items: Item[]) => Item[]) => edit(rid, (r) => ({ ...r, items: f(r.items) }))
  return {
    routines,
    create(name = 'New routine') {
      const id = uid('routine')
      setRoutines((list) => [...list, { id, name, items: [] }])
      return id
    },
    rename: (rid: string, name: string) => edit(rid, (r) => ({ ...r, name })),
    /** Puts a routine back as it was (dismissing edits). */
    replace: (routine: Routine) => edit(routine.id, () => routine),
    remove: (rid: string) => setRoutines((list) => list.filter((r) => r.id !== rid)),
    restore: (routine: Routine, index: number) => setRoutines((list) => [...list.slice(0, index), routine, ...list.slice(index)]),
    add: (rid: string, ex: Exercise) => editItems(rid, (items) => [...items, it(ex.id, ex.tempo.start)]),
    setTempo: (rid: string, iid: string, tempo: number) =>
      editItems(rid, (items) => items.map((i) => (i.id === iid ? { ...i, tempo: clampBpm(tempo) } : i))),
    setNote: (rid: string, iid: string, note: string) =>
      editItems(rid, (items) => items.map((i) => (i.id === iid ? { ...i, note: note || undefined } : i))),
    removeItem: (rid: string, iid: string) => editItems(rid, (items) => items.filter((i) => i.id !== iid)),
    move: (rid: string, from: number, to: number) =>
      editItems(rid, (items) => {
        if (to < 0 || to >= items.length || from === to) return items
        const next = [...items]
        next.splice(to, 0, ...next.splice(from, 1))
        return next
      }),
  }
}

export type Api = ReturnType<typeof useProtoRoutines>

export interface VariantProps {
  api: Api
  builtIn: Exercise[]
  own: Exercise[]
}

export const titleOf = (all: Exercise[], id: string) => all.find((e) => e.id === id)?.title ?? 'Missing exercise'

export const count = (r: Routine) => (r.items.length === 1 ? '1 exercise' : `${r.items.length} exercises`)
