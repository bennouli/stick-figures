import { useEffect } from 'react'
import type { TimeSignature } from '../exercise/model'
import { useMetronomeContext } from './MetronomeContext'

/** While a page with notation is there, the click has the beats and the bars that are written on it (rule P7). */
export function useBeatAs({ beats, unit }: TimeSignature) {
  const { beatAs } = useMetronomeContext()
  useEffect(() => {
    beatAs({ beats, unit })
    return () => beatAs(undefined)
  }, [beatAs, beats, unit])
}
