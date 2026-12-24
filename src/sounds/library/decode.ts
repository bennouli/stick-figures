import type { Decode } from './make'

let context: OfflineAudioContext | undefined

/**
 * Decodes with what the browser has. An offline context changes a sound to its own rate, so there is one with the rate
 * of the file; the context that the app plays with would change every file to the rate of the device. The sounds of a
 * library mostly have the same rate, so the last context is kept.
 */
export const decode: Decode = async (bytes, rate) => {
  if (context?.sampleRate !== rate) context = new OfflineAudioContext(1, 1, rate)
  const buffer = await context.decodeAudioData(bytes)
  return { rate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel)) }
}
