import { AlphaTabApi, LayoutMode } from '@coderline/alphatab'
import { alphaTabSettings, SCORE_HIDDEN } from './alphaTabSettings'
import { leastWidth, type NotationWidths } from './notationWidth'

// Measures notation by having alphaTab lay it out where nobody sees it. Loaded with alphaTab, on demand.

/** A notation as alphaTab lays it out: how far in from the host's edge the staff starts, and its bars' natural widths, in px. */
interface Layout {
  x: number
  bars: NotationWidths
}

/**
 * How long laying a notation out may take, in ms, before it is given up on, as in a tab that cannot load its
 * fonts or on a slow first load. That says nothing about the notation, so it is not an answer but a failure
 * to answer.
 */
const GIVE_UP_AFTER = 10_000

/**
 * For how long, in ms, a notation's layouts follow each other without a break. Then whatever else waits
 * has its turn first: a tap is answered and the page is drawn. The layouts need the break themselves:
 * before each one alphaTab asks the browser how wide its host is, and with no break in between Chromium
 * often takes longer to say each time. A notation of 3000 bars then took 3 to 20 s, and takes half a
 * second with the breaks.
 */
const AT_A_STRETCH = 50

/** The unseen host's width, in px: alphaTab lays nothing out in a host without a size. An endless line is as long as its bars, whatever it is. */
const WIDE = 4000

/**
 * Has alphaTab lay `tex` out, out of sight, and gives its bars' natural widths. `null` if alphaTab cannot
 * draw it. Rejects if the layout was given up on.
 *
 * Every layout is one endless line, which alphaTab's horizontal layout neither stretches nor presses. The
 * first holds the whole notation: its first bar has its clef and time signature, each other bar is as
 * wide as it is inside a line after the bar before it. Then each bar from the third on is laid out again
 * as the first bar of a line, which is where it has a clef: how much wider that makes a bar depends on
 * the bar and on the one before it, so it is found for each of them and not assumed. The second bar is
 * not among them: it never starts a line (see `leastWidth`).
 */
function layOutUnseen(tex: string, scale: number): Promise<Layout | null> {
  return new Promise((resolve, reject) => {
    // The host has a size and its frame cuts it off.
    const frame = document.createElement('div')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'
    const host = frame.appendChild(document.createElement('div'))
    host.style.width = `${WIDE}px`
    document.body.append(frame)

    const settings = alphaTabSettings(scale, SCORE_HIDDEN)
    settings.display.layoutMode = LayoutMode.Horizontal
    // Only the layout is wanted. alphaTab paints a part of a score once that part comes into view, and
    // nothing in this frame does.
    settings.core.enableLazyLoading = true
    const api = new AlphaTabApi(host, settings)
    let done = false
    const end = (settle: () => void) => {
      if (done) return
      done = true
      clearTimeout(givingUp)
      api.destroy()
      frame.remove()
      settle()
    }
    const finish = (layout: Layout | null) => end(() => resolve(layout))
    const givingUp = setTimeout(() => end(() => reject(new Error(`alphaTab did not lay the notation out within ${GIVE_UP_AFTER / 1000} s`))), GIVE_UP_AFTER)
    api.error.on(() => finish(null))
    /** Has alphaTab do something it may throw at: the notation is then one it cannot draw. Does nothing once the measuring has ended. */
    const attempt = (work: () => void) => {
      if (done) return
      try {
        work()
      } catch {
        finish(null)
      }
    }
    let stretchBegan = 0
    /**
     * Has alphaTab make the next layout once the one it is making has returned. Not from within that one,
     * which is where alphaTab says that it is finished: each layout would be begun inside the one before
     * it, and a long notation would be deeper than the stack is.
     */
    const afterThisLayout = (layOut: () => void) => {
      if (performance.now() - stretchBegan < AT_A_STRETCH) return queueMicrotask(() => attempt(layOut))
      setTimeout(() => {
        stretchBegan = performance.now()
        attempt(layOut)
      })
    }

    let x = 0
    let inLine: number[] = []
    /** The bars from the third on, each as the first bar of a line. */
    const atLineStart: number[] = []
    api.postRenderFinished.on(() => {
      const line = api.renderer.boundsLookup?.staffSystems[0]
      const begins = line?.bars[0]
      if (!line || !begins) return finish(null)
      // Which layout this is, the line says itself: the one that begins with the first bar holds them all.
      if (begins.index === 0) {
        x = line.realBounds.x
        inLine = line.bars.map((bar) => bar.realBounds.w)
      } else {
        atLineStart[begins.index - 2] = begins.realBounds.w
      }
      // All but the first two bars have their width at a line's start: nothing is left to lay out.
      if (atLineStart.length >= inLine.length - 2) {
        const [first, second, ...rest] = inLine
        return finish({ x, bars: { first, second, rest: rest.map((width, i) => ({ inLine: width, atLineStart: atLineStart[i] })) } })
      }
      // The next bar alone, as the first of the line. The same instance lays it out: it has read the notation.
      const next = atLineStart.length + 3
      afterThisLayout(() => {
        api.settings.display.startBar = next
        api.settings.display.barCount = 1
        api.updateSettings()
        api.render()
      })
    })
    const start = () => {
      stretchBegan = performance.now()
      attempt(() => api.tex(tex))
    }
    // As in Score: only once alphaTab has checked its fonts, or it lays out again at every later font report.
    if (api.uiFacade.canRender) start()
    else api.uiFacade.canRenderChanged.on(start)
  })
}

/**
 * The least width, in px, of a host in which alphaTab draws `tex` at `scale` with no bar pressed together
 * and no line of one bar but the last. `null` if alphaTab cannot draw it. Rejects if the layout was given
 * up on: the notation can then be measured again.
 * One unseen alphaTab instance lays the notation out, once as a whole and once more for each bar from the
 * third on, and paints nothing.
 */
export async function measureNotation(tex: string, scale: number): Promise<number | null> {
  const layout = await layOutUnseen(tex, scale)
  return layout && leastWidth(layout.bars, { sides: 2 * layout.x, scale })
}
