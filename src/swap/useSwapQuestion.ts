import { useMemo } from 'react'
import type { Contents } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { discarding, type Swap, swapAt, type Version } from '../store/held'
import { useRecords } from '../store/useRecords'
import { sameContent } from '../sync/protocol'

/** The kinds of record that can have a swap (rule Y6). */
export type SwapKind = 'exercise' | 'routine'

/** The user's answer to a swap question: which version to open. It holds for the swap that was asked about, and for no other. */
export interface SwapAnswer {
  /** This device's version in that swap. */
  device: Version<unknown>
  open: 'accounts' | 'devices'
}

/**
 * Whether two versions that were set aside are one swap: saved at the same time, with the same content.
 * They are compared by value, because the same swap is another object after every read of IndexedDB.
 */
const sameSwap = (one: Version<unknown>, other: Version<unknown>) => one.savedAt === other.savedAt && sameContent(one.content ?? null, other.content ?? null)

/**
 * The swap question of one record, for whatever is open on it: an editor, an edit state or a read view.
 *
 * The question is not an event. `asked` is the swap the record holds now, unless `answer` was given for
 * that very swap. So it is asked when the record is swapped as this opens (rule W4), and again whenever
 * the record gets another swap while this is open, whoever made it: this editor's own save onto a record
 * that had arrived since, a sync run's conflict, or another tab (rule W12).
 *
 * The answer is kept by whoever calls this, for as long as it is to hold.
 */
export function useSwapQuestion<K extends SwapKind>(kind: K, id: string, answer: SwapAnswer | undefined) {
  const records = useRecords()
  const swap: Swap<Contents[K]> | undefined = useMemo(() => swapAt(records, kind, id), [records, kind, id])
  const asked = swap && answer && sameSwap(answer.device, swap.device) ? undefined : swap

  return {
    /** The swap the record holds now. */
    swap,
    /** The swap to ask about now. */
    asked,
    /** The user discards this device's version: the swap ends (rules W8 and W9). */
    discard: () => deviceStore().change(discarding({ kind, id })),
  }
}
