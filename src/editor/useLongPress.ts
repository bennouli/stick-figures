import { type MouseEvent, type PointerEvent, useEffect, useRef } from 'react'

export const LONG_PRESS_MS = 450

/**
 * Tap vs. long press on one button. A press released early is a tap; held for `ms` it is a long
 * press (and the release does nothing). Leaving the button cancels. Right-click and the keyboard
 * (Enter/Space arrive as a click with detail 0) work too.
 */
export function useLongPress(onTap: () => void, onLong: () => void, ms = LONG_PRESS_MS) {
  const timer = useRef<number | null>(null)
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => cancel, [])

  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0) return
      // Touch captures the pointer; without letting go, sliding off the button sends no pointerleave.
      const target = e.target as Element
      if (target.hasPointerCapture?.(e.pointerId)) target.releasePointerCapture(e.pointerId)
      cancel()
      timer.current = window.setTimeout(() => {
        timer.current = null
        onLong()
      }, ms)
    },
    onPointerUp: () => {
      if (timer.current === null) return
      cancel()
      onTap()
    },
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      cancel()
      onLong()
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) onTap()
    },
  }
}
