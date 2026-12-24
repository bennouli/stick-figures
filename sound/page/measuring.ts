/** What can be said of a recording in numbers. */

/** From here on it is sound: -46 dB, which is less than a ghost note. */
const HEARD = 0.005
/** After this much silence, the next sound is another one. */
const APART_S = 0.005

/** The left side of a recording, the right, or what the left has more than the right. */
export function sideOf(recording: AudioBuffer, side: 'left' | 'right' | 'left only'): Float32Array {
  const left = recording.getChannelData(0)
  if (side === 'left') return left
  const right = recording.getChannelData(1)
  return side === 'right' ? right : left.map((level, frame) => level - right[frame])
}

/** When each sound begins, in seconds. */
export function onsets(frames: Float32Array, rate: number): number[] {
  const found: number[] = []
  let last = -Infinity
  frames.forEach((level, frame) => {
    if (Math.abs(level) < HEARD) return
    if (frame - last > APART_S * rate) found.push(frame / rate)
    last = frame
  })
  return found
}

/** How loud the loudest frame is between two times. */
export function peak(recording: AudioBuffer, from = 0, to = recording.duration): number {
  let most = 0
  for (let channel = 0; channel < recording.numberOfChannels; channel++) {
    for (const level of partOf(recording, channel, from, to)) most = Math.max(most, Math.abs(level))
  }
  return most
}

/** When the loudest frame is, in seconds. */
export function peakAt(recording: AudioBuffer): number {
  let [most, at] = [0, 0]
  for (let channel = 0; channel < recording.numberOfChannels; channel++) {
    recording.getChannelData(channel).forEach((level, frame) => {
      if (Math.abs(level) > most) [most, at] = [Math.abs(level), frame]
    })
  }
  return at / recording.sampleRate
}

/** The largest step from one frame to the next between two times. A sound that breaks off has a large one, which is heard as a click. */
export function steepest(recording: AudioBuffer, from: number, to: number): number {
  let most = 0
  for (let channel = 0; channel < recording.numberOfChannels; channel++) {
    partOf(recording, channel, from, to).forEach((level, frame, part) => {
      if (frame > 0) most = Math.max(most, Math.abs(level - part[frame - 1]))
    })
  }
  return most
}

/** How far two recordings are apart at most, between two times. */
export function difference(one: AudioBuffer, other: AudioBuffer, from = 0, to = one.duration): number {
  let most = 0
  for (let channel = 0; channel < one.numberOfChannels; channel++) {
    const others = partOf(other, channel, from, to)
    partOf(one, channel, from, to).forEach((level, frame) => {
      most = Math.max(most, Math.abs(level - others[frame]))
    })
  }
  return most
}

const partOf = (recording: AudioBuffer, channel: number, from: number, to: number) =>
  recording.getChannelData(channel).subarray(Math.ceil(from * recording.sampleRate), Math.floor(to * recording.sampleRate))
