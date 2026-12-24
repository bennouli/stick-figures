import type { SampleData, SoundSource } from '@/sounds/model'
import { MOST_DECODED } from '@/sounds/toDecode'

/** How many are decoded at a time. Many at once have made tablets end the page. */
const AT_ONCE = 4

const bytesOf = (buffer: AudioBuffer) => buffer.length * buffer.numberOfChannels * 4

/**
 * Samples made ready to play. They are kept for the next run, also when the audio context is replaced (rule
 * C5), up to `most` bytes: beyond that those go that were not asked for the longest (rule S5).
 */
export class DecodedSamples {
  /** By sound set and sample, the one that was asked for last at the end. */
  private readonly kept = new Map<string, AudioBuffer>()
  private readonly most: number

  constructor(most = MOST_DECODED) {
    this.most = most
  }

  /**
   * These samples of a sound set, by their keys. Fails when one cannot be had, and when `signal` says so.
   * What is asked for in one call stays, however much it is: `samplesToDecode` sees to it that it fits.
   */
  async load(source: SoundSource, samples: string[], ctx: BaseAudioContext, signal: AbortSignal): Promise<ReadonlyMap<string, AudioBuffer>> {
    const name = (sample: string) => `${source.set.id} ${sample}`
    const needed = new Set(samples.map(name))
    const loaded = new Map<string, AudioBuffer>()
    const left = samples.values()
    const work = async () => {
      for (const sample of left) {
        const buffer = this.kept.get(name(sample)) ?? (await decode(await source.sample(sample), ctx))
        signal.throwIfAborted()
        this.keep(name(sample), buffer, needed)
        loaded.set(sample, buffer)
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, work))
    return loaded
  }

  private keep(name: string, buffer: AudioBuffer, needed: Set<string>) {
    this.kept.delete(name)
    this.kept.set(name, buffer)
    let bytes = [...this.kept.values()].reduce((sum, each) => sum + bytesOf(each), 0)
    for (const [other, old] of this.kept) {
      if (bytes <= this.most) return
      if (needed.has(other)) continue
      this.kept.delete(other)
      bytes -= bytesOf(old)
    }
  }
}

async function decode(data: SampleData, ctx: BaseAudioContext): Promise<AudioBuffer> {
  if (data.kind === 'encoded') return ctx.decodeAudioData(data.bytes)
  const { channels, rate, samples } = data
  const buffer = ctx.createBuffer(channels, samples.length / channels, rate)
  for (let channel = 0; channel < channels; channel++) {
    const into = buffer.getChannelData(channel)
    for (let i = 0; i < into.length; i++) into[i] = samples[i * channels + channel] / 32768
  }
  return buffer
}
