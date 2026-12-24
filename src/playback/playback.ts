import { toast } from 'sonner'
import type { Exercise, Instrument } from '@/exercise/model'
import { createListeners } from '@/lib/listeners'
import { BUILT_IN } from '@/sounds/builtIn'
import type { SoundSource } from '@/sounds/model'
import { openChosen } from '@/sounds/store/chosen'
import { samplesToDecode } from '@/sounds/toDecode'
import { BEGUN_S, type Bus, openBus } from '../audio/bus'
import { click } from '../audio/click'
import { type ClickEvent, defaultSettings, type MetronomeSettings } from '../audio/metronome'
import { heardNow, onTick, openSound, type Sound, SoundNotStarted } from '../audio/output'
import type { ClickLoan } from '../audio/useMetronome'
import { type Drums, openDrums } from './drums'
import { switchOf } from './drumSwitches'
import { type Place, Run } from './run'
import { DecodedSamples } from './samples'
import { type PlaybackSettings, playbackSettings } from './settings'
import { timeline, type Timeline } from './timeline'

/** `loading`: the sounds are being loaded, or the browser is still opening its output. */
export type PlaybackState = 'stopped' | 'loading' | 'playing'

/** What to play. */
export interface Asked {
  exercise: Exercise
  /** Quarter notes a minute (rule P7). */
  bpm: number
  /** The bar to start with, and to go back to when it loops, from 0 (rule P1). */
  startBar?: number
  /**
   * Whether it joins a click that is running at its next bar line, without a count-in. Otherwise the click stops
   * and starts again with the count-in: where the exercise has a tempo of its own (rule P3).
   */
  joinsClick?: boolean
}

/** Has the metronome's clicks made by playback, for as long as it plays. */
type LendClick = (to: Playback, joins: boolean) => ClickLoan

const CANNOT_LOAD = 'The drum sounds could not be loaded.'

/** From Play to the first click or stroke: more than `LONGEST_LEAD`, so that there is room for grace notes before the first beat. */
const START_IN_S = 0.1

/**
 * The least volume of the count-in, a quarter of what the metronome has at first: whoever has turned the click down still
 * has to hear when to begin (rule P2).
 */
const COUNT_IN_LEAST = 0.2
const countInVolume = (volume: number) => Math.max(COUNT_IN_LEAST, volume)

/** What there is of a run while it plays. */
interface Playing {
  sound: Sound
  run: Run
  drums: Drums
  countIn: Bus
  clicks: Bus
  loan: ClickLoan
  /** The run has handed out all of its clicks, and the metronome makes those that follow (see `ClickLoan`). */
  isHandedOver: boolean
  stopTicks: () => void
}

/**
 * Playback of the app: one run at a time, whichever screen asks for it (rule C1). It loads the sounds, hands what
 * the run says to the drums and the click, and stops. A screen uses it through `usePlayback`.
 *
 * Whoever plays is its `owner`, so that a screen that goes away stops only what it started, and shows nothing of
 * what another one plays.
 */
export class Playback {
  private state: PlaybackState = 'stopped'
  private owner: unknown = null
  private bpm = defaultSettings.bpm
  private settings: PlaybackSettings = playbackSettings()
  private click: MetronomeSettings & { isOn: boolean } = { ...defaultSettings, isOn: false }
  /** Ends the loading that goes on, when Stop is pressed or Play once more. */
  private loading: AbortController | null = null
  private playing: Playing | null = null
  /** The clicks that were handed out and are not heard yet. */
  private clicks: ClickEvent[] = []
  private readonly samples = new DecodedSamples()
  /** The built-in sound set, once it was opened: it stays the same, and is there also when the network has gone. */
  private builtIn: SoundSource | null = null
  private readonly listeners = createListeners()
  private readonly lendClick: LendClick

  constructor(lendClick: LendClick) {
    this.lendClick = lendClick
  }

  subscribe = (listener: () => void) => this.listeners.add(listener)

  get isPlaying(): boolean {
    return this.state === 'playing'
  }

  stateOf(owner: unknown): PlaybackState {
    return owner === this.owner ? this.state : 'stopped'
  }

  /** Where in the notation the sound is that is heard now. null while nothing plays. */
  placeOf(owner: unknown): Place | null {
    return owner === this.owner && this.playing ? this.playing.run.placeAt(heardNow()) : null
  }

  /** Has to be called from a tap, or the browser does not let it sound. Whatever plays stops. */
  async play(owner: unknown, { exercise, bpm, startBar, joinsClick = true }: Asked): Promise<void> {
    this.stop()
    const played = timeline(exercise)
    if (played.ticks === 0) return
    const loading = new AbortController()
    this.loading = loading
    this.bpm = bpm
    this.become('loading', owner)
    try {
      // The sound first: the browser opens it only for the tap itself.
      const [sound, source] = await Promise.all([openSound(), this.openSounds()])
      const samples = await this.samples.load(source, samplesOf(played, source, sound), sound.ctx, loading.signal)
      if (loading.signal.aborted) return
      this.begin({ sound, source, samples, played, startBar, joinsClick })
    } catch (reason) {
      if (loading.signal.aborted) return
      console.error(reason)
      this.become('stopped')
      const problem = reason instanceof SoundNotStarted ? reason.message : CANNOT_LOAD
      toast.error(problem, { id: problem })
    }
  }

  /** Silent at once, also while it still loads. A click that is on goes on in time (rules P4 and P8). With an `owner`, only what that one plays. */
  stop(owner: unknown = this.owner): void {
    if (owner !== this.owner || this.state === 'stopped') return
    const { playing } = this
    this.silence()
    playing?.loan.giveBack(playing.run.nextClick(playing.sound.ctx.currentTime))
    this.end()
  }

  /** The browser has taken the sound away. The click ends with it, so nothing goes on (rule C5). */
  interrupt(): void {
    if (this.state === 'stopped') return
    this.silence()
    this.playing?.loan.giveBack()
    this.end()
  }

  /** Another tempo, heard within 200 ms (rule P6). */
  setBpm(owner: unknown, bpm: number): void {
    if (owner !== this.owner) return
    this.bpm = bpm
    this.playing?.run.setBpm(bpm)
  }

  /** The settings of playback. All but the count-in and the sound set hold for what plays already (rule P11). */
  setSettings(settings: PlaybackSettings): void {
    this.settings = settings
    const { playing } = this
    if (!playing) return
    const { run, drums, clicks } = playing
    drums.setVolume(settings.volume)
    drums.mute(isMutedIn(settings))
    const end = run.setLoop(settings.loop, heardNow())
    if (end === undefined) return
    drums.takeBack(end)
    // Those that have begun by now stay, and the metronome goes on after them.
    if (run.endsAt !== undefined) {
      const { endsAt } = run
      clicks.cutFrom(endsAt)
      this.clicks = this.clicks.filter(({ time }) => time < endsAt)
    }
    // Now and not at the next tick, or a click could be left out.
    this.tick()
  }

  /** The metronome's settings, and whether the click is switched on. */
  setClick(settings: MetronomeSettings, isOn: boolean): void {
    const wasOn = this.click.isOn
    this.click = { ...settings, isOn }
    const { playing } = this
    if (!playing) return
    // Those that were handed to the browser already are cut off, too.
    if (wasOn && !isOn) {
      playing.clicks.silence()
      playing.clicks = openBus(playing.sound, settings.volume)
    }
    playing.run.click = settings
    playing.countIn.input.gain.value = countInVolume(settings.volume)
    playing.clicks.input.gain.value = settings.volume
  }

  /** Returns and removes all clicks whose time has passed, for the beat lights. They are there with the click switched off, too. */
  drainDue(now: number): ClickEvent[] {
    const next = this.clicks.findIndex(({ time }) => time > now)
    return this.clicks.splice(0, next < 0 ? this.clicks.length : next)
  }

  private async openSounds(): Promise<SoundSource> {
    if (playbackSettings().soundSet !== BUILT_IN.id) return openChosen()
    return (this.builtIn ??= await openChosen())
  }

  private begin({ sound, source, samples, played, startBar, joinsClick }: { sound: Sound; source: SoundSource; samples: ReadonlyMap<string, AudioBuffer>; played: Timeline; startBar?: number; joinsClick: boolean }) {
    const { settings, click, bpm } = this
    this.clicks = []
    const loan = this.lendClick(this, joinsClick)
    const joinAt = loan.joinAt()
    const at = joinAt ?? sound.ctx.currentTime + START_IN_S
    this.playing = {
      sound,
      run: new Run({ timeline: played, at, bpm, countIn: joinAt === undefined && settings.countIn, loop: settings.loop, click, startBar }),
      drums: openDrums(sound, source.set, samples, settings.volume),
      countIn: openBus(sound, countInVolume(click.volume)),
      clicks: openBus(sound, click.volume),
      loan,
      isHandedOver: false,
      stopTicks: onTick(() => this.tick()),
    }
    this.playing.drums.mute(isMutedIn(settings))
    this.tick()
    this.become('playing')
  }

  /** Hands on what is due, and notices the end. */
  private tick() {
    const { playing } = this
    if (!playing) return
    const { run, loan, drums, sound } = playing
    // The bar line that it joins at moves with the tempo.
    const joinAt = loan.joinAt()
    if (joinAt !== undefined) run.moveTo(joinAt)

    const now = sound.ctx.currentTime
    const { strokes, clicks } = run.due(now)
    for (const { at, ...stroke } of strokes) drums.strike(stroke, at)
    for (const each of clicks) {
      this.clicks.push(each)
      const bus = each.countsIn ? playing.countIn : this.click.isOn ? playing.clicks : null
      if (bus) click(bus, each.time, each.level, this.click.subdivisionVolume)
    }

    const { endsAt } = run
    if (endsAt === undefined) return
    // The metronome goes on from the bar line at the end, before it is reached, so that there is no gap (rule P4).
    if (!playing.isHandedOver) loan.goOnFrom(endsAt > now + BEGUN_S ? { at: endsAt } : run.nextClick(now))
    playing.isHandedOver = true
    if (heardNow() < endsAt) return
    // What still sounds rings out (rule P5). The beat lights were those of playback up to here.
    loan.giveBack()
    this.end()
  }

  /** Silences what the run has handed to the browser. Clicks that the metronome goes on from stay: it does not make them again. */
  private silence() {
    this.loading?.abort()
    this.playing?.drums.silence()
    this.playing?.countIn.silence()
    if (!this.playing?.isHandedOver) this.playing?.clicks.silence()
  }

  private end() {
    this.playing?.stopTicks()
    this.playing = null
    this.loading = null
    this.become('stopped')
  }

  private become(state: PlaybackState, owner: unknown = this.owner) {
    this.state = state
    this.owner = owner
    this.listeners.tell()
  }
}

const isMutedIn =
  ({ muted }: PlaybackSettings) =>
  (drum: Instrument) =>
    muted.includes(switchOf(drum))

/** The samples that are needed to play all of it, also what is muted now and can be heard again meanwhile. */
function samplesOf({ written }: Timeline, { set }: SoundSource, { ctx }: Sound): string[] {
  return samplesToDecode(set, written.flatMap(({ strokes }) => strokes), ctx.sampleRate)
}
