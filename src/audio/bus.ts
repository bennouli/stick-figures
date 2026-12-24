import type { Sound } from './output'

/** Fades out this fast: at once to the ear, but without the crackle of a sound that breaks off. */
const FADE_S = 0.01
/** What begins within this time from now counts as begun: the clock is not more exact than that. */
export const BEGUN_S = 0.001

/** Everything that one run of the metronome or of playback sounds, so that the run can be silenced as a whole. */
export interface Bus {
  ctx: AudioContext
  /** Where the run's sounds are connected to. Its gain is how loud the run is. */
  input: GainNode
  /** Starts a source, which is connected already, at a time on the context's clock. */
  start: (source: AudioScheduledSourceNode, at: number) => void
  /** What was to begin at this time or later does not sound after all. What has begun by now goes on. */
  cutFrom: (at: number) => void
  /** Fades out within 10 ms, and nothing that is scheduled for later sounds. The bus is of no use afterwards. */
  silence: () => void
}

export function openBus({ ctx, master }: Sound, level: number): Bus {
  const input = ctx.createGain()
  input.gain.value = level
  input.connect(master)
  /** When each source begins. */
  const sources = new Map<AudioScheduledSourceNode, number>()
  const cutFrom = (from: number) => {
    const begun = ctx.currentTime + BEGUN_S
    for (const [source, at] of sources) {
      if (at < from || at <= begun) continue
      source.stop()
      sources.delete(source)
    }
  }
  return {
    ctx,
    input,
    start(source, at) {
      sources.set(source, at)
      source.onended = () => sources.delete(source)
      source.start(at)
    },
    cutFrom,
    silence() {
      const now = ctx.currentTime
      // Not faded with the others: whoever goes on from here may begin a sound of its own at that very time.
      cutFrom(now)
      input.gain.setValueAtTime(input.gain.value, now)
      input.gain.linearRampToValueAtTime(0, now + FADE_S)
      for (const source of sources.keys()) source.stop(now + FADE_S)
      sources.clear()
    },
  }
}
