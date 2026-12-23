import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { measureNotation } from '../measureNotation'

// alphaTab is stood in for by a layout that knows the notations a test names: how wide each of its bars is
// inside a line and as the first bar of one. It lays out what its settings ask for at once, as alphaTab
// does without its worker.

/** What the stand-in knows of a notation, in px: where the staff starts, and each bar's widths. */
interface Notation {
  x: number
  inLine: number[]
  atLineStart: number[]
}

const fake = vi.hoisted(() => {
  function emitter() {
    let handlers: (() => void)[] = []
    return { on: (handler: () => void) => void handlers.push(handler), trigger: () => handlers.forEach((handler) => handler()) }
  }
  /** By notation. One that is not here is never laid out to the end, and `'broken'` is one alphaTab cannot draw. */
  const notations = new Map<string, Notation | 'broken'>()
  const instances: AlphaTabApi[] = []
  class AlphaTabApi {
    asked: string[] = []
    /** Every layout made: the number of the bar it began with, and how many bars it was to hold (all of them if not positive). */
    layouts: { startBar: number; barCount: number }[] = []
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
      // One endless line from that bar on: the bar it begins with is at a line's start, the others inside it.
      const first = startBar - 1
      const widths = notation.inLine.slice(first, barCount > 0 ? first + barCount : undefined).map((inLine, i) => (i === 0 ? notation.atLineStart[first] : inLine))
      this.renderer.boundsLookup = { staffSystems: [{ realBounds: { x: notation.x }, bars: widths.map((w, i) => ({ index: first + i, realBounds: { w } })) }] }
      this.postRenderFinished.trigger()
    }
    destroy() {
      this.destroyed = true
    }
  }
  return { notations, instances, AlphaTabApi }
})
vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, LayoutMode: { Horizontal: 'horizontal' } }))
vi.mock('../alphaTabSettings', () => ({ alphaTabSettings: () => ({ core: {}, display: {} }), SCORE_HIDDEN: [] }))

beforeEach(() => {
  fake.notations.clear()
  fake.instances.length = 0
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** The unseen frames alphaTab lays out in that are still in the document. */
const frames = () => document.body.querySelectorAll('[aria-hidden="true"]').length

describe('measureNotation', () => {
  it('lays the notation out on one endless line, out of sight, and then each bar after the first as the first of a line', async () => {
    fake.notations.set('three bars', { x: 35, inLine: [200, 150, 340], atLineStart: [200, 182, 372] })
    // The third bar at a line's start, where it needs more than the first two do on the first line: with
    // 35 px on each side of the staff, and 1 px for alphaTab's rounding.
    expect(await measureNotation('three bars', 1)).toBe(372 + 70 + 1)

    // One instance was given the notation once and laid it out three times.
    expect(fake.instances).toHaveLength(1)
    const [alphaTab] = fake.instances
    expect(alphaTab.asked).toEqual(['three bars'])
    expect(alphaTab.unseen).toBe(true)
    expect(alphaTab.settings.display.layoutMode).toBe('horizontal')
    expect(alphaTab.layouts).toEqual([
      { startBar: 1, barCount: -1 },
      { startBar: 2, barCount: 1 },
      { startBar: 3, barCount: 1 },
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

  it('is what the one bar needs for a notation of one bar', async () => {
    fake.notations.set('one bar', { x: 35, inLine: [300], atLineStart: [300] })
    expect(await measureNotation('one bar', 1.5)).toBe(Math.ceil(300 + 70 + 1.5))
  })

  it('has no width for notation that alphaTab cannot draw', async () => {
    fake.notations.set('broken', 'broken')
    expect(await measureNotation('broken', 1.2)).toBeNull()
    expect(fake.instances[0].destroyed).toBe(true)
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
})
