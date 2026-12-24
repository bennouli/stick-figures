import type { SampleData, SoundSet } from '@/sounds/model'
import { type Make, type SoundSetStore, soundSetStore } from '@/sounds/store/soundSetStore'
import { drumSound, soundSet } from './sounds'

// Sound sets as an import hands them to the store, and what the browser holds of them.

/** A set with a kick of two takes and a snare: `kick-1-1`, `kick-1-2` and `snare-1-1`. It has no id before it is kept. */
export function importedSet(name: string): Omit<SoundSet, 'id'> {
  const { drums } = soundSet({ kick: drumSound('kick', [[127, 1, 0.9]]), snare: drumSound('snare', [[127, 1]]) })
  return { name, licence: 'Free to use', drums }
}

export type Sample = [key: string, data: SampleData]

export const pcm = (...values: number[]): Extract<SampleData, { kind: 'pcm16' }> => ({ kind: 'pcm16', rate: 44100, channels: 1, samples: Int16Array.from(values) })

/** The samples of `importedSet`, each with content of its own. */
export const itsSamples = (): Sample[] => [
  ['kick-1-1', pcm(1, -1, 32767)],
  ['kick-1-2', pcm(2, -2, -32768)],
  ['snare-1-1', pcm(3, -3)],
]

/** Makes `importedSet` as an import does, from these samples. */
export const making =
  (name: string, samples: Iterable<Sample> | AsyncIterable<Sample> = itsSamples()): Make =>
  async (keep) => {
    for await (const sample of samples) await keep(...sample)
    return importedSet(name)
  }

/** Has the app's sound sets, or another tab's, keep a set. Gives it with its id. */
export async function imported(name: string, tab: SoundSetStore = soundSetStore()): Promise<SoundSet> {
  const added = await tab.add(making(name))
  if (added.ended === 'no-room') throw new Error('No room for a test')
  return added.set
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
