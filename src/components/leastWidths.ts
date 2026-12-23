import { useEffect, useSyncExternalStore } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'

// The least widths of notations, each measured once and then known for as long as the app runs.
// alphaTab does the measuring, so it is loaded only when a width is first asked for.

/** A notation at a scale. */
interface Notation {
  tex: string
  scale: number
}

/**
 * What is known: a least width in px, or null for a notation that cannot be measured, or whose measuring
 * failed for now. By notation and scale.
 */
const known = new Map<string, number | null>()
/** What is being measured or was measured already. */
const asked = new Set<string>()
const listeners = new Set<() => void>()

const id = ({ tex, scale }: Notation) => `${scale}\n${tex}`

/** An exercise's notation as alphaTab is given it, without what changes no bar's width: its tempo mark and its title. */
const texOf = new WeakMap<Exercise, string | null>()
function notation(exercise: Exercise): string | null {
  if (!texOf.has(exercise)) {
    let tex: string | null = null
    try {
      tex = toAlphaTex({ ...exercise, title: '', tempo: { start: 60 } })
    } catch {
      // Nothing to measure: the score says what is wrong with it.
    }
    texOf.set(exercise, tex)
  }
  return texOf.get(exercise)!
}

function measure(notation: Notation) {
  const key = id(notation)
  if (asked.has(key)) return
  asked.add(key)
  import('./measureNotation')
    .then(({ measureNotation }) => measureNotation(notation.tex, notation.scale))
    .catch((error: unknown) => {
      // alphaTab did not load or did not finish its layout, as on a slow first load. Not something to remember
      // about the notation: its score takes the room it is given for now, and the next time the notation is
      // shown it is measured again.
      console.warn('Notation could not be measured, so it is drawn in the room it is given.', error)
      asked.delete(key)
      return null
    })
    .then((width) => {
      known.set(key, width)
      for (const changed of listeners) changed()
    })
}

function subscribe(changed: () => void) {
  listeners.add(changed)
  return () => void listeners.delete(changed)
}

/**
 * The least width, in px, that notation needs so that alphaTab presses no bar together and leaves no line
 * but the last with one bar: for several exercises on one paper, the widest of theirs. The host of each
 * of their scores is given it before the notation is handed to alphaTab.
 *
 * - `undefined`: not known yet. Some notation is still being measured, which takes a moment the first
 *   time a notation is shown at a scale. Nothing is drawn until then, or it would be drawn twice.
 * - `null`: there is none, because there is no notation, none of it can be measured, or measuring it
 *   failed for now.
 */
export function useLeastWidth(exercises: readonly Exercise[], scale: number): number | null | undefined {
  const notations = exercises.flatMap((exercise) => {
    const tex = notation(exercise)
    return tex === null ? [] : [{ tex, scale }]
  })
  const all = notations.map(id).join('\n\n')
  useEffect(() => {
    for (const each of notations) measure(each)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `all` is `notations` as a value
  }, [all])
  return useSyncExternalStore(subscribe, () => {
    let widest: number | null = null
    for (const each of notations) {
      const width = known.get(id(each))
      if (width === undefined) return undefined
      if (width !== null) widest = Math.max(widest ?? 0, width)
    }
    return widest
  })
}
