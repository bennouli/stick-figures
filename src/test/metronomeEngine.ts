import type { MetronomeSettings } from '../audio/metronome'

/** Where the metronome's own settings are in the browser's storage. */
export const METRONOME = 'stick-figures.metronome'

/** What the metronome's engine was last told, and whether it is clicking. */
export const engine = { settings: undefined as MetronomeSettings | undefined, running: false }

/** Before each test: the engine was told nothing and is silent. */
export function resetEngine() {
  engine.settings = undefined
  engine.running = false
}

/**
 * Stands in for the metronome's engine: it makes no sound and only says, in `engine`, what it was told.
 * The metronome around it is the app's own. A test file uses it with
 * `vi.mock('./audio/metronome', async (original) => ({ ...(await original<typeof import('./audio/metronome')>()), Metronome: (await import('./test/metronomeEngine')).SilentEngine }))`.
 */
export class SilentEngine {
  audioContext = null
  get isRunning() {
    return engine.running
  }
  update(settings: MetronomeSettings) {
    engine.settings = settings
  }
  async start() {
    engine.running = true
    return true
  }
  stop() {
    engine.running = false
  }
  drainDue() {
    return []
  }
  dispose() {}
}
