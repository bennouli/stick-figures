import { useLayoutEffect, useRef, useState } from 'react'

/**
 * How many of a sheet's items to draw so that none lies entirely below `cut`, a height of the sheet in
 * its own pixels. Where an item ends is known only once its notation is drawn, so the items are drawn
 * from the top, each after the one before it. Without a cut, all of them are drawn.
 *
 * `list` goes on the element whose children are the items' rows, in order; its offset parent must be
 * the sheet. `onDrawn` is called with an item's id each time its notation has been drawn. `laidOut` is
 * whatever the rows are laid out from, such as the routine: when it changes, the rows may have moved
 * though no notation was drawn again, as when a long note above them is gone.
 */
export function useItemsAbove(cut: number | undefined, ids: string[], laidOut: unknown) {
  const list = useRef<HTMLOListElement>(null)
  const drawn = useRef(new Set<string>())
  // The first item always reaches above the cut.
  const [count, setCount] = useState(1)

  /** Looks where the rows are now: those entirely below the cut go, and the next one comes if it reaches above it. */
  const measure = () => {
    if (cut === undefined || !list.current) return
    const rows = [...list.current.children] as HTMLElement[]
    if (rows.length === 0) return
    // An item that grew may have pushed later ones below the cut. They go, and with them their drawings.
    const below = rows.findIndex((row, i) => i > 0 && row.offsetTop >= cut)
    if (below > 0) {
      for (const gone of ids.slice(below)) drawn.current.delete(gone)
      return setCount(below)
    }
    // The next item starts under the last one, which ends where it does only once it is drawn.
    if (!rows.every((_, i) => drawn.current.has(ids[i]))) return
    const last = rows[rows.length - 1]
    const gap = Number.parseFloat(getComputedStyle(list.current).rowGap) || 0
    if (last.offsetTop + last.offsetHeight + gap < cut) setCount(rows.length + 1)
  }

  const onDrawn = (id: string) => {
    drawn.current.add(id)
    measure()
  }

  // Before the paint, so a row that has to go or to come is not seen in between.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new layout is a reason to look; `measure` is that render's own
  useLayoutEffect(measure, [laidOut])

  return { list, shown: cut === undefined ? ids.length : Math.min(count, ids.length), onDrawn }
}
