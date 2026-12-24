/** What the app needs of the browser's Web Locks: `run` is carried out once nobody else holds the lock `name`, which is given back when it settles. */
export interface Locks {
  request<T>(name: string, run: () => Promise<T>): Promise<T>
}

/** Locks that hold among those who share them, which in a browser without Web Locks is one tab. */
export function tabLocks(): Locks {
  const last = new Map<string, Promise<unknown>>()
  return {
    request(name, run) {
      const held = (last.get(name) ?? Promise.resolve()).then(run)
      // Whoever comes next waits until this one has settled, however it settles.
      last.set(
        name,
        held.catch(() => {}),
      )
      return held
    },
  }
}

/** The browser's own Web Locks, when it has them. */
export const browsersLocks = (): Locks | undefined => ('locks' in navigator ? { request: (name, run) => navigator.locks.request(name, run) } : undefined)
