/**
 * The settings of playback. They belong to the device and never sync, so they are in localStorage (rule P11).
 *
 * A new setting is a field of `PlaybackSettings` with its default and its check. What another version of the app stored
 * beside the fields that this one knows stays as it is.
 */

import { useSyncExternalStore } from 'react'
import { createListeners } from '@/lib/listeners'
import { BUILT_IN } from '@/sounds/builtIn'
import { fieldsOf, isNonEmptyText } from '@/sync/protocol'

const KEY = 'stick-figures.playback'

export interface PlaybackSettings {
  /** The id of the sound set the user has chosen. It may be gone by now: see `src/sounds/store/chosen.ts`. */
  soundSet: string
}

const DEFAULTS: PlaybackSettings = { soundSet: BUILT_IN.id }

/** Whether a stored value can be used. The default takes the place of one that cannot. */
const isUsable: { [Name in keyof PlaybackSettings]: (value: unknown) => boolean } = { soundSet: isNonEmptyText }

const listeners = createListeners()
/** What could not be stored, for as long as the app is open. */
let unstored: string | null = null
/** The settings as they were read last, and the text they were read from. They stay the same object while it does. */
let latest: { text: string | null; settings: PlaybackSettings } = { text: null, settings: DEFAULTS }

function storedText() {
  try {
    return unstored ?? localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function storedFields(text: string | null) {
  try {
    return fieldsOf(JSON.parse(text ?? '{}'))
  } catch {
    return {}
  }
}

/** The settings as they are now. The same object until one of them changes. */
export function playbackSettings(): PlaybackSettings {
  const text = storedText()
  if (text !== latest.text) {
    const usable = Object.entries(storedFields(text)).filter(([name, value]) => Object.hasOwn(isUsable, name) && isUsable[name as keyof PlaybackSettings](value))
    latest = { text, settings: { ...DEFAULTS, ...Object.fromEntries(usable) } }
  }
  return latest.settings
}

export function changePlaybackSettings(changes: Partial<PlaybackSettings>) {
  const text = JSON.stringify({ ...storedFields(storedText()), ...changes })
  try {
    localStorage.setItem(KEY, text)
    unstored = null
  } catch {
    unstored = text
  }
  listeners.tell()
}

/** Also tells of what another tab changes. A null key means that all storage was cleared. */
function subscribe(listener: () => void) {
  const whenStored = ({ key }: StorageEvent) => {
    if (key === KEY || key === null) listener()
  }
  window.addEventListener('storage', whenStored)
  const stop = listeners.add(listener)
  return () => {
    window.removeEventListener('storage', whenStored)
    stop()
  }
}

export const usePlaybackSettings = () => useSyncExternalStore(subscribe, playbackSettings)
