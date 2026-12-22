import { useRef, useState } from 'react'

/**
 * How many of a sheet's items to draw so that none lies entirely below `cut`, a height of the sheet in
 * its own pixels. Where an item ends is known only once its notation is drawn, so the items are drawn
 * from the top, each after the one before it. Without a cut, all of them are drawn.
 *
 * `list` goes on the element whose children are the items' rows, in order; its offset parent must be
 * the sheet. `onDrawn` is called with an item's id each time its notation has been drawn.
 */
export function useItemsAbove(cut: number | undefined, ids: string[]) {
  const list = useRef<HTMLOListElement>(null)
  const drawn = useRef(new Set<string>())
  // The first item always reaches above the cut.
  const [count, setCount] = useState(1)

  const onDrawn = (id: string) => {
    drawn.current.add(id)
    if (cut === undefined || !list.current) return
    const rows = [...list.current.children] as HTMLElement[]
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

  return { list, shown: cut === undefined ? ids.length : Math.min(count, ids.length), onDrawn }
}
