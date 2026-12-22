import { useEffect, useState } from 'react'
import { useMetronomeContext } from '@/audio/MetronomeContext'
import type { FoundItem } from './model'

/**
 * One practice of a routine: which item it is at, how to move, and the metronome pointed at that item.
 * All of it is this hook's state, so none of it is in the address, the history or the storage, and a
 * reload starts again at the first item. `items` are the ones that can be shown; there is at least one.
 */
export function usePractice(items: FoundItem[]) {
  const [at, setAt] = useState(0)
  const last = items.length - 1
  // The routine can get shorter under a practice, when another tab changes it.
  const index = Math.min(at, last)
  const { item, exercise } = items[index]

  const tempo = item.tempo
  const { beats } = exercise.timeSignature

  // The metronome follows whatever is being practised: on entering, on every move, and when another tab
  // changes the item. Pointing does not start it, and a running click carries on at the new tempo.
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

  /** Moves to the item at `to`. A routine never advances on its own: only this moves. */
  const go = (to: number) => {
    if (to >= 0 && to <= last) setAt(to)
  }

  return { index, count: items.length, item, exercise, tempo, isFirst: index === 0, isLast: index === last, go }
}
