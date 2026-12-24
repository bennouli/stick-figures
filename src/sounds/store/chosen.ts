/** The sound set that playback uses. The choice is a setting of the device, and a set that is not there is as good as none chosen (rule K3). */

import { changePlaybackSettings, playbackSettings, usePlaybackSettings } from '@/playback/settings'
import { BUILT_IN, openBuiltIn } from '../builtIn'
import type { SoundSet, SoundSource } from '../model'
import { soundSetStore } from './soundSetStore'
import { useSoundSets } from './useSoundSets'

/** Has playback use the set with this id from now on. */
export const chooseSoundSet = (id: string) => changePlaybackSettings({ soundSet: id })

/** The chosen set as a list names it: the built-in one when the chosen one is not there. undefined: the sets are not read yet. */
export function useChosenSoundSet(): Pick<SoundSet, 'id' | 'name'> | undefined {
  const { soundSet } = usePlaybackSettings()
  const sets = useSoundSets()
  if (soundSet === BUILT_IN.id) return BUILT_IN
  return sets && (sets.find(({ id }) => id === soundSet) ?? BUILT_IN)
}

/** Opens the chosen set, or the built-in one when the chosen one is not there. The choice stays as it is stored: only the user changes it. */
export async function openChosen(): Promise<SoundSource> {
  const { soundSet } = playbackSettings()
  const chosen = soundSet === BUILT_IN.id ? undefined : await soundSetStore().open(soundSet)
  return chosen ?? openBuiltIn()
}
