import { createContext, type ReactNode, useContext } from 'react'
import { useMetronome } from './useMetronome'

type MetronomeApi = ReturnType<typeof useMetronome>

const Ctx = createContext<MetronomeApi | null>(null)

/** One metronome for the whole app, so it keeps running while switching views. */
export function MetronomeProvider({ children }: { children: ReactNode }) {
  const api = useMetronome()
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useMetronomeContext(): MetronomeApi {
  const api = useContext(Ctx)
  if (!api) throw new Error('useMetronomeContext outside MetronomeProvider')
  return api
}
