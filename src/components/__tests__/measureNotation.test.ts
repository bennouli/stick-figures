import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { measureNotation } from '../measureNotation'
import { leastWidth } from '../notationWidth'

// alphaTab is stood in for: a drawing finishes when the test says so, with the lines the test gives it.

interface Line {
  x: number
  bars: number[]
}

const fake = vi.hoisted(() => {
  function emitter() {
    let handlers: (() => void)[] = []
    return { on: (handler: () => void) => void handlers.push(handler), trigger: () => handlers.forEach((handler) => handler()) }
  }
  const instances: AlphaTabApi[] = []
  class AlphaTabApi {
    asked: string[] = []
    destroyed = false
    error = emitter()
    postRenderFinished = emitter()
    uiFacade = { canRender: true, canRenderChanged: emitter() }
    renderer: { boundsLookup: unknown } = { boundsLookup: null }
    host: HTMLElement
    settings: { display: { layoutMode?: string; barsPerRow?: number } }
    constructor(host: HTMLElement, settings: AlphaTabApi['settings']) {
      this.host = host
      this.settings = settings
      instances.push(this)
    }
    tex(text: string) {
      this.asked.push(text)
    }
    /** The drawing finishes with these lines. */
    drew(lines: { x: number; bars: number[] }[]) {
      this.renderer.boundsLookup = { staffSystems: lines.map(({ x, bars }) => ({ realBounds: { x }, bars: bars.map((w) => ({ realBounds: { w } })) })) }
      this.postRenderFinished.trigger()
    }
    destroy() {
      this.destroyed = true
    }
  }
  return { instances, AlphaTabApi }
})
vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, LayoutMode: { Horizontal: 'horizontal' } }))
vi.mock('../alphaTabSettings', () => ({ alphaTabSettings: () => ({ display: {} }), SCORE_HIDDEN: [] }))

beforeEach(() => {
  fake.instances.length = 0
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** Lets what waits on a finished drawing go on. */
const goOn = () => vi.advanceTimersByTimeAsync(0)
/** The unseen frames alphaTab draws in that are still in the document. */
const frames = () => document.body.querySelectorAll('[aria-hidden="true"]').length
/** A drawing of these lines by the instance that was made as the `n`th. */
const draw = (n: number, lines: Line[]) => fake.instances[n].drew(lines)

// The line start is measured once for each scale and then kept, so every test has a scale of its own.
describe('measureNotation', () => {
  it('draws the notation once on one endless line, out of sight, and gives what its bars need', async () => {
    const measured = measureNotation('two bars', 1)
    expect(fake.instances).toHaveLength(1)
    expect(fake.instances[0].asked).toEqual(['two bars'])
    expect(fake.instances[0].settings.display.layoutMode).toBe('horizontal')
    expect(frames()).toBe(1)

    draw(0, [{ x: 35, bars: [300, 250] }])
    // Two bars are always on the first line: no line start is measured for them.
    expect(await measured).toBe(leastWidth([300, 250], { lineStart: 0, sides: 70, scale: 1 }))
    expect(fake.instances).toHaveLength(1)
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('measures what a bar grows by at the start of a line once for each scale, for notation of three bars or more', async () => {
    const first = measureNotation('three bars', 1.1)
    draw(0, [{ x: 30, bars: [300, 250, 250] }])
    await goOn()
    // Two short drawings: the second bar inside a line, and at the start of a line.
    expect(fake.instances).toHaveLength(3)
    expect(fake.instances[2].settings.display.barsPerRow).toBe(1)
    draw(1, [{ x: 30, bars: [200, 180] }])
    draw(2, [{ x: 30, bars: [200] }, { x: 30, bars: [215] }])
    expect(await first).toBe(leastWidth([300, 250, 250], { lineStart: 35, sides: 60, scale: 1.1 }))

    const second = measureNotation('four bars', 1.1)
    draw(3, [{ x: 30, bars: [300, 250, 250, 400] }])
    expect(await second).toBe(leastWidth([300, 250, 250, 400], { lineStart: 35, sides: 60, scale: 1.1 }))
    expect(fake.instances).toHaveLength(4)
    expect(frames()).toBe(0)
  })

  it('has no width for notation that alphaTab cannot draw', async () => {
    const measured = measureNotation('broken', 1.2)
    fake.instances[0].error.trigger()
    expect(await measured).toBeNull()
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('gives up on a drawing that does not finish, which is no answer about the notation, and leaves nothing behind', async () => {
    const outcome = measureNotation('slow', 1.3).then(
      (width) => ({ width }),
      (error: unknown) => ({ error }),
    )
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await outcome).toEqual({ error: expect.any(Error) })
    expect(fake.instances[0].destroyed).toBe(true)
    expect(frames()).toBe(0)
  })

  it('measures the start of a line again after giving up on it', async () => {
    const slow = measureNotation('three bars', 1.4).then(
      (width) => ({ width }),
      (error: unknown) => ({ error }),
    )
    draw(0, [{ x: 30, bars: [300, 250, 250] }])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await slow).toEqual({ error: expect.any(Error) })
    expect(frames()).toBe(0)

    const later = measureNotation('three bars', 1.4)
    draw(3, [{ x: 30, bars: [300, 250, 250] }])
    await goOn()
    expect(fake.instances).toHaveLength(6)
    draw(4, [{ x: 30, bars: [200, 180] }])
    draw(5, [{ x: 30, bars: [200] }, { x: 30, bars: [220] }])
    expect(await later).toBe(leastWidth([300, 250, 250], { lineStart: 40, sides: 60, scale: 1.4 }))
  })
})
