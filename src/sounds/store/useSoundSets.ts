import { useSyncExternalStore } from 'react'
import { soundSetStore } from './soundSetStore'

const subscribe = (listener: () => void) => soundSetStore().subscribe(listener)
const sets = () => soundSetStore().sets()

/** The sound sets the user has imported, in the order in which they were added, without the built-in one. undefined: not read yet. */
export const useSoundSets = () => useSyncExternalStore(subscribe, sets)
