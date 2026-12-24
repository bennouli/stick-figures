import { useEffect, useSyncExternalStore } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { loadScore } from './scoreCode'

// The least widths of notations, each measured once and then known for as long as the app runs.
// alphaTab does the measuring, so it is loaded only when a width is first asked for. It does it on the
// main thread, so the notations are measured one after the other, each in a turn of its own, and a long
// one in several.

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
/** What waits to be measured, is being measured or was measured already. */
const asked = new Set<string>()
/** What waits to be measured, in the order it was asked for. */
const waiting: Notation[] = []
/** Whether the notations that wait are being worked through. */
let measuring = false
/** How often everything here was forgotten. What was begun before the last time leaves nothing here. */
let forgotten = 0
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
  waiting.push(notation)
  if (!measuring) void measureWaiting()
}

const tellPapers = () => {
  for (const changed of listeners) changed()
}

/** The least width of these notations is known now. Tells every paper that waits for one. */
function learn(notations: readonly Notation[], width: number | null) {
  for (const notation of notations) known.set(id(notation), width)
  tellPapers()
}

/** Given up on, together with all that waits: each is measured again the next time it is shown. */
function giveUpOn(notation: Notation) {
  const givenUp = [notation, ...waiting.splice(0)]
  for (const each of givenUp) asked.delete(id(each))
  learn(givenUp, null)
}

/**
 * Forgets every notation, as an account's data was removed from the device (rule A14): what is known holds the
 * notes of the user's own exercises as text. What waits is not measured any more, and the answer to what is
 * being measured is not kept. A paper that is still shown has its notation measured anew.
 */
export function forgetNotations() {
  forgotten++
  known.clear()
  asked.clear()
  waiting.length = 0
  tellPapers()
}

/**
 * Measures the notations that wait, one after the other. A thumbnail that comes into view asks for every
 * notation of its routine at once, and a catalog for those of every routine in view: measured in one go,
 * dozens of own exercises held the main thread for half a second on a slow device. So each is measured
 * in a turn of its own, a long one in several, and the page can answer a tap or draw in between.
 */
async function measureWaiting() {
  measuring = true
  // What waits for a width is a score. Its code is loaded meanwhile, so that it is shown the moment the
  // width is known (see `loadScore`). A failure is the score's to tell, when it is shown.
  void loadScore().catch(() => {})
  while (waiting.length > 0) {
    const notation = waiting.shift()!
    const before = forgotten
    try {
      const { measureNotation } = await import('./measureNotation')
      const width = await measureNotation(notation.tex, notation.scale)
      if (before === forgotten) learn([notation], width)
    } catch (error) {
      // alphaTab did not load or did not finish its layout, as on a slow first load. Not something to remember
      // about the notation: its score takes the room it is given for now, and the next time the notation is
      // shown it is measured again. What kept alphaTab from this one keeps it from those that wait as well,
      // so they are given up on with it and none waits out a time of its own.
      console.warn('Notation could not be measured, so it is drawn in the room it is given.', error)
      if (before === forgotten) giveUpOn(notation)
    }
    await new Promise((nextTurn) => setTimeout(nextTurn))
  }
  measuring = false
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
  const timesForgotten = useSyncExternalStore(subscribe, () => forgotten)
  useEffect(() => {
    for (const each of notations) measure(each)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `all` is `notations` as a value
  }, [all, timesForgotten])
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
