/**
 * The device store: the app's working copy of every record (rules D1 to D4, D8 to D11).
 *
 * It has a core in memory, which is what the app shows, and IndexedDB behind it, which is what counts. A
 * change is a step (see `held.ts`). It is made to the core at once, so the screen has it without waiting
 * (rule D3), and then, inside one transaction, to the records as IndexedDB holds them at that moment
 * (rule D11): never to what this tab remembers. What the core shows is what IndexedDB last held, with
 * this tab's steps that are still being written made to it again. So a tab that was behind catches up with
 * every write and every read, and loses nothing of its own on the way.
 *
 * A database that fails is opened again (`work.ts`). While that does not work the store runs from memory,
 * and this tab's changes wait, in their order. They are stored as soon as the database works again (rule D8),
 * and undo nothing that another tab has changed since (rule Y12).
 */

import { fieldsOf } from '../sync/protocol'
import { type Database, OPEN_LIMIT, openDatabase, type Stored, type Writes } from './database'
import { type Connected, type DeviceStep, onRecords, readRemembered, REMOVALS, rememberedWrites, removalsIn } from './device'
import { applied, type Held, nameOf, type Step } from './held'
import { type DeviceRecord, parseDeviceRecord } from './record'
import { countWrittenDown, writeCountDown } from './removalCount'
import { createWork, type Job } from './work'

/**
 * Where the store keeps what it shows.
 * - `starting`: not loaded yet. Nothing is stored and nothing was asked of the browser.
 * - `stored`: IndexedDB is behind it. It is so too while a database that failed is being opened again.
 * - `memory`: changes are lost when the app is closed (rule D8). Either the browser offered no usable
 *   IndexedDB when the store was loaded: then it stays so for this visit. Or the database failed later,
 *   also when it was opened again: then the store tries again when the tab is shown, when another tab says
 *   that it has changed something, and with whatever is asked of the store next. Once that works and
 *   everything that waited is stored, the mode is `stored` again.
 * - `outdated`: a newer version of the app has changed the database, or waits to. This tab has stored what it
 *   could and closed the database, and cannot open it again. Changes are lost when it is closed or reloaded.
 * - `emptied`: another tab has removed an account's data from the device, and this one cannot read what is
 *   left. It has forgotten everything it held (rule A14), and the app has to be loaded anew.
 */
export type Mode = 'starting' | 'stored' | 'memory' | 'outdated' | 'emptied'

/** What a tab knows of the removals of an account's data from the device (rule A14). */
export interface Removals {
  /** How often that has happened on the device, in any tab and at any time (`removalsIn`). */
  times: number
  /** Whether it was this tab that did it the last time. */
  here: boolean
}

export interface DeviceStore {
  /** Reads what IndexedDB holds. The first screen is drawn after this (rule D2). It never fails: see `mode`. */
  load(): Promise<void>
  /** Calls `listener` whenever `records()`, `unreadable()`, `connected()`, `removals()` or `mode()` gives another answer than before. Gives back what stops that. */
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
  /**
   * How often an account's data was removed from the device, known like `connected()`. The same object until
   * that happens again. Forgetting an account is none: the device keeps what it holds (rule A17).
   */
  removals(): Removals
  mode(): Mode
  /** Whether this tab shows a change of its own that IndexedDB does not hold: it would be lost if the page were reloaded now. */
  isOnlyHere(): boolean
  /** Makes a change: at once to what is shown, and then to what IndexedDB holds. */
  change(step: Step): void
  /**
   * Carries a step out on everything IndexedDB holds at that moment, in one transaction, and gives back
   * what the step gives back once all of it is stored. Nothing of it is shown before that. It fails when
   * there is no IndexedDB behind the store, or when the step cannot be stored, also not once the database
   * was opened again. Then nothing of it is stored, now or later: such a step does not wait.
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
  /** Settles when nothing is being written or read any more: every change made so far is stored, or the store runs from memory. In the mode `stored` nothing waits then. */
  settled(): Promise<void>
  /** Lets go of the database and of the other tabs. */
  close(): void
}

/** The name of the channel on which the tabs of one browser tell each other that the store has changed (rule D4). */
const CHANNEL = 'stick-figures.store'

/**
 * What a tab says on the channel when it has removed an account's data from the device. Of any other change
 * it says nothing but that there was one. The tab that hears it can have an older version of the app than the
 * one that says it, so the channel's name, this word and what it means have to stay as they are. Whatever a
 * tab does not know it takes for a change.
 */
const REMOVED = 'removed'

/** What was read from IndexedDB: the records this version of the app can read, and the names of what it cannot. */
interface Read {
  held: Held
  unreadable: ReadonlySet<string>
}

/** What IndexedDB holds, as far as a store shows it: the records, the names of what cannot be read, the account the device is connected to, and how often an account's data was removed. */
interface Holds extends Read {
  connected: Connected | undefined
  removals: number
}

/** The name of something that is stored as a record, also when it is none that this version of the app can read. */
const nameOfStored = (value: unknown) => `${String(fieldsOf(value).kind)}/${String(fieldsOf(value).id)}`

/** What a store shows of what was read from IndexedDB. */
const holdsOf = (stored: Stored): Holds => ({ ...readRecords(stored), connected: readRemembered(stored.meta).connected, removals: removalsIn(stored.meta) })

function readRecords(stored: Stored): Read {
  const held = new Map<string, DeviceRecord>()
  const unreadable = new Set<string>()
  for (const value of stored.records) {
    const record = parseDeviceRecord(value)
    if (record.ok) held.set(nameOf(record.value), record.value)
    else unreadable.add(nameOfStored(value))
  }
  return { held, unreadable }
}

/**
 * Carries a step out on what IndexedDB holds: the one way anything gets written. What this version of the
 * app cannot read stays stored as it is, also when the step would write in its place (rule D10), unless
 * the step clears the device: then nothing stays, and that is counted. Gives what is held afterwards,
 * whether anything was written, and what the step gives back.
 */
const carriedOut =
  <T>(step: DeviceStep<T>) =>
  (stored: Stored) => {
    const read = readRecords(stored)
    const remembered = readRemembered(stored.meta)
    const before = removalsIn(stored.meta)
    const done = step({ ...read, remembered, removals: before })
    const { held, unreadable }: Read = done.clear ? { held: new Map(), unreadable: new Set() } : read
    const records = done.changes.filter(([key]) => !unreadable.has(nameOf(key)))
    const { connected } = done.remembered ?? remembered
    const meta = rememberedWrites(stored.meta, done.remembered ?? remembered)
    const after = applied(held, records)
    const clear = done.clear === true
    const removals = clear ? before + 1 : before
    if (clear) meta.push([REMOVALS, removals])
    return { writes: { clear, records, meta }, answer: { holds: { held: after, unreadable, connected, removals }, wrote: after !== read.held || meta.length > 0, clear, answer: done.answer } }
  }

/**
 * Whether IndexedDB holds what was to be written. A step that clears the device is told by its count. Of a
 * step that writes nothing there is nothing to tell it by.
 */
function isWritten({ records, meta }: Writes, stored: Stored) {
  const held = new Map(stored.records.map((value) => [nameOfStored(value), JSON.stringify(value)]))
  return (
    records.length + meta.length > 0 &&
    records.every(([key, record]) => held.get(nameOf(key)) === (record && JSON.stringify(record))) &&
    meta.every(([name, value]) => stored.meta.get(name) === value)
  )
}

/**
 * The same as `carriedOut`, for a transaction that may have to be made again because the connection was
 * lost with it. A browser says of such a transaction that nothing of it is stored. Should all of it be
 * stored nonetheless, it is not carried out on its own result: nothing is written, and whoever asked for
 * the step gets what it gave back the first time.
 */
function carriedOutOnce<T>(step: DeviceStep<T>) {
  const carry = carriedOut(step)
  let before: ReturnType<typeof carry> | undefined
  return (stored: Stored) => {
    if (before && isWritten(before.writes, stored)) return { writes: { clear: false, records: [], meta: [] }, answer: { ...before.answer, holds: holdsOf(stored) } }
    before = carry(stored)
    return before
  }
}

/** What a tab knew of the device when the user changed something: the account it was connected to, and how often an account's data had been removed from it. */
interface Under {
  account: string | undefined
  removals: number
}

/** A change that this tab has made and IndexedDB has not confirmed yet. */
interface Made {
  step: Step
  /** What the tab showed when the user made it. */
  shownThen: Held
  /** It had to wait: the work was given up before it was stored, or before one that it comes after. */
  waited: boolean
}

/** The step that a change is at this moment. One that had to wait is told what it was made on (rule Y12). */
const asMade =
  (made: Made): Step =>
  (held, unreadable) =>
    made.step(held, unreadable, made.waited ? made.shownThen : undefined)

/**
 * A change of the user's as a step on the device, made while the device was as `under` says. If it was
 * connected to an account, the change is that account's: when the account's data was removed from the device
 * before the change could be stored, the change has gone with it (rule A14). Otherwise it would be left for
 * whoever signs in next. When the device has only forgotten the account, everything stays, and so does the
 * change (rule A17).
 */
const changeUnder =
  ({ account, removals }: Under, step: Step): DeviceStep<void> =>
  (device) => {
    const removed = device.removals > removals && device.remembered.connected?.account !== account
    return account !== undefined && removed ? { changes: [], answer: undefined } : onRecords(step)(device)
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

/** Those who want to be told of something each time it happens. */
function createListeners() {
  const listeners = new Set<() => void>()
  return {
    /** Tells `listener` from now on. Gives back what stops that. */
    add(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    tell() {
      for (const listener of [...listeners]) listener()
    },
  }
}

/**
 * What a store shows: the records IndexedDB last held, with this tab's steps that are not confirmed yet
 * made to them again, and the account and the count of removals IndexedDB last named. Whoever listens is told
 * only when one of them, or the mode, is not what it was.
 */
function createShown() {
  let mode: Mode = 'starting'
  /** What IndexedDB held when this tab last looked. */
  let committed: Held = new Map()
  /** This tab's steps that IndexedDB has not confirmed yet, oldest first. */
  let pending: Made[] = []
  /** Whether something in `committed` is this tab's own and is in no IndexedDB. */
  let onlyHere = false
  /** `committed` with `pending` made to it. */
  let showing: Held = committed
  /** The account IndexedDB named when this tab last looked. Only a step that is stored changes it, so there is nothing to show ahead. */
  let account: Connected | undefined
  /** The names of what this version of the app could not read when this tab last looked. */
  let unread: ReadonlySet<string> = new Set()
  /** The removals of an account's data that this tab knows of. */
  let removed: Removals = { times: 0, here: false }
  const listeners = createListeners()

  /** Shows what there is to show now, in the mode `next`, with the account `connected`, which may be none, with the names of what is `unreadable`, and with the `removals`. */
  function show(next: Mode, { connected, unreadable, removals }: Pick<Holds, 'connected' | 'unreadable'> & { removals: Removals } = { connected: account, unreadable: unread, removals: removed }) {
    const names = sameNames(unread, unreadable)
    const records = shared(
      showing,
      pending.reduce((held, made) => applied(held, asMade(made)(held, names)), committed),
    )
    const named = sameAccount(account, connected)
    if (records === showing && next === mode && named === account && names === unread && removals === removed) return
    showing = records
    mode = next
    account = named
    unread = names
    removed = removals
    listeners.tell()
  }

  return {
    subscribe: listeners.add,
    records: () => showing,
    unreadable: () => unread,
    connected: () => account,
    removals: () => removed,
    mode: () => mode,
    isOnlyHere: () => onlyHere || pending.length > 0,
    /** This tab makes a step. It is shown at once and waits to be confirmed. Gives back what to confirm it with. */
    make(step: Step): Made {
      const made = { step, shownThen: showing, waited: pending.some(({ waited }) => waited) }
      pending = [...pending, made]
      show(mode)
      return made
    },
    /**
     * IndexedDB holds this now. `confirmed` is the step of this tab's that is part of it, if one is, and
     * `here` says that this tab has just removed an account's data. Once no step waits any more, everything
     * that is shown is stored.
     */
    take({ held, removals, ...holds }: Holds, confirmed?: Made, here = false) {
      committed = held
      pending = pending.filter((made) => made !== confirmed)
      show(pending.length === 0 ? 'stored' : mode, { ...holds, removals: removals === removed.times ? removed : { times: removals, here } })
    },
    /** IndexedDB fails, or there is none. What waits to be confirmed goes on waiting. */
    fail() {
      for (const made of pending) made.waited = true
      show('memory')
    },
    /** There is no IndexedDB, or none any more, that could confirm anything: what is shown is all there is. */
    settleForThis(next: Mode = mode) {
      committed = showing
      onlyHere ||= pending.length > 0
      pending = []
      show(next)
    },
    /** Nothing is held any more, and nothing waits to be confirmed: an account's data was removed, and whoever counts that is told. */
    forget() {
      committed = new Map()
      onlyHere = false
      pending = []
      show('emptied', { connected: undefined, unreadable: new Set(), removals: { times: removed.times + 1, here: false } })
    },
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
 * it has changed the store (rule D4), and when this tab is shown again after it was hidden, or after the
 * browser had put the whole page aside (rule D11). What the others said meanwhile it may never have heard.
 * `removed` is called instead when the change was that an account's data went from the device (rule A14).
 */
function createTabs({ changed, removed }: { changed: () => void; removed: () => void }) {
  let channel: BroadcastChannel | undefined
  const whenVisible = () => {
    if (document.visibilityState === 'visible') changed()
  }
  const whenRestored = ({ persisted }: PageTransitionEvent) => {
    if (persisted) changed()
  }
  return {
    /** Hears the other tabs from now on. A second time changes nothing. */
    listen() {
      if (channel) return
      // A browser without the channel still has a store: its tabs catch up when they are shown again.
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CHANNEL)
        channel.onmessage = ({ data }) => (data === REMOVED ? removed() : changed())
      }
      document.addEventListener('visibilitychange', whenVisible)
      window.addEventListener('pageshow', whenRestored)
    },
    /** Tells the other tabs that this one has changed the store, and whether it has removed an account's data. */
    tell: (removal: boolean) => channel?.postMessage(removal ? REMOVED : null),
    close() {
      document.removeEventListener('visibilitychange', whenVisible)
      window.removeEventListener('pageshow', whenRestored)
      channel?.close()
      channel = undefined
    },
  }
}

/** Reads what IndexedDB holds and hands it to `then`, or calls `dropped` when it cannot be read. */
const reading = (then: (holds: Holds) => void, dropped = () => {}): Job => ({
  async with(database) {
    const holds = holdsOf(await database.read())
    return () => then(holds)
  },
  dropped,
})

/**
 * A device store. `openLimit` is how long, in ms, it waits for the browser to open IndexedDB before it
 * runs from memory (rule D8): the app's own store waits `OPEN_LIMIT`.
 */
export function createDeviceStore(openLimit: number = OPEN_LIMIT): DeviceStore {
  const shown = createShown()
  const work = createWork(() => openDatabase(openLimit, letNewer), shown.fail)
  /** The removals that were written down when this tab began. It has shown nothing that went with one of them. */
  const removedBefore = countWrittenDown()
  /** Whoever can read what is left shows that. Whoever cannot would go on showing what is gone, so `otherwise` says what to do then. */
  const readOr = (otherwise: () => void) => (behind ? work.add(reading(take, otherwise)) : otherwise())
  const tabs = createTabs({
    // The word of a removal can have been missed: that there was one is written down where this tab can still read it.
    changed: () =>
      readOr(() => {
        if (countWrittenDown() > Math.max(removedBefore, shown.removals().times)) forget()
      }),
    removed: () => readOr(forget),
  })
  /**
   * Whether there is a database behind the store, also while it fails. There is none before the store is
   * loaded, when it could not be loaded, once it is closed, and once a newer version of the app has it.
   */
  let behind = false
  let closed = false

  /** Shows what IndexedDB holds now (`shown.take`), and keeps the count that is written down beside it up with it. */
  function take(holds: Holds, confirmed?: Made, here?: boolean) {
    writeCountDown(holds.removals)
    shown.take(holds, confirmed, here)
  }

  async function load() {
    const loaded = (holds: Holds) => {
      // Before anybody hears of it: whoever does can ask for something at once.
      behind = !closed
      if (behind) tabs.listen()
      take(holds)
    }
    work.add(reading(loaded))
    await work.settled()
  }

  function close() {
    closed = true
    behind = false
    tabs.close()
    work.close(() => {})
  }

  /**
   * Lets a newer version of the app have the database, once everything that was changed in this tab until then
   * is stored (rule D8). The tab goes on hearing the others: it is told that way that an account's data was
   * removed, which it can no longer see for itself.
   */
  function letNewer() {
    work.close(() => {
      if (closed) return
      // One that is outdated from its start does not hear them yet.
      tabs.listen()
      behind = false
      shown.settleForThis('outdated')
    })
  }

  /** Forgets everything that is held of the device, also what waits to be stored: it went with the account's data (rule A14). */
  function forget() {
    close()
    shown.forget()
  }

  /**
   * What carries a step out on what a database holds. Once it is stored, the store shows what IndexedDB
   * holds then, `confirmed` being the step of this tab's that is part of it, the other tabs are told, and
   * `follows` gets what the step gives back.
   */
  function carrying<T>(step: DeviceStep<T>, follows: (answer: T) => void, confirmed?: Made) {
    const carry = carriedOutOnce(step)
    return async (database: Database) => {
      const { holds, wrote, clear, answer } = await database.transact(carry)
      return () => {
        take(holds, confirmed, clear)
        if (wrote || confirmed) tabs.tell(clear)
        follows(answer)
      }
    }
  }

  /** Who is told after each change of this tab's that is stored. */
  const whenStored = createListeners()

  function change(step: Step) {
    const made = shown.make(step)
    // Whether it could be stored shows in the store's mode: whoever made the change does not wait for it.
    if (behind) work.add({ with: carrying(changeUnder({ account: shown.connected()?.account, removals: shown.removals().times }, asMade(made)), whenStored.tell, made) })
    else shown.settleForThis()
  }

  function carryOut<T>(step: DeviceStep<T>): Promise<T> {
    if (!behind) return Promise.reject(new Error('The device store has no IndexedDB behind it'))
    return new Promise((resolve, reject) => work.add({ with: carrying(step, resolve), dropped: reject }))
  }

  return {
    load,
    subscribe: shown.subscribe,
    records: shown.records,
    unreadable: shown.unreadable,
    connected: shown.connected,
    removals: shown.removals,
    mode: shown.mode,
    isOnlyHere: shown.isOnlyHere,
    change,
    carryOut,
    whenChanged: whenStored.add,
    saved: createKeeper(),
    settled: work.settled,
    close,
  }
}

let app = createDeviceStore()

/** The app's device store. There is one for the whole app. */
export const deviceStore = (): DeviceStore => app

/** Puts another store in the app's place, and closes the one that was there. A test starts on a store of its own this way. */
export function replaceDeviceStore(store: DeviceStore) {
  app.close()
  app = store
}
