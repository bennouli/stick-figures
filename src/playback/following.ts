import type { DrawnLine, Span } from './drawnNotation'

/**
 * Keeps the playhead in view by scrolling whatever the notation is in (rule H5): the page, a card, a paper that is
 * scaled, or one of them inside another. It knows nothing of the screen it is on. What stays at the edge of such an
 * area and covers it, as the row with Stop does (rule P13), is found by its `position: sticky`. For anything else
 * that lies over an area, the area says so with its `scroll-padding`, as the paper under the zoom control does.
 */

/** Room that is kept free around what is scrolled into view, in px. */
const MARGIN = 8
/** How far something may be moved without that counting as scrolled, in px: positions are rounded. */
const SLACK = 2
/** A glide counts as over when nothing has moved for this long, in ms, */
const GLIDE_MS = 1000
/** or this long after it has first come to where it goes. Turned back on its way, it runs past that a little. */
const SETTLES_MS = 300
/** Where the playhead is put when it has left the view sideways: this far into the view, so that what comes next is seen. */
const FROM_THE_LEFT = 0.15

const size = ({ from, to }: Span) => to - from
const isWithin = (inner: Span, outer: Span) => inner.from >= outer.from - 1 && inner.to <= outer.to + 1
const moved = ({ from, to }: Span, by: number): Span => ({ from: from + by, to: to + by })
const cut = ({ from, to }: Span, by: Span): Span => ({ from: Math.min(Math.max(from, by.from), by.to), to: Math.max(Math.min(to, by.to), by.from) })

/**
 * How far to scroll down so that the line of music that plays and the one after it are in view, 0 when they are.
 * The upper one then goes to the top, so that as much as possible of what comes is seen and the page moves
 * seldom. Where there is no room for both, it is the line that plays, and where there is none for that, its staff.
 */
export function wayToShow(playing: DrawnLine, after: Span | undefined, view: Span): number {
  const both = after ? { from: Math.min(playing.from, after.from), to: Math.max(playing.to, after.to) } : playing
  const wanted = [both, playing].find((span) => size(span) <= size(view)) ?? playing.staff
  // Of the line after it as much as there is room for, when it comes below.
  const showsMore = wanted !== both && after !== undefined && after.from > playing.from
  return isWithin(wanted, view) && !showsMore ? 0 : wanted.from - view.from
}

/** An area that can be scrolled, as it was left when it was last looked at. */
interface Area {
  /** Where it is scrolled to, or will be once it has glided there. */
  top: number
  left: number
  /** Its size and that of what is in it, to tell a change of the layout from somebody scrolling. */
  sizes: string
  /** Until when it is taken to glide there. */
  glidesUntil: number
  arrived: boolean
}

const isGliding = (area: Area | undefined, now: number) => area !== undefined && now < area.glidesUntil
const sizesOf = (el: Element) => [el.clientWidth, el.clientHeight, el.scrollWidth, el.scrollHeight].join()
const isAt = (el: Element, { top, left }: { top: number; left: number }) => Math.abs(el.scrollTop - top) <= SLACK && Math.abs(el.scrollLeft - left) <= SLACK

export class Following {
  /** A box whose top left corner is that of the notation, and that is scaled as it is. */
  private readonly box: HTMLElement
  /** Whether it may glide, or has to jump (rule H4). */
  private readonly glides: () => boolean
  private readonly areas = new Map<Element, Area>()
  private shown: { playing: DrawnLine; after?: DrawnLine } | null = null
  /** From where to where the notation can be seen sideways, in its own px. */
  private seen: Span = { from: -Infinity, to: Infinity }
  /** The layout has changed, or may have: what is known of the areas is out of date. */
  private outdated = true
  private stopped = false
  private readonly end = new AbortController()
  private readonly resizes = new ResizeObserver(() => (this.outdated = true))

  constructor(box: HTMLElement, glides: () => boolean) {
    this.box = box
    this.glides = glides
    // On the document, before they reach anything: which areas there are changes with the width of the screen.
    const listening = { capture: true, passive: true, signal: this.end.signal }
    document.addEventListener('scroll', ({ target }) => this.scrolled(target), listening)
    for (const hand of ['wheel', 'touchmove'] as const) document.addEventListener(hand, ({ target }) => this.takenOver(target), listening)
    for (let el: Element | null = box; el; el = el.parentElement) this.resizes.observe(el)
  }

  /** Nothing is scrolled any more. */
  stop(): void {
    this.stopped = true
    this.end.abort()
    this.resizes.disconnect()
  }

  /** The notation was drawn again. */
  redrawn(): void {
    this.outdated = true
  }

  /** Has to be called once a frame. It looks at the layout only when something has changed. */
  show(playing: DrawnLine, after: DrawnLine | undefined, x: number): void {
    if (this.stopped) return
    const isSeen = this.shown?.playing === playing && this.shown.after === after && x >= this.seen.from && x <= this.seen.to
    if (isSeen && !this.outdated) return
    if (!this.outdated && this.isElsewhere()) return this.stop()
    this.shown = { playing, after }
    this.outdated = false
    this.scrollTo(playing, after, x)
  }

  private scrollTo(playing: DrawnLine, after: DrawnLine | undefined, x: number) {
    const box = this.box.getBoundingClientRect()
    const scale = box.width / this.box.offsetWidth || 1
    const down = ({ from, to }: Span): Span => ({ from: box.top + from * scale, to: box.top + to * scale })
    let lines: { playing: DrawnLine; after?: Span } = { playing: { ...down(playing), staff: down(playing.staff) }, after: after && down(after) }
    let at = box.left + x * scale
    this.seen = { from: -Infinity, to: Infinity }
    /** Where the notation begins once everything has been scrolled. */
    let left = box.left

    const before = new Map(this.areas)
    this.areas.clear()
    // From the inside out: an area is scrolled to where the ones in it will have put the lines.
    for (const { el, covered } of areasAround(this.box)) {
      const rect = el.getBoundingClientRect()
      const height = { from: rect.top + el.clientTop + covered.top + MARGIN, to: rect.top + el.clientTop + el.clientHeight - covered.bottom - MARGIN }
      const width = { from: rect.left + el.clientLeft, to: rect.left + el.clientLeft + el.clientWidth }

      const most = { top: Math.max(0, el.scrollHeight - el.clientHeight), left: Math.max(0, el.scrollWidth - el.clientWidth) }
      const top = Math.min(most.top, Math.max(0, el.scrollTop + wayToShow(lines.playing, lines.after, height)))
      const isInView = at >= width.from + MARGIN && at <= width.to - MARGIN
      const toLeft = isInView ? el.scrollLeft : Math.min(most.left, Math.max(0, el.scrollLeft + at - width.from - size(width) * FROM_THE_LEFT))

      const by = { down: el.scrollTop - top, right: el.scrollLeft - toLeft }
      const inside = (span: Span) => cut(moved(span, by.down), height)
      lines = { playing: { ...inside(lines.playing), staff: inside(lines.playing.staff) }, after: lines.after && inside(lines.after) }
      at += by.right
      left += by.right
      // At the end of the way there is nothing more to scroll to.
      if (toLeft > 1) this.seen.from = Math.max(this.seen.from, (width.from + MARGIN - left) / scale)
      if (toLeft < most.left - 1) this.seen.to = Math.min(this.seen.to, (width.to - MARGIN - left) / scale)

      const now = performance.now()
      // One that still glides is told also to stay where it is.
      const stays = isAt(el, { top, left: toLeft }) && !isGliding(before.get(el), now)
      this.areas.set(el, { top, left: toLeft, sizes: sizesOf(el), glidesUntil: stays ? 0 : now + GLIDE_MS, arrived: false })
      if (!stays) el.scrollTo({ top, left: toLeft, behavior: this.glides() ? 'smooth' : 'instant' })
    }
  }

  /** Something was scrolled. When it was neither done from here nor by a change of the layout, somebody did it by hand. */
  private scrolled(target: EventTarget | null) {
    const area = this.areas.get(target as Element)
    if (!area || this.outdated) return
    const el = target as Element
    const now = performance.now()
    if (isGliding(area, now)) {
      if (area.arrived) return
      area.arrived = isAt(el, area)
      area.glidesUntil = now + (area.arrived ? SETTLES_MS : GLIDE_MS)
    } else if (sizesOf(el) !== area.sizes) this.outdated = true
    else if (!isAt(el, area)) this.stop()
  }

  /** Whether an area is not where it was left: a glide never arrived, since somebody took the scrollbar or a key meanwhile. */
  private isElsewhere(): boolean {
    const now = performance.now()
    return [...this.areas].some(([el, area]) => !isGliding(area, now) && !isAt(el, area) && sizesOf(el) === area.sizes)
  }

  /** Somebody scrolls while it glides: the browser then lets go of the glide, and so does this. */
  private takenOver(target: EventTarget | null) {
    const now = performance.now()
    for (const [el, area] of this.areas) if (isGliding(area, now) && el.contains(target as Node)) return this.stop()
  }
}

/** The areas an element can be scrolled in, the innermost first, each with how much of it is covered by what lies over its edges. */
function areasAround(box: Element) {
  const areas: { el: Element; covered: { top: number; bottom: number } }[] = []
  let covered = { top: 0, bottom: 0 }
  for (let el = box; el.parentElement; el = el.parentElement) {
    for (const beside of el.parentElement.children) {
      const { position, top, bottom } = getComputedStyle(beside)
      if (beside === el || position !== 'sticky') continue
      const { height } = beside.getBoundingClientRect()
      // "auto" for the edge it does not stick to.
      if (top !== 'auto') covered.top = Math.max(covered.top, parseFloat(top) + height)
      if (bottom !== 'auto') covered.bottom = Math.max(covered.bottom, parseFloat(bottom) + height)
    }
    const style = getComputedStyle(el.parentElement)
    if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') continue
    // "auto" where there is none.
    covered.top = Math.max(covered.top, parseFloat(style.getPropertyValue('scroll-padding-top')) || 0)
    covered.bottom = Math.max(covered.bottom, parseFloat(style.getPropertyValue('scroll-padding-bottom')) || 0)
    areas.push({ el: el.parentElement, covered })
    covered = { top: 0, bottom: 0 }
  }
  return areas
}
