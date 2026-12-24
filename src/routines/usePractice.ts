import { useEffect, useState } from 'react'
import { clampBpm } from '../audio/metronome'
import { useMetronomeContext } from '../audio/MetronomeContext'
import { usePlayback } from '../playback/usePlayback'
import type { FoundItem, RoutineItem } from './model'

/**
 * One practice of a routine: which item it is at, how to move, the tempos tried, Keep running, playback of
 * the item's exercise, and the metronome pointed at the item. All of it is this hook's state, so none of it
 * is in the address or the history, and a reload starts again at the first item and at the item tempos.
 *
 * `items` are the ones that can be shown, as they were when the practice started (rule E12): there is at
 * least one, and they do not change under the practice.
 *
 * Keep running, whether a running click carries on through a move, starts as the routine's
 * (`routineKeepsRunning`). It is the one thing a practice changes of its routine: toggled here it holds at
 * once, and `onKeepRunning` is told, which stores it. A toggle that arrives from elsewhere meanwhile is
 * like any other change: it shows when practice is left.
 */
export function usePractice(items: FoundItem[], routineKeepsRunning: boolean, onKeepRunning: (keepRunning: boolean) => void) {
  const [index, setIndex] = useState(0)
  const last = items.length - 1
  const { item, exercise } = items[index]
  const [keepRunning, setKeepRunning] = useState(routineKeepsRunning)

  // The tempos tried in this practice, by item: they last as long as it does and are stored nowhere.
  const [tried, setTried] = useState<Record<string, number>>({})
  /** The tempo an item is practised at: the one tried for it, or else its item tempo. */
  const tempoOf = (i: RoutineItem) => tried[i.id] ?? i.tempo
  const tempo = tempoOf(item)
  const { timeSignature } = exercise

  // The metronome follows whatever is being practised: on entering, on every move, and when a tempo is
  // tried. Pointing does not start it, and a running click carries on at the new tempo.
  const { pointAt, release, stop } = useMetronomeContext()
  useEffect(() => pointAt(tempo, timeSignature), [pointAt, tempo, timeSignature])
  // However practice is left (its own buttons, the back button, another address), the click stops
  // and the metronome is the user's again.
  useEffect(
    () => () => {
      release()
      stop()
    },
    [release, stop],
  )

  // At the tempo that is tried. The exercise is handed over as it was found and not with that tempo as its
  // mark: playback stops when the exercise changes.
  const playback = usePlayback({ exercise, bpm: tempo })

  /**
   * Moves to the item at `to`. A routine never advances on its own: only this moves. A move stops playback
   * (rule P9), which would not notice by itself when the next item has the same exercise. It stops a running
   * click as well, unless the routine keeps it running.
   */
  const go = (to: number) => {
    if (to < 0 || to > last || to === index) return
    playback.stop()
    if (!keepRunning) stop()
    setIndex(to)
  }

  const toggleKeepRunning = (next: boolean) => {
    setKeepRunning(next)
    onKeepRunning(next)
  }

  /** Practises the current item at another tempo. The item tempo stays: that changes only in edit state. */
  const tryTempo = (bpm: number) => setTried((t) => ({ ...t, [item.id]: clampBpm(bpm) }))

  return { index, count: items.length, item, exercise, tempo, tempoOf, tryTempo, isFirst: index === 0, isLast: index === last, go, keepRunning, setKeepRunning: toggleKeepRunning, playback }
}
