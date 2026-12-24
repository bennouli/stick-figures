/** Those who want to be told of something each time it happens. */
export function createListeners() {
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
