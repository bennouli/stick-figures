import { type Instrument, KIT } from '../exercise/model'

/**
 * Which switch in the settings of playback mutes a drum (rule P11). A switch is for one thing the drummer has in front
 * of them, however it is struck, so a rimshot goes with the snare. It has the name of the drum in `KIT` that is its
 * plainest stroke.
 */
const SWITCH_OF = {
  kick: 'kick',
  hihatPedal: 'hihatPedal',
  snare: 'snare',
  snareRim: 'snare',
  snareCrossStick: 'snare',
  hihat: 'hihat',
  hihatHalf: 'hihat',
  hihatOpen: 'hihat',
  tomHigh: 'tomHigh',
  tomMid: 'tomMid',
  tomFloor: 'tomFloor',
  ride: 'ride',
  rideBell: 'ride',
  crash: 'crash',
  crash2: 'crash2',
  splash: 'splash',
  china: 'china',
} as const satisfies Record<Instrument, Instrument>

export type DrumSwitch = (typeof SWITCH_OF)[Instrument]

export const switchOf = (drum: Instrument): DrumSwitch => SWITCH_OF[drum]

const isSwitch = (drum: Instrument): drum is DrumSwitch => SWITCH_OF[drum] === drum

/** Every switch, in the order of `KIT`. */
const DRUM_SWITCHES = (Object.keys(KIT) as Instrument[]).filter(isSwitch)

/** Whether a value that was stored names a switch of this version of the app. */
export const isDrumSwitch = (value: unknown): value is DrumSwitch => DRUM_SWITCHES.some((each) => each === value)

/** The switches that these drums need, in the order of `KIT`. */
export function switchesFor(drums: Instrument[]): DrumSwitch[] {
  const needed = new Set(drums.map(switchOf))
  return DRUM_SWITCHES.filter((each) => needed.has(each))
}

/** What a switch is called: as its drum, but the one of the hi-hat is for more than the closed one. */
export const nameOf = (drum: DrumSwitch): string => (drum === 'hihat' ? 'Hi-hat' : KIT[drum].label)
