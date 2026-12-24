/**
 * The device's IndexedDB database: one database with two object stores (rule D1).
 *
 * - `records` holds a `DeviceRecord` each, keyed by its kind and its id.
 * - `meta` holds what the device remembers beside its records, each under a name: `arrival`, the counter
 *   that records get their arrival numbers from, and what `device.ts` keeps there for sync.
 *
 * Nothing here knows what a record means. It hands over what is stored as it is stored, and writes what
 * it is told to, in one transaction.
 */

import { openIndexedDB } from '../lib/openIndexedDB'
import type { DeviceRecord, RecordKey } from './record'

const NAME = 'stick-figures'
const VERSION = 1
const RECORDS = 'records'
const META = 'meta'

/** The name under which `meta` keeps the device's counter of arrivals. */
export const ARRIVAL = 'arrival'

/** Everything the database holds, as it holds it: nothing of it is parsed yet. */
export interface Stored {
  /** The stored records, in the order of their keys: by kind, then by id. */
  records: unknown[]
  meta: ReadonlyMap<string, unknown>
}

/** What a transaction is to write. */
export interface Writes {
  /** Whether every stored record is removed first, whatever it is: also what no version of the app can read. */
  clear: boolean
  /** For each key the record to hold from now on, or undefined for none. */
  records: Array<[key: RecordKey, record: DeviceRecord | undefined]>
  /** For each name what `meta` is to hold under it from now on, or undefined for nothing. */
  meta: Array<[name: string, value: unknown]>
}

export interface Database {
  /** Everything that is stored at this moment. */
  read(): Promise<Stored>
  /**
   * One transaction that reads and writes: `decide` is handed everything that is stored at that moment and
   * says what to write. Its answer is given back once all of it is stored. Nothing is stored when it fails.
   */
  transact<T>(decide: (stored: Stored) => { writes: Writes; answer: T }): Promise<T>
  close(): void
}

const keyOf = ({ kind, id }: RecordKey): IDBValidKey => [kind, id]

/** Reads everything in both stores, and hands it to `then` while the transaction is still open. */
function everything(transaction: IDBTransaction, then: (stored: Stored) => void) {
  const records = transaction.objectStore(RECORDS).getAll()
  const names = transaction.objectStore(META).getAllKeys()
  const values = transaction.objectStore(META).getAll()
  // The last of the three requests: when it has its result, the two before it have theirs.
  values.onsuccess = () => then({ records: records.result, meta: new Map(names.result.map((name, i) => [String(name), values.result[i]])) })
}

function write(transaction: IDBTransaction, writes: Writes) {
  const records = transaction.objectStore(RECORDS)
  if (writes.clear) records.clear()
  for (const [key, record] of writes.records) {
    if (record) records.put(record)
    else records.delete(keyOf(key))
  }
  const meta = transaction.objectStore(META)
  for (const [name, value] of writes.meta) {
    if (value === undefined) meta.delete(name)
    else meta.put(value, name)
  }
}

function over(db: IDBDatabase): Database {
  return {
    read: () =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction([RECORDS, META], 'readonly')
        transaction.onabort = () => reject(transaction.error)
        everything(transaction, (stored) => (transaction.oncomplete = () => resolve(stored)))
      }),
    transact: (decide) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction([RECORDS, META], 'readwrite')
        transaction.onabort = () => reject(transaction.error)
        everything(transaction, (stored) => {
          try {
            const { writes, answer } = decide(stored)
            write(transaction, writes)
            transaction.oncomplete = () => resolve(answer)
          } catch (error) {
            // What cannot be decided or cannot be stored is not stored in part.
            reject(error)
            transaction.abort()
          }
        })
      }),
    close: () => db.close(),
  }
}

/** Opens the device's database (see `openIndexedDB`). */
export const openDatabase = async (limit: number, whenNewer: () => void): Promise<Database> =>
  over(
    await openIndexedDB({
      name: NAME,
      version: VERSION,
      create: (db) => {
        db.createObjectStore(RECORDS, { keyPath: ['kind', 'id'] })
        db.createObjectStore(META).put(0, ARRIVAL)
      },
      limit,
      whenNewer,
    }),
  )
