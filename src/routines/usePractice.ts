import { useEffect, useState } from 'react'
import { clampBpm } from '../audio/metronome'
import { useMetronomeContext } from '../audio/MetronomeContext'
import type { FoundItem, RoutineItem } from './model'

/**
 * One practice of a routine: which item it is at, how to move, the tempos tried, and the metronome
 * pointed at the item. All of it is this hook's state, so none of it is in the address, the history or
 * the storage, and a reload starts again at the first item and at the item tempos. `items` are the ones
 * that can be shown; there is at least one. `keepRunning` is the routine's and is not kept here: whether
 * a running click carries on through a move.
 */
export function usePractice(items: FoundItem[], keepRunning: boolean) {
  const [at, setAt] = useState(0)
  const last = items.length - 1
  // The routine can get shorter under a practice, when another tab changes it.
  const index = Math.min(at, last)
  const { item, exercise } = items[index]

  // The tempos tried in this practice, by item: they last as long as it does and are stored nowhere.
  const [tried, setTried] = useState<Record<string, number>>({})
  /** The tempo an item is practised at: the one tried for it, or else its item tempo. */
  const tempoOf = (i: RoutineItem) => tried[i.id] ?? i.tempo
  const tempo = tempoOf(item)
  const { beats } = exercise.timeSignature

  // The metronome follows whatever is being practised: on entering, on every move, and when another tab
  // changes the item or a tempo is tried. Pointing does not start it, and a running click carries on at
  // the new tempo.
  const { pointAt, release, stop } = useMetronomeContext()
  useEffect(() => pointAt(tempo, beats), [pointAt, tempo, beats])
  // However practice is left (its own buttons, the back button, the routine going away), the click stops
  // and the metronome is the user's again.
  useEffect(
    () => () => {
      release()
      stop()
    },
    [release, stop],
  )

  /**
   * Moves to the item at `to`. A routine never advances on its own: only this moves. A move stops a
   * running click unless the routine keeps it running.
   */
  const go = (to: number) => {
    if (to < 0 || to > last || to === index) return
    if (!keepRunning) stop()
    setAt(to)
  }

  /** Practises the current item at another tempo. The item tempo stays: that changes only in edit state. */
  const tryTempo = (bpm: number) => setTried((t) => ({ ...t, [item.id]: clampBpm(bpm) }))

  return { index, count: items.length, item, exercise, tempo, tempoOf, tryTempo, isFirst: index === 0, isLast: index === last, go }
}
