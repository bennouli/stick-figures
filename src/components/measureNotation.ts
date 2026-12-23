import { AlphaTabApi, LayoutMode, type Settings } from '@coderline/alphatab'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { alphaTabSettings, SCORE_HIDDEN } from './alphaTabSettings'
import { leastWidth } from './notationWidth'

// Measures notation by having alphaTab draw it where nobody sees it. Loaded with alphaTab, on demand.

/** One line of a drawing: how far in from the host's edge the staff starts, and how wide each bar is, in px. */
interface Line {
  x: number
  bars: number[]
}

/** A drawing that never finishes, as in a tab that cannot load its fonts, counts as one that failed. */
const GIVE_UP_AFTER = 10_000

/**
 * Has alphaTab draw `tex` once, out of sight, and gives the lines it drew. `null` if it could not.
 * `adjust` changes the settings a score is drawn with.
 */
function drawUnseen(tex: string, scale: number, adjust: (settings: Settings) => void): Promise<Line[] | null> {
  return new Promise((resolve) => {
    // alphaTab does not draw into a host without a size, so the host has one and its frame cuts it off.
    const frame = document.createElement('div')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'
    const host = frame.appendChild(document.createElement('div'))
    host.style.width = `${WIDE}px`
    document.body.append(frame)

    const settings = alphaTabSettings(scale, SCORE_HIDDEN)
    adjust(settings)
    const api = new AlphaTabApi(host, settings)
    let done = false
    const finish = (lines: Line[] | null) => {
      if (done) return
      done = true
      clearTimeout(givingUp)
      api.destroy()
      frame.remove()
      resolve(lines)
    }
    const givingUp = setTimeout(() => finish(null), GIVE_UP_AFTER)
    api.error.on(() => finish(null))
    api.postRenderFinished.on(() => {
      const systems = api.renderer.boundsLookup?.staffSystems ?? []
      finish(systems.map((system) => ({ x: system.realBounds.x, bars: system.bars.map((bar) => bar.realBounds.w) })))
    })
    const draw = () => {
      try {
        if (!done) api.tex(tex)
      } catch {
        finish(null)
      }
    }
    // As in Score: only once alphaTab has checked its fonts, or it draws again at every later font report.
    if (api.uiFacade.canRender) draw()
    else api.uiFacade.canRenderChanged.on(draw)
  })
}

/** A host far wider than any bar: in it, a line that is not stretched has its bars at their natural widths. */
const WIDE = 4000

/**
 * The bars' natural widths: all on one endless line, which alphaTab's horizontal layout draws without
 * stretching or pressing anything. The first bar has its clef and time signature; each other bar is as
 * wide as it is inside a line after the bar before it.
 */
const onOneLine = (tex: string, scale: number) =>
  drawUnseen(tex, scale, (settings) => {
    settings.display.layoutMode = LayoutMode.Horizontal
  })

/**
 * A bar that is repeated, as most exercises are. How much a bar grows at a line's start depends on the bar
 * and on the one before it: by 28 to 34 units of the scale for every one of 26 kinds of bar after every
 * other (checked in a browser against what alphaTab itself needed), and by the most for a bar that opens
 * a repeat after one that closes one. So this is the bar measured, and no bar is given too little.
 */
const REPEATED: Exercise['measures'][number] = { repeatStart: true, repeatEnd: 2, voices: [[1, 2, 3, 4].map(() => ({ duration: 4, notes: [{ instrument: 'snare' }] }))] }
const TWO_BARS = toAlphaTex({ id: '', title: '', tempo: { start: 60 }, timeSignature: { beats: 4, unit: 4 }, measures: [REPEATED, REPEATED] })

/**
 * What a bar is wider by at most when it starts a line other than the first, at this scale: its clef.
 * Found once for each scale on two equal bars: the second inside a line, and at the start of a last
 * line, which alphaTab does not stretch.
 */
const lineStarts = new Map<number, Promise<number | null>>()
function lineStart(scale: number) {
  if (!lineStarts.has(scale)) {
    const inside = onOneLine(TWO_BARS, scale)
    const atStart = drawUnseen(TWO_BARS, scale, (settings) => {
      settings.display.barsPerRow = 1
    })
    lineStarts.set(
      scale,
      Promise.all([inside, atStart]).then(([inside, atStart]) => {
        const within = inside?.[0]?.bars[1]
        const starting = atStart?.[1]?.bars[0]
        return within === undefined || starting === undefined ? null : Math.max(0, starting - within)
      }),
    )
  }
  return lineStarts.get(scale)!
}

/**
 * The least width, in px, of a host in which alphaTab draws `tex` at `scale` with no bar pressed together
 * and no line of one bar but the last. `null` if alphaTab cannot draw it.
 * It draws the notation once out of sight, and for the first notation of three bars or more at a scale,
 * two short ones besides.
 */
export async function measureNotation(tex: string, scale: number): Promise<number | null> {
  const line = (await onOneLine(tex, scale))?.[0]
  if (!line || line.bars.length === 0) return null
  // The first two bars are always on the first line: only from the third on can a pair start a line.
  const clef = line.bars.length > 2 ? await lineStart(scale) : 0
  if (clef === null) return null
  return leastWidth(line.bars, { lineStart: clef, sides: 2 * line.x, scale })
}
