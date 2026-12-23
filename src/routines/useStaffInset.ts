import { type RefObject, useEffect, useState } from 'react'

/** A staff line among the drawing's rectangles: long and hair-thin, unlike a stem or a bar line. Sizes in the drawing's own px. */
const isStaffLine = (width: number, height: number) => width > 50 && height < 3

/**
 * Lets text above notation start where the staff lines start. alphaTab draws the staff some way in from
 * the edge of its drawing, so the distance is measured on what it has drawn, each time it draws.
 * Gives how far the staff lines inside `paper` start to the right of `text`'s left edge, in `text`'s own px.
 * It depends on alphaTab drawing staff lines as svg rectangles; if that changes, the inset stays 0.
 *
 * `zoom` is the CSS zoom both are under, whatever its unit: when it changes the inset is measured again,
 * also where the notation is not drawn again.
 */
export function useStaffInset(paper: RefObject<HTMLElement | null>, text: RefObject<HTMLElement | null>, zoom: number) {
  const [inset, setInset] = useState(0)

  useEffect(() => {
    const measure = () => {
      if (!paper.current || !text.current) return
      const textBox = text.current.getBoundingClientRect()
      // Under a CSS zoom some browsers give rectangles in px of the screen and others in the element's
      // own px. The text's own width, which no browser zooms, tells which: all sizes are divided by this.
      const own = text.current.offsetWidth
      const zoomed = own > 0 && textBox.width > 0 ? textBox.width / own : 1
      const lines = [...paper.current.querySelectorAll('svg rect')].map((line) => line.getBoundingClientRect()).filter((line) => isStaffLine(line.width / zoomed, line.height / zoomed))
      // Nothing drawn at the moment: keep the inset, the notation is about to be drawn again.
      if (lines.length === 0) return
      const staff = Math.min(...lines.map((line) => line.left))
      setInset(Math.max(0, Math.round((staff - textBox.left) / zoomed)))
    }
    const drawn = new MutationObserver(measure)
    drawn.observe(paper.current!, { childList: true, subtree: true })
    measure()
    return () => drawn.disconnect()
  }, [paper, text, zoom])

  return inset
}
