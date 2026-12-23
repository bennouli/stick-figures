import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { measureNotation } from '../measureNotation'

// alphaTab is stood in for by a layout that knows the notations a test names: how wide each of its bars is
// inside a line and as the first bar of one. It lays out what its settings ask for at once, as alphaTab
// does without its worker. The time is the stand-in's too: it passes only while a layout is made.

/** What the stand-in knows of a notation, in px: where the staff starts, and each bar's widths. */
interface Notation {
  x: number
  inLine: number[]
  atLineStart: number[]
  /** The number of the bar that alphaTab throws at when a layout begins with it, if there is one. */
  throwsAt?: number
  /** How long alphaTab takes for each layout, in ms. No time if it is not said. */
  takes?: number
}

const fake = vi.hoisted(() => {
  function emitter() {
    let handlers: (() => void)[] = []
    return { on: (handler: () => void) => void handlers.push(handler), trigger: () => handlers.forEach((handler) => handler()) }
  }
  /** By notation. One that is not here is never laid out to the end, and `'broken'` is one alphaTab cannot draw. */
  const notations = new Map<string, Notation | 'broken'>()
  const instances: AlphaTabApi[] = []
  /** The time as the measuring reads it, in ms. */
  const clock = { now: 0 }
  class AlphaTabApi {
    asked: string[] = []
    /** Every layout made: the number of the bar it began with, and how many bars it was to hold (all of them if not positive). */
    layouts: { startBar: number; barCount: number }[] = []
    /** The most layouts that were being made at one time: more than one if a layout was begun before the one before it had ended. */
    mostAtOnce = 0
    private beingMade = 0
    /** Whether the host stood in the document, in a frame that nobody sees, when the notation was handed over. */
    unseen = false
    destroyed = false
    error = emitter()
    postRenderFinished = emitter()
    uiFacade = { canRender: true, canRenderChanged: emitter() }
    renderer: { boundsLookup: unknown } = { boundsLookup: null }
    host: HTMLElement
    settings: { core: { enableLazyLoading?: boolean }; display: { layoutMode?: string; startBar?: number; barCount?: number } }
    /** The settings alphaTab lays out with: those it was made with, until it is told that they changed. */
    private display: AlphaTabApi['settings']['display']
    private notation: Notation | 'broken' | undefined
    constructor(host: HTMLElement, settings: AlphaTabApi['settings']) {
      this.host = host
      this.settings = settings
      this.display = { ...settings.display }
      instances.push(this)
    }
    tex(text: string) {
      this.asked.push(text)
      this.unseen = this.host.isConnected && this.host.closest('[aria-hidden="true"]') !== null
      this.notation = notations.get(text)
      this.render()
    }
    updateSettings() {
      this.display = { ...this.settings.display }
    }
    render() {
      const notation = this.notation
      if (notation === undefined) return
      if (notation === 'broken') return this.error.trigger()
      const { startBar = 1, barCount = -1 } = this.display
      this.layouts.push({ startBar, barCount })
      clock.now += notation.takes ?? 0
      if (notation.throwsAt === startBar) throw new Error('alphaTab cannot lay this bar out')
      // One endless line from that bar on: the bar it begins with is at a line's start, the others inside it.
      const first = startBar - 1
      const widths = notation.inLine.slice(first, barCount > 0 ? first + barCount : undefined).map((inLine, i) => (i === 0 ? notation.atLineStart[first] : inLine))
      this.renderer.boundsLookup = { staffSystems: [{ realBounds: { x: notation.x }, bars: widths.map((w, i) => ({ index: first + i, realBounds: { w } })) }] }
      // alphaTab says that a layout is finished while it is still making it.
      this.mostAtOnce = Math.max(this.mostAtOnce, ++this.beingMade)
      this.postRenderFinished.trigger()
      this.beingMade--
    }
    destroy() {
      this.destroyed = true
    }
  }
  return { notations, instances, clock, AlphaTabApi }
})
vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, LayoutMode: { Horizontal: 'horizontal' } }))
vi.mock('../alphaTabSettings', () => ({ alphaTabSettings: () => ({ core: {}, display: {} }), SCORE_HIDDEN: [] }))

beforeEach(() => {
  fake.notations.clear()
  fake.instances.length = 0
  fake.clock.now = 0
  vi.useFakeTimers()
  vi.spyOn(performance, 'now').mockImplementation(() => fake.clock.now)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** The unseen frames alphaTab lays out in that are still in the document. */
const frames = () => document.body.querySelectorAll('[aria-hidden="true"]').length
/** Until what follows at once has happened, and nothing that waits for a turn of its own. */
const untilNothingFollows = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('measureNotation', () => {
  it('lays the notation out on one endless line, out of sight, and then each bar from the third on as the first of a line', async () => {
    fake.notations.set('four bars', { x: 35, inLine: [200, 150, 340, 90], atLineStart: [200, 182, 372, 122] })
    // The third bar at a line's start with the fourth beside it, where they need more than the first two do
    // on the first line: with 35 px on each side of the staff, and 1 px for alphaTab's rounding.
    expect(await measureNotation('four bars', 1)).toBe(372 + 90 + 70 + 1)

    // One instance was given the notation once and laid it out three times. Not the second bar at a
    // line's start: it never starts one.
    expect(fake.instances).toHaveLength(1)
    const [alphaTab] = fake.instances
    expect(alphaTab.asked).toEqual(['four bars'])
    expect(alphaTab.unseen).toBe(true)
    expect(alphaTab.settings.display.layoutMode).toBe('horizontal')
    expect(alphaTab.layouts).toEqual([
      { startBar: 1, barCount: -1 },
      { startBar: 3, barCount: 1 },
      { startBar: 4, barCount: 1 },
    ])
    // Laid out only: alphaTab paints what comes into view, and nothing in the frame does.
    expect(alphaTab.settings.core.enableLazyLoading).toBe(true)
    expect(alphaTab.destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it("gives a bar the room it needs at a line's start itself, however much more that is than for the other bars", async () => {
    // The third bar is 80 px wider at a line's start, the others 35 px: as a bar of a kind nobody has looked at might be.
    fake.notations.set('four bars', { x: 30, inLine: [300, 250, 250, 240], atLineStart: [300, 285, 330, 275] })
    // 330 + 240 for the third and fourth bar. With 35 px for every bar it would be the first two: 300 + 250.
    expect(await measureNotation('four bars', 1)).toBe(330 + 240 + 60 + 1)
  })

  it('begins no layout inside another, however many bars there are: alphaTab says that a layout is finished from within it, and one begun there would lie as deep as the notation is long', async () => {
    const widths = Array.from({ length: 40 }, () => 100)
    fake.notations.set('forty bars', { x: 35, inLine: widths, atLineStart: widths.map((width) => width + 30) })
    expect(await measureNotation('forty bars', 1)).toBe(130 + 100 + 70 + 1)
    expect(fake.instances[0].mostAtOnce).toBe(1)
  })

  it('lets whatever else waits have its turn once the layouts have followed each other for 50 ms, and then goes on', async () => {
    const widths = Array.from({ length: 6 }, () => 100)
    fake.notations.set('six bars', { x: 35, inLine: widths, atLineStart: widths.map((width) => width + 30), takes: 30 })
    let width: number | null | undefined
    void measureNotation('six bars', 1).then((measured) => (width = measured))
    const [alphaTab] = fake.instances
    // The whole notation and the third bar take 60 ms. The fourth bar waits for a turn of its own.
    await untilNothingFollows()
    expect(alphaTab.layouts).toHaveLength(2)
    // In that turn the fourth bar and the fifth, which is 60 ms again.
    vi.advanceTimersByTime(0)
    await untilNothingFollows()
    expect(alphaTab.layouts).toHaveLength(4)
    expect(width).toBeUndefined()
    vi.advanceTimersByTime(0)
    await untilNothingFollows()
    expect(alphaTab.layouts).toHaveLength(5)
    expect(width).toBe(130 + 100 + 70 + 1)
    expect(alphaTab.mostAtOnce).toBe(1)
  })

  it('is what the one bar needs for a notation of one bar', async () => {
    fake.notations.set('one bar', { x: 35, inLine: [300], atLineStart: [300] })
    expect(await measureNotation('one bar', 1.5)).toBe(Math.ceil(300 + 70 + 1.5))
    expect(fake.instances[0].layouts).toEqual([{ startBar: 1, barCount: -1 }])
  })

  it('is what the two bars need side by side for a notation of two, which is laid out once: neither bar is anywhere else', async () => {
    fake.notations.set('two bars', { x: 35, inLine: [300, 200], atLineStart: [300, 250] })
    expect(await measureNotation('two bars', 1)).toBe(300 + 200 + 70 + 1)
    expect(fake.instances[0].layouts).toEqual([{ startBar: 1, barCount: -1 }])
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('has no width for notation that alphaTab cannot draw', async () => {
    fake.notations.set('broken', 'broken')
    expect(await measureNotation('broken', 1.2)).toBeNull()
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('has no width for notation that alphaTab throws at in a later layout, and leaves nothing behind', async () => {
    fake.notations.set('breaks at the fourth bar', { x: 35, inLine: [200, 150, 340, 90], atLineStart: [200, 182, 372, 122], throwsAt: 4 })
    expect(await measureNotation('breaks at the fourth bar', 1)).toBeNull()
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('begins no further layout once alphaTab has said that it cannot draw the notation, though one waited for its turn', async () => {
    const widths = Array.from({ length: 6 }, () => 100)
    fake.notations.set('six bars', { x: 35, inLine: widths, atLineStart: widths.map((width) => width + 30), takes: 30 })
    const width = measureNotation('six bars', 1)
    const [alphaTab] = fake.instances
    await untilNothingFollows()
    alphaTab.error.trigger()
    expect(await width).toBeNull()
    vi.advanceTimersByTime(0)
    await untilNothingFollows()
    expect(alphaTab.layouts).toHaveLength(2)
    expect(alphaTab.destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('gives up on a layout that does not finish, which is no answer about the notation, and leaves nothing behind', async () => {
    const outcome = measureNotation('slow', 1.3).then(
      (width) => ({ width }),
      (error: unknown) => ({ error }),
    )
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await outcome).toEqual({ error: expect.any(Error) })
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('gives up between two layouts as well, begins none after that, and leaves nothing behind', async () => {
    const widths = Array.from({ length: 6 }, () => 100)
    fake.notations.set('six bars', { x: 35, inLine: widths, atLineStart: widths.map((width) => width + 30), takes: 30 })
    const outcome = measureNotation('six bars', 1).then(
      (width) => ({ width }),
      (error: unknown) => ({ error }),
    )
    const [alphaTab] = fake.instances
    await untilNothingFollows()
    // The fourth bar has its turn, and the time is up before the fifth is begun.
    vi.advanceTimersByTime(10_000)
    expect(await outcome).toEqual({ error: expect.any(Error) })
    await untilNothingFollows()
    expect(alphaTab.layouts).toHaveLength(3)
    expect(alphaTab.destroyed).toBe(true)
    expect(frames()).toBe(0)
  })
})
