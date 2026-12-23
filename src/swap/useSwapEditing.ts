import { useState } from 'react'
import type { Contents } from '../store/content'
import { type OnTopOf, openedNow } from '../store/editing'
import type { Swap } from '../store/held'
import type { Opened } from '../store/record'
import type { SwapQuestionProps } from './SwapQuestion'
import { type SwapAnswer, type SwapKind, useSwapQuestion } from './useSwapQuestion'

/**
 * What an editor or an edit state shows: `initial`, as unsaved changes when it is told on top of what.
 * `round` counts how often it was told to show something anew: an editor that is keyed by it starts again.
 */
export interface Editing<T> {
  initial: T
  onTopOf?: OnTopOf<T>
  round: number
}

/** The swap question as an editor draws it: what `SwapQuestion` takes, but for the name. */
export type Question<K extends SwapKind> = Omit<SwapQuestionProps, 'name' | 'swap'> & { swap: Swap<Contents[K]> }

/**
 * Where an editor or an edit state is with its record.
 * - `asking`: the record was swapped when it opened, and nothing is shown before the answer (rule W4).
 * - `editing`: it shows a document. With a `question`, the record has become swapped under it (rule W12).
 * - `left`: there is nothing more to edit here: back to the record's catalog.
 * - `nothing`: there never was anything to open under this id.
 */
export type SwapEditing<K extends SwapKind, T> =
  | { stage: 'asking'; question: Question<K> }
  | { stage: 'editing'; editing: Editing<T>; question?: Question<K> }
  | { stage: 'left' }
  | { stage: 'nothing' }

interface Options<K extends SwapKind, T> {
  /** What opens when the record has no swap to ask about. Nothing: there is nothing to open under the id. Asked once. */
  open: () => T | undefined
  /** What the editor shows of a version of the record. */
  from: (content: Contents[K]) => T
  /** Takes what the editor remembers of the record from now on (rule Y12). */
  remember: (opened: Opened) => void
  /** The answer that was given last, here or on the way here: `useSwapQuestion` says what it holds for. */
  answer: SwapAnswer | undefined
  /** Keeps the answer that is given here. */
  onAnswer: (answer: SwapAnswer) => void
}

/**
 * An editor or an edit state on a record that may be swapped (rules W4 to W13). It says what to show and
 * which question to draw, and carries out the answers:
 *
 * - “Open the account’s” shows the account's version. The swap stays.
 * - “Open this device’s” shows the swap as unsaved changes on top of the account's version. An editor that
 *   is open already stays as it is, and its content is those unsaved changes (rule W12).
 * - “Discard this device’s” ends the swap and shows the account's version. With no account's version the
 *   record is gone, and so is the editor.
 * - Closing the question before anything is shown leaves, and changes nothing (rule W10). Closing it over
 *   an open editor counts as “Open this device’s” (rule W12).
 *
 * After every answer the editor remembers the record as it is then, so its next save is an ordinary one.
 * An `answer` that was given on the way here, on a routine's read view, is carried out as the editor opens.
 */
export function useSwapEditing<K extends SwapKind, T>(kind: K, id: string, { open, from, remember, answer, onAnswer }: Options<K, T>): SwapEditing<K, T> {
  const { swap, asked, discard } = useSwapQuestion(kind, id, answer)
  /** The account's version of a swap, as the editor shows it. null: the account has none. */
  const accounts = (of: Swap<Contents[K]>) => of.account && from(of.account.content)
  /** This device's version of a swap as unsaved changes on top of the account's. */
  const devices = (of: Swap<Contents[K]>) => ({ initial: from(of.device.content), onTopOf: { saved: accounts(of) } })

  // Decided once, when the editor opens.
  const [editing, setEditing] = useState<Editing<T> | undefined>(() => {
    if (asked) return undefined
    if (swap && answer?.open === 'devices') return { ...devices(swap), round: 0 }
    const initial = open()
    return initial && { initial, round: 0 }
  })
  const [askedAtOpening] = useState(asked !== undefined)
  const [left, setLeft] = useState(false)

  if (left) return { stage: 'left' }
  // A question that went away unanswered, because the swap ended elsewhere, leaves like one that was closed.
  if (!asked) return editing ? { stage: 'editing', editing } : { stage: askedAtOpening ? 'left' : 'nothing' }

  const show = (shown: Omit<Editing<T>, 'round'>) => setEditing({ ...shown, round: (editing?.round ?? 0) + 1 })
  const settled = (chosen: SwapAnswer['open']) => {
    remember(openedNow({ kind, id }))
    onAnswer({ device: asked.device, open: chosen })
  }
  const openTheDevices = () => {
    if (editing) setEditing({ ...editing, onTopOf: { saved: accounts(asked) } })
    else show(devices(asked))
    settled('devices')
  }
  /** Shows the account's version. Without one there is nothing to show, and the editor is left. */
  const openTheAccounts = () => {
    const theirs = accounts(asked)
    if (theirs) show({ initial: theirs })
    else setLeft(true)
    settled('accounts')
  }
  const question: Question<K> = {
    swap: asked,
    onOpenAccounts: openTheAccounts,
    onOpenDevices: openTheDevices,
    onDiscard: () => {
      discard()
      openTheAccounts()
    },
    onClose: () => (editing ? openTheDevices() : setLeft(true)),
  }
  return editing ? { stage: 'editing', editing, question } : { stage: 'asking', question }
}
