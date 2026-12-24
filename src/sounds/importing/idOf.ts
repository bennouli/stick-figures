import type { Instrument } from '@/exercise/model'

/** The id of a drum's button, which gets the focus back once its sound is chosen. */
export const idOf = (drum: Instrument) => `sound-of-${drum}`
