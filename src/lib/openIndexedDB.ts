/** How long the browser has to answer when a database is opened, in ms (rule D8). */
export const OPEN_LIMIT = 3000

interface Opening {
  name: string
  version: number
  /** Makes the object stores of a database that is not there yet. */
  create: (db: IDBDatabase) => void
  limit: number
  whenNewer: () => void
}

/**
 * Opens an IndexedDB database, and makes it when it is not there. It fails when the browser offers no
 * usable IndexedDB. A browser that has not answered after `limit` ms counts as offering none: there are
 * browsers whose open never answers, and the app must not wait for them (rule D8). An answer that comes
 * after that is ignored, and the database it opened is closed.
 *
 * `whenNewer` is called when a newer version of the app, in another tab, needs to change the database. It
 * waits, and its user with it, until this connection is closed too. It is also called when that has
 * happened already: then this version of the app can open the database no more, and opening it fails.
 */
export function openIndexedDB({ name, version, create, limit, whenNewer }: Opening): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version)
    let waiting = true
    const givingUp = setTimeout(() => {
      waiting = false
      reject(new Error(`IndexedDB did not answer within ${limit} ms`))
    }, limit)
    request.onupgradeneeded = () => create(request.result)
    request.onsuccess = () => {
      clearTimeout(givingUp)
      if (!waiting) return request.result.close()
      request.result.onversionchange = whenNewer
      resolve(request.result)
    }
    request.onerror = () => {
      clearTimeout(givingUp)
      if (waiting && request.error?.name === 'VersionError') whenNewer()
      reject(request.error)
    }
  })
}
