/** What the opcodes of an SFZ program say: its regions, and how each of them sounds with the controllers as the program sets them. */

import { UnusableFile } from '../archive/files'
import type { Envelope, Region } from './library'
import type { Listener } from './sfzText'

/** The largest free libraries have 10,000 regions, and each of them is on one or two notes. */
const MOST_REGIONS = 100_000

/** The opcodes under one header, by name. Those that a controller changes are apart, for they are asked for by what they change. */
interface Opcodes {
  plain: Map<string, string>
  /** By what is changed, then by the number of the controller. `locc` and `hicc` are here as `lo` and `hi`. */
  byController: Map<string, Map<number, string>>
  /** The points of `amp_velcurve_N`, by velocity, and the curve through them once it is needed. */
  velocities: Map<number, number>
  velocityCurve?: Curve
  /** How many opcodes there are. */
  count: number
}
const noOpcodes = (): Opcodes => ({ plain: new Map(), byController: new Map(), velocities: new Map(), count: 0 })
/** The most different opcodes under one header. Libraries have about a hundred. */
const MOST_OPCODES = 2000
/** Controllers and curves have numbers below this. Those of MIDI end at 127, and some libraries go on to 514. */
const MOST_NUMBERS = 1024

/** A region as it is written, with the headers it is under: its own opcodes come first, then its group's, and so on. */
export interface WrittenRegion {
  scopes: Opcodes[]
  /** What stands before the name of every sample, as text. */
  defaultPath: string
  noteOffset: number
}

export interface SfzProgram {
  regions: WrittenRegion[]
  /** What the controllers are at until someone moves them, from 0 to 127. */
  controllers: Map<number, number>
  curves: Map<number, Curve>
  /** The names that the program gives to notes. */
  noteNames: Map<number, string>
}

/** How far a controller at each place, from 0 to 127, changes something: 1 is all of it. */
type Curve = (at: number) => number

const HEADERS = ['global', 'master', 'group', 'region']
/** Other names of the same, some of them misspelt in libraries. */
const SAME: Record<string, string> = { offby: 'off_by', loopmode: 'loop_mode', loopstart: 'loop_start', loopend: 'loop_end', pitch: 'tune', gain: 'volume', start_lo: 'on_lo', start_hi: 'on_hi' }
const sameAs = (name: string) => (Object.hasOwn(SAME, name) ? SAME[name] : name)

/** Collects a program while its text is read. */
export function programListener(): { listener: Listener; program: SfzProgram } {
  const program: SfzProgram = {
    regions: [],
    // Volume, pan and expression are never at 0 before they are moved.
    controllers: new Map([[7, 100], [10, 64], [11, 127]]),
    curves: new Map(PREDEFINED.map((curve, index) => [index, curve])),
    noteNames: new Map(),
  }
  /** Those of the headers around the place that is read, the outermost first. */
  let scopes: Opcodes[] = []
  let header = ''
  let defaultPath = ''
  let noteOffset = 0
  let octaveOffset = 0
  let curve = { index: 0, points: new Map<number, number>() }
  let nextCurve = PREDEFINED.length
  // The same few hundred names come again and again.
  const names = new Map<string, { name: string; controller?: number }>()

  const control = (name: string, value: string) => {
    const [, setting, number] = /^(set_cc|set_hdcc|label_key)(\d+)$/.exec(name) ?? []
    if (setting !== undefined && Number(number) >= MOST_NUMBERS) return
    if (setting === 'set_cc') program.controllers.set(Number(number), numberOf(value, 0))
    else if (setting === 'set_hdcc') program.controllers.set(Number(number), numberOf(value, 0) * 127)
    else if (setting === 'label_key') program.noteNames.set(Number(number), value)
    else if (name === 'default_path') defaultPath = value
    else if (name === 'note_offset') noteOffset = Math.round(numberOf(value, 0))
    else if (name === 'octave_offset') octaveOffset = Math.round(numberOf(value, 0))
  }

  const listener: Listener = {
    header(name) {
      header = name
      if (name === 'control') defaultPath = ''
      if (name === 'curve') {
        // One without a number gets the next.
        curve = { index: nextCurve++, points: new Map() }
        if (curve.index < MOST_NUMBERS) program.curves.set(curve.index, curveThrough(curve.points))
      }
      const depth = HEADERS.indexOf(name)
      if (depth < 0) return
      // A header ends those on its level and under it. One that is left out is empty.
      scopes = Array.from({ length: depth + 1 }, (_, level) => (level < depth ? (scopes[level] ?? noOpcodes()) : noOpcodes()))
      if (name !== 'region') return
      if (program.regions.length === MOST_REGIONS) throw new UnusableFile('The SFZ program has more than 100,000 regions.')
      program.regions.push({ scopes: [...scopes].reverse(), defaultPath, noteOffset: noteOffset + 12 * octaveOffset })
    },
    opcode(name, value) {
      if (header === 'control') return control(name, value)
      if (header === 'curve') {
        const [, place] = /^v(\d+)$/.exec(name) ?? []
        if (place !== undefined && Number(place) <= 127) curve.points.set(Number(place), numberOf(value, 0))
        if (name === 'curve_index') {
          program.curves.delete(curve.index)
          curve.index = numberOf(value, curve.index)
          if (curve.index >= 0 && curve.index < MOST_NUMBERS) program.curves.set(curve.index, curveThrough(curve.points))
          nextCurve = Math.max(nextCurve, curve.index + 1)
        }
        return
      }
      const scope = scopes.at(-1)
      if (!HEADERS.includes(header) || !scope) return
      let known = names.get(name)
      if (!known) {
        const [, changed, number] = /^(.+?)_?(?:(?<=_)on)?cc(\d+)$/.exec(name) ?? []
        known = changed === undefined ? { name: sameAs(name) } : { name: sameAs(changed), controller: Number(number) }
        names.set(name, known)
      }
      const [, velocity] = /^amp_velcurve_(\d+)$/.exec(name) ?? []
      if (velocity !== undefined) {
        if (Number(velocity) <= 127) scope.velocities.set(Number(velocity), numberOf(value, 0))
        return
      }
      if (known.controller !== undefined && known.controller >= MOST_NUMBERS) return
      const values: Map<string | number, string> = known.controller === undefined ? scope.plain : (scope.byController.get(known.name) ?? new Map<number, string>())
      const key = known.controller ?? known.name
      if (!values.has(key) && ++scope.count > MOST_OPCODES) throw new UnusableFile('The SFZ program has more than 2,000 opcodes under one header.')
      values.set(key, value)
      if (known.controller !== undefined) scope.byController.set(known.name, values as Map<number, string>)
    },
  }
  return { listener, program }
}

const PREDEFINED: Curve[] = [
  (at) => at / 127,
  (at) => (2 * at) / 127 - 1,
  (at) => 1 - at / 127,
  (at) => 1 - (2 * at) / 127,
  (at) => (at / 127) ** 2,
  (at) => Math.sqrt(at / 127),
  (at) => Math.sqrt(1 - at / 127),
]

/** Straight lines from point to point. It begins at 0 and ends at 1 where the points do not say otherwise. */
function curveThrough(points: Map<number, number>): Curve {
  // The points are still to come when a curve is begun, and complete when it is asked.
  let sorted: [at: number, value: number][] | undefined
  return (at) => {
    sorted ??= [...new Map([[0, 0], [127, 1], ...points])].filter(([place]) => place <= 127).sort(([a], [b]) => a - b)
    const next = sorted.findIndex(([place]) => place >= at)
    const [end, last] = sorted[next < 0 ? sorted.length - 1 : next]
    if (next <= 0 || end === at) return last
    const [start, first] = sorted[next - 1]
    return first + ((last - first) * (at - start)) / (end - start)
  }
}

/** The number a value begins with. What is none, or is beyond all measure, counts as not written. */
function numberOf(value: string | undefined, otherwise: number): number {
  const number = Number.parseFloat(value ?? '')
  return Math.abs(number) < 1e9 ? number : otherwise
}

const NOTES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/** A note as a number or a name: c4 is 60. null: it is none, such as -1, which takes a region off the keyboard. */
export function noteOf(value: string): number | null {
  const [, letter, sign, octave] = /^([a-g])([#b]?)(-?\d)$/i.exec(value) ?? []
  const note = letter ? NOTES[letter.toLowerCase()] + (sign === '#' ? 1 : sign ? -1 : 0) + 12 * (Number(octave) + 1) : /^\d+$/.test(value) ? Number(value) : -1
  return note >= 0 && note <= 127 ? note : null
}

const written = ({ scopes }: WrittenRegion, name: string): string | undefined => {
  for (const { plain } of scopes) {
    const value = plain.get(name)
    if (value !== undefined) return value
  }
}
const writtenByController = ({ scopes }: WrittenRegion, name: string): Map<number, string> => {
  const found = scopes.flatMap(({ byController }) => byController.get(name) ?? [])
  return found.length === 1 ? found[0] : new Map(found.reverse().flatMap((each) => [...each]))
}

/** What it costs to look at a region: everything it takes over from its headers can play a part. */
export const workOf = ({ scopes, defaultPath }: WrittenRegion) => scopes.reduce((sum, { count, velocities }) => sum + count + velocities.size, 50 + defaultPath.length)

export interface Keys {
  lowest: number
  highest: number
  /** The key on which the sample sounds as it was recorded. */
  center: number
}

/** The keys that a region is on. null: none. */
export function keysOf(region: WrittenRegion): Keys | null {
  // `key` stands for all three. The nearest header that has one of them counts.
  const keyOf = (name: string, otherwise: number) => {
    const value = region.scopes.map(({ plain }) => plain.get(name) ?? plain.get('key')).find((each) => each !== undefined)
    if (value === undefined) return otherwise
    const note = noteOf(value)
    return note === null ? null : note + region.noteOffset
  }
  const [lowest, highest] = [keyOf('lokey', 0), keyOf('hikey', 127)]
  if (lowest === null || highest === null || lowest > highest || highest < 0 || lowest > 127) return null
  return { lowest: Math.max(0, lowest), highest: Math.min(127, highest), center: keyOf('pitch_keycenter', 60) ?? lowest }
}

/** The pedal of the hi-hat. */
const PEDAL = 4
/** SFZ 2 goes on where the controllers of MIDI end. This one is at the velocity of the stroke, so no program sets it. */
const VELOCITY = 131

/** Where the pedal of the hi-hat has to be for a region. undefined: anywhere. */
export const pedalOf = (region: WrittenRegion) => conditionsOf(region).find(({ controller }) => controller === PEDAL)

function conditionsOf(region: WrittenRegion): { controller: number; lowest: number; highest: number }[] {
  const [lowest, highest] = [writtenByController(region, 'lo'), writtenByController(region, 'hi')]
  return [...new Set([...lowest.keys(), ...highest.keys()])].map((controller) => ({
    controller,
    lowest: Math.round(numberOf(lowest.get(controller), 0)),
    highest: Math.round(numberOf(highest.get(controller), 127)),
  }))
}

/** What a stroke finds: where the controllers are, and which switch was pressed last. */
export interface Setting {
  controllers: Map<number, number>
  curves: Map<number, Curve>
  switched?: number
}

/** The program as it is before anyone moves a controller. */
export function settingOf({ regions, controllers, curves }: SfzProgram): Setting {
  const firstOf = (name: string) => regions.map((region) => switchOf(region, name)).find((note) => note !== null)
  // Without a default nothing would sound until a switch is pressed, and there is nobody to do it.
  return { controllers, curves, switched: firstOf('sw_default') ?? firstOf('sw_last') ?? firstOf('sw_lolast') }
}

/** The same with the pedal of the hi-hat somewhere else. */
export const withPedal = (setting: Setting, at: number): Setting => ({ ...setting, controllers: new Map(setting.controllers).set(PEDAL, at) })
export const pedalIn = ({ controllers }: Setting) => controllers.get(PEDAL) ?? 0

function switchOf(region: WrittenRegion, name: string): number | null {
  const value = written(region, name)
  const note = value === undefined ? null : noteOf(value)
  return note === null ? null : note + region.noteOffset
}

/** Whether a stroke starts the region, whatever its velocity, its turn and the pedal of the hi-hat. */
export function isStruck(region: WrittenRegion, { controllers, switched }: Setting): boolean {
  if ((written(region, 'trigger') ?? 'attack') !== 'attack') return false
  if (writtenByController(region, 'on_lo').size > 0 || writtenByController(region, 'on_hi').size > 0) return false
  if (['sw_down', 'sw_previous'].some((name) => written(region, name) !== undefined)) return false
  const only = switchOf(region, 'sw_last')
  const [first, last] = [switchOf(region, 'sw_lolast') ?? only, switchOf(region, 'sw_hilast') ?? only]
  if (first !== null && last !== null && (switched === undefined || switched < first || switched > last)) return false
  return conditionsOf(region).every(({ controller, lowest, highest }) => {
    // A controller can be between two numbers. Then it belongs to the lower one.
    const at = Math.floor(controllers.get(controller) ?? 0)
    return controller === PEDAL || controller === VELOCITY || (lowest <= at && at <= highest)
  })
}

/** Some regions have no sound. They are there to stop others. */
export const isSilent = (region: WrittenRegion) => (written(region, 'sample') ?? '*').startsWith('*') || numberOf(written(region, 'end'), 1) <= 0

/** The name of a region's sample as it is written, seen from the folder of the program. */
export const sampleOf = (region: WrittenRegion) => region.defaultPath + (written(region, 'sample') ?? '')

/** The groups that a region stops the others of, and by which it is stopped. 0 is no group. */
export function groupsOf(region: WrittenRegion): { group?: number; offBy?: number } {
  const [group, offBy] = [numberOf(written(region, 'group'), 0), numberOf(written(region, 'off_by'), 0)]
  return { ...(group !== 0 && { group }), ...(offBy !== 0 && { offBy }) }
}

/** The names that the headers around a region have for the user. */
export const labelsOf = (region: WrittenRegion) => ['master_label', 'group_label'].flatMap((name) => written(region, name) || [])

/** Below this nothing is heard, in dB. Many libraries have microphones that are turned off until the user wants them. */
const SILENCE = -100

/** A region as it sounds on a key. null: it is not heard as the controllers are. */
export function regionOn(key: number, center: number, region: WrittenRegion, sample: string, { controllers, curves }: Setting): Region | null {
  const own = (name: string, otherwise: number) => numberOf(written(region, name), otherwise)
  const struckAt = conditionsOf(region).find(({ controller }) => controller === VELOCITY)
  const [lowest, highest] = [Math.max(1, own('lovel', 1), struckAt?.lowest ?? 1), Math.min(127, own('hivel', 127), struckAt?.highest ?? 127)]
  const placeOf = (controller: number, velocity: number) => (controller === VELOCITY ? velocity : Math.min(127, Math.max(0, controllers.get(controller) ?? 0)))

  /** What the controllers change it by, each at a velocity. */
  const changesOf = (name: string): Change[] => {
    const depths = writtenByController(region, name)
    if (depths.size === 0) return []
    const shapes = writtenByController(region, `${name}_curve`)
    return [...depths].map(([controller, depth]) => {
      const curve = curves.get(numberOf(shapes.get(controller), 0)) ?? PREDEFINED[0]
      return { isByVelocity: controller === VELOCITY, at: (velocity) => numberOf(depth, 0) * curve(placeOf(controller, velocity)) }
    })
  }
  // Only the loudness can follow each stroke. The rest is as the hardest stroke has it, which is the one that is kept.
  const changed = (name: string, otherwise: number) => changesOf(name).reduce((sum, { at }) => sum + at(highest), own(name, otherwise))

  const [volumes, amplitudes, fades] = [changesOf('volume'), changesOf('amplitude'), fadesOf(region, placeOf)]
  const fixed = (changes: Change[]) => changes.filter(({ isByVelocity }) => !isByVelocity).map(({ at }) => at(highest))
  // An amplitude is a share of the whole, so the shares are multiplied. Everything else is added up.
  const shares = [...['amplitude', 'global_amplitude', 'master_amplitude', 'group_amplitude'].map((name) => own(name, 100)), ...fixed(amplitudes)]
  const amplitude = shares.reduce((product, share) => product * (share / 100), 1) * fixed(fades).reduce((product, fade) => product * fade, keyFadeOf(region, key))
  const volume = fixed(volumes).reduce((sum, change) => sum + change, own('volume', 0)) + own('global_volume', 0) + own('master_volume', 0) + own('group_volume', 0)
  const level = volume + 20 * Math.log10(Math.max(0, amplitude))
  if (lowest > highest || level < SILENCE) return null

  const cents = changed('tune', 0) + 100 * own('transpose', 0) + (key - center) * own('pitch_keytrack', 100)
  const pan = changed('pan', 0) / 100
  const offset = Math.round(changed('offset', 0))
  const end = own('end', -1)
  const length = own('seq_length', 1)
  const [from, below] = [own('lorand', 0), own('hirand', 1)]
  const envelope = envelopeOf(changed)
  // Only a sound that fades can be repeated. A sample that rings until it is let go of has no end here.
  const loop = envelope?.sustain === 0 && /^loop_/.test(written(region, 'loop_mode') ?? '') && loopOf(own('loop_start', 0), own('loop_end', -1))
  return {
    sample,
    ...((lowest > 1 || highest < 127) && { velocities: [lowest, highest] }),
    ...(length > 1 && { turn: { at: own('seq_position', 1) - 1, of: length } }),
    ...((from > 0 || below < 1) && { chance: { from, below } }),
    ...(offset > 0 && { offset }),
    // The last frame that is played is the one at `end`.
    ...(end > 0 && { end: end + 1 }),
    ...(loop && { loop }),
    ...(level !== 0 && { level }),
    ...loudnessOf(region, factorsOf(volumes, amplitudes, fades)),
    ...(pan !== 0 && { pan: Math.min(1, Math.max(-1, pan)) }),
    ...(cents !== 0 && { cents }),
    ...(envelope && { envelope }),
  }
}

/** Something that a controller changes, by how much at a velocity. Only controller 131 makes a difference between them. */
interface Change {
  isByVelocity: boolean
  at(velocity: number): number
}

/** What makes a stroke louder or softer by its velocity, beside the usual curve: as factors. */
function factorsOf(volumes: Change[], amplitudes: Change[], fades: Change[]): ((velocity: number) => number)[] {
  const [louder, shares, faded] = [volumes, amplitudes, fades].map((changes) => changes.filter(({ isByVelocity }) => isByVelocity))
  return [
    // Beyond that a level is a mistake, and would come out as infinite.
    ...louder.map(({ at }) => (velocity: number) => 10 ** (Math.min(144, Math.max(-144, at(velocity))) / 20)),
    ...shares.map(({ at }) => (velocity: number) => Math.max(0, at(velocity)) / 100),
    ...faded.map(({ at }) => at),
  ]
}

/** Where a region is faded in and out, by the velocity, by the key or by a controller. */
interface Edges {
  in: [from?: number, to?: number]
  out: [from?: number, to?: number]
}

/** How much of a region is heard at a place: nothing up to where it is faded in and from where it is faded out. */
function fadeAt(edges: Edges, curve: string | undefined): (at: number) => number {
  // Where only one end is written, the other is at the end of the scale. An end before its beginning makes a step.
  const [inFrom, outTo] = [edges.in[0] ?? 0, edges.out[1] ?? 127]
  const [inTo, outFrom] = [Math.max(inFrom, edges.in[1] ?? 0), Math.min(outTo, edges.out[0] ?? 127)]
  // At equal power, unless it says otherwise.
  const shape = curve?.toLowerCase() === 'gain' ? (share: number) => share : Math.sqrt
  return (at) => {
    const isIn = at >= inTo ? 1 : at <= inFrom ? 0 : (at - inFrom) / (inTo - inFrom)
    const isOut = at <= outFrom ? 1 : at >= outTo ? 0 : (outTo - at) / (outTo - outFrom)
    return shape(isIn) * shape(isOut)
  }
}

/** What the names of the opcodes for the four edges begin with. */
const EDGES = ['xfin_lo', 'xfin_hi', 'xfout_lo', 'xfout_hi']

/** The edges, from the values of their opcodes in that order. undefined: the region is not faded. */
function edgesOf([inFrom, inTo, outFrom, outTo]: (number | undefined)[]): Edges | undefined {
  return [inFrom, inTo, outFrom, outTo].some((edge) => edge !== undefined) ? { in: [inFrom, inTo], out: [outFrom, outTo] } : undefined
}

/** How the velocity and the controllers fade a region in and out. */
function fadesOf(region: WrittenRegion, placeOf: (controller: number, velocity: number) => number): Change[] {
  const numberIn = (value: string | undefined) => (value === undefined ? undefined : numberOf(value, 0))
  const byVelocity = edgesOf(EDGES.map((name) => numberIn(written(region, `${name}vel`))))
  // Brought together once: a region can take over thousands of them from several headers.
  const byController = EDGES.map((name) => writtenByController(region, name))
  const controllers = new Set(byController.flatMap((values) => [...values.keys()]))
  const curve = written(region, 'xf_cccurve')
  return [
    ...(byVelocity ? [{ isByVelocity: true, at: fadeAt(byVelocity, written(region, 'xf_velcurve')) }] : []),
    ...[...controllers].map((controller): Change => {
      const fade = fadeAt(edgesOf(byController.map((values) => numberIn(values.get(controller))))!, curve)
      return { isByVelocity: controller === VELOCITY, at: (velocity) => fade(placeOf(controller, velocity)) }
    }),
  ]
}

/** How much of a region is heard on a key that it is faded in or out on. */
function keyFadeOf(region: WrittenRegion, key: number): number {
  const edges = edgesOf(
    EDGES.map((name) => {
      const note = noteOf(written(region, `${name}key`) ?? '')
      return note === null ? undefined : note + region.noteOffset
    }),
  )
  return edges ? fadeAt(edges, written(region, 'xf_keycurve'))(key) : 1
}

const loopOf = (from: number, end: number) => end > from && { from, end: end + 1 }

/** How SFZ players fall: by about 90 dB in the time that is written. An `Envelope` counts 100. */
const DECAY = 100 / 90

function envelopeOf(changed: (name: string, otherwise: number) => number): Envelope | undefined {
  const seconds = (name: string) => Math.max(0, changed(`ampeg_${name}`, 0))
  const [delay, attack] = [seconds('delay'), seconds('attack')]
  const sustain = Math.min(1, Math.max(0, changed('ampeg_sustain', 100) / 100))
  if (delay === 0 && attack === 0 && sustain === 1) return undefined
  return { delay, attack, ...(sustain < 1 && { hold: seconds('hold'), decay: seconds('decay') * DECAY, sustain }) }
}

/** The curve through the points of these headers, the innermost first. All the regions under one header share its curve. */
function velocityCurveOf(scopes: Opcodes[]): Curve | undefined {
  const [scope, ...others] = scopes
  if (!scope) return undefined
  if (others.length > 0) return curveThrough(new Map(scopes.toReversed().flatMap(({ velocities }) => [...velocities])))
  scope.velocityCurve ??= curveThrough(scope.velocities)
  return scope.velocityCurve
}

/** How loud each velocity is, unless it is by the square as everywhere. */
function loudnessOf(region: WrittenRegion, factors: ((velocity: number) => number)[]): Pick<Region, 'loudness'> {
  const track = Math.min(100, Math.max(-100, numberOf(written(region, 'amp_veltrack'), 100))) / 100
  const curved = region.scopes.filter(({ velocities }) => velocities.size > 0)
  if (track === 1 && curved.length === 0 && factors.length === 0) return {}
  const curve = velocityCurveOf(curved) ?? PREDEFINED[4]
  return {
    loudness(velocity) {
      const missing = Math.abs(track) * (1 - curve(velocity))
      return factors.reduce((loudness, factor) => loudness * factor(velocity), track < 0 ? missing : 1 - missing)
    },
  }
}
