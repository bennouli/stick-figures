import type { Bus } from './bus'
import type { ClickLevel } from './metronome'

/**
 * Makes one click sound on `bus` at a time on the context's clock. The one place that makes the sound, for
 * the metronome and for the clicks of playback. A muted beat makes none.
 */
export function click(bus: Bus, at: number, level: ClickLevel, subdivisionVolume: number): void {
  if (level === 0 || (level === 'sub' && subdivisionVolume === 0)) return
  const freq = level === 2 ? 1800 : level === 1 ? 1200 : 900
  const peak = level === 'sub' ? subdivisionVolume * 0.6 : level === 2 ? 1 : 0.7
  const osc = bus.ctx.createOscillator()
  const env = bus.ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.value = freq
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(peak, at + 0.001)
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.05)
  osc.connect(env).connect(bus.input)
  bus.start(osc, at)
  osc.stop(at + 0.06)
}
