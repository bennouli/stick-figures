import { type RefObject, useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'

/**
 * The room a paper's area has for a page, kept up to date, and how thick the browser's scrollbars are,
 * read from the `ScrollbarProbe` inside the area. The room is the area less the room of an upright
 * scrollbar, whether one is showing or not: otherwise a page that fits would change the room it was
 * fitted to once its sheet grows longer. No size until the area is laid out.
 */
export function useRoom(area: RefObject<HTMLElement | null>, scrollbars: RefObject<HTMLElement | null>) {
  const [measured, setMeasured] = useState({ room: { width: 0, height: 0 }, scrollbar: 0 })
  useLayoutEffect(() => {
    const el = area.current
    const probe = scrollbars.current
    if (!el || !probe) return
    const measure = () => {
      const scrollbar = Math.max(0, probe.offsetWidth - probe.clientWidth)
      const room = { width: el.clientWidth - scrollbar, height: el.clientHeight }
      setMeasured((was) => (was.scrollbar === scrollbar && was.room.width === room.width && was.room.height === room.height ? was : { room, scrollbar }))
    }
    // Measured before the first paint, so the page never shows at another scale first.
    measure()
    // And drawn again before the next paint when the area changes: a sidebar that turns out to float
    // gives the area its width back only after that first measure.
    const observer = new ResizeObserver(() => flushSync(measure))
    observer.observe(el)
    return () => observer.disconnect()
  }, [area, scrollbars])
  return measured
}
