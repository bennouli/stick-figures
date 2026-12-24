import type { Sound } from './output'

/** Fades out this fast: at once to the ear, but without the crackle of a sound that breaks off. */
const FADE_S = 0.01

/** Everything that one run of the metronome or of playback sounds, so that the run can be silenced as a whole. */
export interface Bus {
  ctx: AudioContext
  /** Where the run's sounds are connected to. Its gain is how loud the run is. */
  input: GainNode
  /** Starts a source, which is connected already, at a time on the context's clock. */
  start: (source: AudioScheduledSourceNode, at: number) => void
  /** Fades out within 10 ms, and nothing that is scheduled for later sounds. The bus is of no use afterwards. */
  silence: () => void
}

export function openBus({ ctx, master }: Sound, level: number): Bus {
  const input = ctx.createGain()
  input.gain.value = level
  input.connect(master)
  const sources = new Set<AudioScheduledSourceNode>()
  return {
    ctx,
    input,
    start(source, at) {
      sources.add(source)
      source.onended = () => sources.delete(source)
      source.start(at)
    },
    silence() {
      const now = ctx.currentTime
      input.gain.setValueAtTime(input.gain.value, now)
      input.gain.linearRampToValueAtTime(0, now + FADE_S)
      for (const source of sources) source.stop(now + FADE_S)
      sources.clear()
    },
  }
}
