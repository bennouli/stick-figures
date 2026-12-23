/**
 * The device store: the app's working copy of every record (rules D1 to D4, D8 to D11).
 *
 * It has a core in memory, which is what the app shows, and IndexedDB behind it, which is what counts. A
 * change is a step (see `held.ts`). It is made to the core at once, so the screen has it without waiting
 * (rule D3), and then, inside one transaction, to the records as IndexedDB holds them at that moment
 * (rule D11): never to what this tab remembers. What the core shows is what IndexedDB last held, with
 * this tab's steps that are still being written made to it again. So a tab that was behind catches up with
 * every write and every read, and loses nothing of its own on the way.
 */

import { type Database, OPEN_LIMIT, openDatabase, type Stored } from './database'
import { type Connected, type DeviceStep, onRecords, readRemembered, rememberedWrites } from './device'
import { applied, type Held, nameOf, type Step } from './held'
import { type DeviceRecord, fieldsOf, parseDeviceRecord } from './record'

/**
 * Where the store keeps what it shows.
 * - `starting`: not loaded yet. Nothing is stored and nothing was asked of the browser.
 * - `stored`: IndexedDB is behind it.
 * - `memory`: the browser offers no usable IndexedDB, so changes are lost when the app is closed (rule D8).
 */
export type Mode = 'starting' | 'stored' | 'memory'

export interface DeviceStore {
  /** Reads what IndexedDB holds. The first screen is drawn after this (rule D2). It never fails: see `mode`. */
  load(): Promise<void>
  /** Calls `listener` whenever `records()`, `unreadable()`, `connected()` or `mode()` gives another answer than before. Gives back what stops that. */
  subscribe(listener: () => void): () => void
  /** The records as the app shows them. The same object until something changes. */
  records(): Held
  /**
   * The names (`nameOf`) of stored records that this version of the app cannot read, as IndexedDB held them
   * when this tab last looked. They are not among `records()`, and nothing is stored in their place (rule
   * D10), so nothing may be made under such a name. The same object until one is added or goes.
   */
  unreadable(): ReadonlySet<string>
  /**
   * The account the device is connected to, with what the device knows of its session, as IndexedDB held
   * it when this tab last looked: at the start, after each of its own steps, and whenever another tab
   * says that it changed something. The same object until something of it changes. Nothing: no account.
   */
  connected(): Connected | undefined
  mode(): Mode
  /** Makes a change: at once to what is shown, and then to what IndexedDB holds. */
  change(step: Step): void
  /**
   * Carries a step out on everything IndexedDB holds at that moment, in one transaction, and gives back
   * what the step gives back once all of it is stored. Nothing of it is shown before that. It fails when
   * there is no IndexedDB behind the store, or when the step cannot be stored: a store that runs from
   * memory takes no such step.
   */
  carryOut<T>(step: DeviceStep<T>): Promise<T>
  /**
   * Calls `listener` after each change that this tab made with `change`, once it is stored: then a sync run
   * finds it (rule Y1). Not for another tab's change, which that tab tells of itself, and not for a step
   * that was carried out. Gives back what stops that.
   */
  whenChanged(listener: () => void): () => void
  /** Says that the user has saved something of their own. After the first time the browser is asked to keep the data (rule D9). */
  saved(): void
  /** Settles when nothing is being written or read any more: every change made so far is stored, or the store runs from memory. */
  settled(): Promise<void>
  /** Lets go of the database and of the other tabs. */
  close(): void
}

/** The name of the channel on which the tabs of one browser tell each other that the store has changed (rule D4). */
const CHANNEL = 'stick-figures.store'

/** What was read from IndexedDB: the records this version of the app can read, and the names of what it cannot. */
interface Read {
  held: Held
  unreadable: ReadonlySet<string>
}

/** What IndexedDB holds, as far as a store shows it: the records, the names of what cannot be read, and the account the device is connected to. */
interface Holds extends Read {
  connected: Connected | undefined
}

/** What a store shows of what was read from IndexedDB. */
const holdsOf = (stored: Stored): Holds => ({ ...readRecords(stored), connected: readRemembered(stored.meta).connected })

function readRecords(stored: Stored): Read {
  const held = new Map<string, DeviceRecord>()
  const unreadable = new Set<string>()
  for (const value of stored.records) {
    const record = parseDeviceRecord(value)
    if (record.ok) held.set(nameOf(record.value), record.value)
    else unreadable.add(`${String(fieldsOf(value).kind)}/${String(fieldsOf(value).id)}`)
  }
  return { held, unreadable }
}

/**
 * Carries a step out on what IndexedDB holds: the one way anything gets written. What this version of the
 * app cannot read stays stored as it is, also when the step would write in its place (rule D10), unless
 * the step clears the device: then nothing stays. Gives the records as they are held afterwards, whether
 * anything was written, and what the step gives back.
 */
const carriedOut =
  <T>(step: DeviceStep<T>) =>
  (stored: Stored) => {
    const read = readRecords(stored)
    const remembered = readRemembered(stored.meta)
    const done = step({ ...read, remembered })
    const { held, unreadable }: Read = done.clear ? { held: new Map(), unreadable: new Set() } : read
    const records = done.changes.filter(([key]) => !unreadable.has(nameOf(key)))
    const { connected } = done.remembered ?? remembered
    const meta = rememberedWrites(stored.meta, done.remembered ?? remembered)
    const after = applied(held, records)
    return { writes: { clear: done.clear === true, records, meta }, answer: { holds: { held: after, unreadable, connected }, wrote: after !== read.held || meta.length > 0, answer: done.answer } }
  }

const texts = new WeakMap<DeviceRecord, string>()
/** A record as text, made once for each record. */
function textOf(record: DeviceRecord) {
  if (!texts.has(record)) texts.set(record, JSON.stringify(record))
  return texts.get(record)
}

/**
 * `after`, with every record that `before` has too taken from `before`, and `before` itself when nothing
 * differs. A record that did not change stays the same object, so what shows it is not drawn again.
 */
function shared(before: Held, after: Held): Held {
  let same = before.size === after.size
  const next = new Map<string, DeviceRecord>()
  for (const [name, record] of after) {
    const known = before.get(name)
    const kept = known && (known === record || textOf(known) === textOf(record)) ? known : record
    same &&= kept === known
    next.set(name, kept)
  }
  return same ? before : next
}

/** `after`, or `before` when nothing of it differs: an account that did not change stays the same object. */
const sameAccount = (before: Connected | undefined, after: Connected | undefined) => (JSON.stringify(before) === JSON.stringify(after) ? before : after)

/** `after`, or `before` when it holds the same names. */
const sameNames = (before: ReadonlySet<string>, after: ReadonlySet<string>) => (before.size === after.size && [...after].every((name) => before.has(name)) ? before : after)

/**
 * What a store shows: the records IndexedDB last held, with this tab's steps that are not confirmed yet
 * made to them again, and the account IndexedDB last named. Whoever listens is told only when one of
 * them, or the mode, is not what it was.
 */
function createShown() {
  let mode: Mode = 'starting'
  /** What IndexedDB held when this tab last looked. */
  let committed: Held = new Map()
  /** This tab's steps that IndexedDB has not confirmed yet, oldest first. */
  let pending: Array<{ step: Step }> = []
  /** `committed` with `pending` made to it. */
  let showing: Held = committed
  /** The account IndexedDB named when this tab last looked. Only a step that is stored changes it, so there is nothing to show ahead. */
  let account: Connected | undefined
  /** The names of what this version of the app could not read when this tab last looked. */
  let unread: ReadonlySet<string> = new Set()
  const listeners = new Set<() => void>()

  /** Shows what there is to show now, in the mode `next`, with the account `connected`, which may be none, and with the names of what is `unreadable`. */
  function show(next: Mode, { connected, unreadable }: Pick<Holds, 'connected' | 'unreadable'> = { connected: account, unreadable: unread }) {
    const records = shared(
      showing,
      pending.reduce((held, { step }) => applied(held, step(held)), committed),
    )
    const named = sameAccount(account, connected)
    const names = sameNames(unread, unreadable)
    if (records === showing && next === mode && named === account && names === unread) return
    showing = records
    mode = next
    account = named
    unread = names
    for (const listener of [...listeners]) listener()
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    records: () => showing,
    unreadable: () => unread,
    connected: () => account,
    mode: () => mode,
    /** This tab makes a step. It is shown at once and waits to be confirmed. Gives back what to confirm it with. */
    make(step: Step) {
      const made = { step }
      pending = [...pending, made]
      show(mode)
      return made
    },
    /** IndexedDB holds this now. `confirmed` is the step of this tab's that is part of it, if one is. */
    take(holds: Holds, confirmed?: { step: Step }) {
      committed = holds.held
      pending = pending.filter((made) => made !== confirmed)
      show(mode, holds)
    },
    /** Goes on in the mode `next` from what IndexedDB holds, or from what is shown: no step waits to be confirmed any more. */
    rest(next: Mode, holds: Holds = { held: showing, unreadable: unread, connected: account }) {
      committed = holds.held
      pending = []
      show(next, holds)
    },
  }
}

/** Counts what a store is busy with, so that somebody can wait until it is done with all of it. */
function createWork() {
  let busy = 0
  const waiting: Array<() => void> = []
  return {
    /** Counts `work` as going on until it is done. */
    during(work: Promise<void>) {
      busy++
      void work.finally(() => {
        busy--
        if (busy === 0) for (const resolve of waiting.splice(0)) resolve()
      })
    },
    settled: () => (busy === 0 ? Promise.resolve() : new Promise<void>((resolve) => waiting.push(resolve))),
  }
}

/** Asks the browser to keep the app's data, the first time it is called and never again (rule D9). */
function createKeeper() {
  let asked = false
  return () => {
    if (asked) return
    asked = true
    // The answer is ignored, and so is a browser that cannot be asked.
    void navigator.storage?.persist?.().catch(() => {})
  }
}

/**
 * The other tabs of this browser, and this tab's own sleep. `changed` is called when another tab says that
 * it has changed the store (rule D4), and when this tab is shown again after it was hidden (rule D11).
 */
function createTabs(changed: () => void) {
  let channel: BroadcastChannel | undefined
  const whenVisible = () => {
    if (document.visibilityState === 'visible') changed()
  }
  return {
    listen() {
      // A browser without the channel still has a store: its tabs catch up when they are shown again.
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CHANNEL)
        channel.onmessage = changed
      }
      document.addEventListener('visibilitychange', whenVisible)
    },
    /** Tells the other tabs that this one has changed the store. */
    tell: () => channel?.postMessage(null),
    close() {
      document.removeEventListener('visibilitychange', whenVisible)
      channel?.close()
      channel = undefined
    },
  }
}

/**
 * A device store. `openLimit` is how long, in ms, it waits for the browser to open IndexedDB before it
 * runs from memory (rule D8): the app's own store waits `OPEN_LIMIT`.
 */
export function createDeviceStore(openLimit: number = OPEN_LIMIT): DeviceStore {
  const shown = createShown()
  const work = createWork()
  const tabs = createTabs(readAgain)
  let database: Database | undefined

  function close() {
    tabs.close()
    database?.close()
    database = undefined
  }

  /** From now on the store runs from memory: what is shown stays, and nothing is written any more. */
  function runFromMemory() {
    close()
    shown.rest('memory')
  }

  /** Takes over what IndexedDB holds, unless the store has let go of that database since it was asked. */
  const takeOver = (from: Database, holds: Holds, confirmed?: { step: Step }) => {
    if (database === from) shown.take(holds, confirmed)
  }

  /** Reads the store again: another tab has changed it, or this one was asleep. */
  function readAgain() {
    const from = database
    if (from) work.during(from.read().then((stored) => takeOver(from, holdsOf(stored)), runFromMemory))
  }

  async function load() {
    try {
      database = await openDatabase(openLimit)
      const holds = holdsOf(await database.read())
      tabs.listen()
      shown.rest('stored', holds)
    } catch {
      runFromMemory()
    }
  }

  /**
   * Carries a step out on what `into` holds. Once it is stored, the store shows what IndexedDB holds then,
   * `confirmed` being the step of this tab's that is part of it, and the other tabs are told. A store whose
   * step cannot be stored runs from memory from then on.
   */
  function carried<T>(into: Database, step: DeviceStep<T>, confirmed?: { step: Step }): Promise<T> {
    const stored = into.transact(carriedOut(step)).then(({ holds, wrote, answer }) => {
      takeOver(into, holds, confirmed)
      if (wrote || confirmed) tabs.tell()
      return answer
    })
    work.during(stored.then(() => {}, runFromMemory))
    return stored
  }

  /** Who is told after each change of this tab's that is stored. */
  const whenStored = new Set<() => void>()

  function change(step: Step) {
    const made = shown.make(step)
    const into = database
    if (!into) return shown.rest(shown.mode())
    // Whether it could be stored shows in the store's mode: whoever made the change does not wait for it.
    void carried(into, onRecords(step), made).then(
      () => {
        for (const listener of [...whenStored]) listener()
      },
      () => {},
    )
  }

  function whenChanged(listener: () => void) {
    whenStored.add(listener)
    return () => void whenStored.delete(listener)
  }

  function carryOut<T>(step: DeviceStep<T>): Promise<T> {
    return database ? carried(database, step) : Promise.reject(new Error('The device store has no IndexedDB behind it'))
  }

  return { load, subscribe: shown.subscribe, records: shown.records, unreadable: shown.unreadable, connected: shown.connected, mode: shown.mode, change, carryOut, whenChanged, saved: createKeeper(), settled: work.settled, close }
}

let app = createDeviceStore()

/** The app's device store. There is one for the whole app. */
export const deviceStore = (): DeviceStore => app

/** Puts another store in the app's place, and closes the one that was there. A test starts on a store of its own this way. */
export function replaceDeviceStore(store: DeviceStore) {
  app.close()
  app = store
}
