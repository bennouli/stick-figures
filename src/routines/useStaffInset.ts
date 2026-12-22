import { type RefObject, useEffect, useState } from 'react'

/** A staff line among the drawing's rectangles: long and hair-thin, unlike a stem or a bar line. */
const isStaffLine = (box: DOMRect) => box.width > 50 && box.height < 3

/**
 * Lets text above notation start where the staff lines start. alphaTab draws the staff some way in from
 * the edge of its drawing, so the distance is measured on what it has drawn, each time it draws.
 * Gives how far the staff lines inside `paper` start to the right of `text`'s left edge, in px.
 * It depends on alphaTab drawing staff lines as svg rectangles; if that changes, the inset stays 0.
 */
export function useStaffInset(paper: RefObject<HTMLElement | null>, text: RefObject<HTMLElement | null>) {
  const [inset, setInset] = useState(0)

  useEffect(() => {
    const measure = () => {
      if (!paper.current || !text.current) return
      const lines = [...paper.current.querySelectorAll('svg rect')].map((line) => line.getBoundingClientRect()).filter(isStaffLine)
      // Nothing drawn at the moment: keep the inset, the notation is about to be drawn again.
      if (lines.length === 0) return
      const staff = Math.min(...lines.map((line) => line.left))
      setInset(Math.max(0, Math.round(staff - text.current.getBoundingClientRect().left)))
    }
    const drawn = new MutationObserver(measure)
    drawn.observe(paper.current!, { childList: true, subtree: true })
    measure()
    return () => drawn.disconnect()
  }, [paper, text])

  return inset
}
