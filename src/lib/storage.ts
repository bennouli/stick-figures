// What the app's stores share in how they use the browser's storage. Each store keeps one list under one key.

/** The list stored under `key`, or an empty one when nothing is stored there or what is stored is no list. */
export function storedList<T>(key: string): T[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(stored) ? (stored as T[]) : []
  } catch {
    return []
  }
}

/**
 * Calls `changed` when another tab has changed what is stored under one of `keys`, or has cleared all
 * storage, which the browser reports with no key at all. Gives back what stops the listening.
 */
export function onStorageChange(keys: string[], changed: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || keys.includes(e.key)) changed()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
