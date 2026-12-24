import type { SoundSet } from '@/sounds/model'
import type { Pcm16 } from '@/sounds/store/database'
import { type SoundSetStore, soundSetStore } from '@/sounds/store/soundSetStore'
import { drumSound, soundSet } from './sounds'

// Sound sets as an import hands them to the store, and what the browser holds of them.

/** A set with a kick of two takes and a snare: `kick-1-1`, `kick-1-2` and `snare-1-1`. */
export const importedSet = (id: string, name = id): SoundSet => ({ ...soundSet({ kick: drumSound('kick', [[127, 1, 0.9]]), snare: drumSound('snare', [[127, 1]]) }), id, name, licence: 'Free to use' })

export const pcm = (...values: number[]): Pcm16 => ({ kind: 'pcm16', rate: 44100, channels: 1, samples: Int16Array.from(values) })

/** The samples of `importedSet`, each with content of its own. */
export const itsSamples = (): Array<[key: string, data: Pcm16]> => [
  ['kick-1-1', pcm(1, -1, 32767)],
  ['kick-1-2', pcm(2, -2, -32768)],
  ['snare-1-1', pcm(3, -3)],
]

/** Has the app's sound sets, or another tab's, keep a set. */
export const imported = async (id: string, tab: SoundSetStore = soundSetStore()) => {
  const set = importedSet(id)
  await tab.add(set, itsSamples())
  return set
}

/** The keys in one of the two object stores of the sound sets' database, which is there once a set was added. */
export const keysIn = (store: 'sets' | 'samples') =>
  inSounds(store, 'readonly', (from) => from.getAllKeys()) as Promise<Array<string | [id: string, key: string]>>

/** Puts a sample under the id of a set that is not there, as an import does that is cut off. */
export const leaveSample = (id: string, key: string) => inSounds('samples', 'readwrite', (into) => into.put({}, [id, key]))

const inSounds = <T>(store: 'sets' | 'samples', mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    const opening = indexedDB.open('stick-figures.sounds')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const transaction = opening.result.transaction(store, mode)
      const request = ask(transaction.objectStore(store))
      transaction.onabort = () => reject(transaction.error)
      transaction.oncomplete = () => {
        opening.result.close()
        resolve(request.result)
      }
    }
  })
