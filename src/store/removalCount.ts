/**
 * How often an account's data was removed from the device, written down a second time beside IndexedDB, for
 * whoever cannot read that: a tab that was asleep when another one removed the data, and whose database fails
 * or belongs to a newer version of the app by now (rule A14). It is a number and nothing else. What counts is
 * the number that IndexedDB holds (`removalsIn` in `device.ts`): whoever has read that keeps this one up with it.
 */

import { isCount } from '../sync/protocol'

const KEY = 'stick-figures.removals'

/** The count as it is written down. 0: nothing is, or the browser lets nobody read it. */
export function countWrittenDown(): number {
  try {
    const count: unknown = JSON.parse(localStorage.getItem(KEY) ?? '0')
    return isCount(count) ? count : 0
  } catch {
    return 0
  }
}

/** Writes the count down as IndexedDB holds it. It only goes up, like that one, and before the first removal there is none. */
export function writeCountDown(removals: number) {
  if (removals <= countWrittenDown()) return
  try {
    localStorage.setItem(KEY, String(removals))
  } catch {
    // A tab that misses a removal then learns of it once it can read IndexedDB again.
  }
}
