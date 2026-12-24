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

/** What is shown: a document, or why there is none. The words are those of `SwapEditing`. */
type Shown<T> = Editing<T> | 'asking' | 'left' | 'nothing'

/** The account's version of a swap as the editor shows it. null: the account has none. */
const accountsOf = <C, T>({ account }: Swap<C>, from: (content: C) => T): T | null => account && from(account.content)

/** This device's version of a swap, as unsaved changes on top of the account's (rules W6 and W9). */
const devicesOf = <C, T>(swap: Swap<C>, from: (content: C) => T) => ({ initial: from(swap.device.content), onTopOf: { saved: accountsOf(swap, from) } })

/** What an editor shows as it opens. A swap that is not asked about was answered for on the way here, with `answer`. */
function opening<K extends SwapKind, T>({ swap, asked }: { swap?: Swap<Contents[K]>; asked?: Swap<Contents[K]> }, { open, from, answer }: Options<K, T>): Shown<T> {
  if (asked) return 'asking'
  if (swap && answer?.open === 'devices') return { ...devicesOf(swap, from), round: 0 }
  const initial = open()
  return initial ? { initial, round: 0 } : 'nothing'
}

/** What is shown after “Open the account’s”: that version, in an editor that starts anew. With none, the editor is left. */
function withTheAccounts<C, T>(before: Editing<T> | undefined, swap: Swap<C>, from: (content: C) => T): Shown<T> {
  const theirs = accountsOf(swap, from)
  return theirs ? { initial: theirs, round: before ? before.round + 1 : 0 } : 'left'
}

/** What is shown after “Open this device’s”: that version, or what an open editor shows already, on top of the account's version from now on. */
const withTheDevices = <C, T>(before: Editing<T> | undefined, swap: Swap<C>, from: (content: C) => T): Editing<T> =>
  before ? { ...before, onTopOf: { saved: accountsOf(swap, from) } } : { ...devicesOf(swap, from), round: 0 }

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
export function useSwapEditing<K extends SwapKind, T>(kind: K, id: string, options: Options<K, T>): SwapEditing<K, T> {
  const { from, remember, onAnswer } = options
  const { swap, asked, discard } = useSwapQuestion(kind, id, options.answer)
  // Decided once, when the editor opens, and after that by the answers alone.
  const [shown, setShown] = useState(() => opening({ swap, asked }, options))

  if (shown === 'left' || shown === 'nothing') return { stage: shown }
  const editing = shown === 'asking' ? undefined : shown
  // A question that went away unanswered, because the swap ended elsewhere, leaves like one that was closed.
  if (!asked) return editing ? { stage: 'editing', editing } : { stage: 'left' }

  const answered = (chosen: SwapAnswer['open'], next: Shown<T>) => {
    setShown(next)
    remember(openedNow({ kind, id }))
    onAnswer({ device: asked.device, open: chosen })
  }
  const openTheAccounts = () => answered('accounts', withTheAccounts(editing, asked, from))
  const openTheDevices = () => answered('devices', withTheDevices(editing, asked, from))
  const question: Question<K> = {
    swap: asked,
    onOpenAccounts: openTheAccounts,
    onOpenDevices: openTheDevices,
    onDiscard: () => {
      discard()
      openTheAccounts()
    },
    onClose: editing ? openTheDevices : () => setShown('left'),
  }
  return editing ? { stage: 'editing', editing, question } : { stage: 'asking', question }
}
