import { useEffect, useRef } from 'react'
import type { PlaybackControls } from './usePlayback'

const role = (name: string) => `[role="${name}"]`

/** What Space is for, and what lies over the page with things of its own. */
const TAKES_SPACE = [
  'input, textarea, select, summary, audio, video, [contenteditable]:not([contenteditable="false"])',
  ...['checkbox', 'radio', 'slider', 'spinbutton', 'textbox', 'combobox', 'listbox', 'option', 'tab', 'treeitem', 'menu', 'menubar', 'dialog', 'alertdialog'].map(role),
].join(', ')

/**
 * What Space presses. It is only pressed when it was reached with the keyboard: a click leaves the focus on it too, and
 * whoever clicks Next and then hits the space bar wants to hear the exercise. A link is none: the page would only scroll.
 */
const BUTTON = ['button', role('button'), role('switch')].join(', ')

/** What lies over the page while it is open. Its focus can be lost to the page, as when the button that had it goes away. */
const OPEN_OVER_PAGE = ['menu', 'dialog', 'alertdialog'].map((name) => `${role(name)}:not([hidden])`).join(', ')

/** The element that has the focus, if it got it with the keyboard: only then the browser shows the focus. */
const reachedWithKeys = () => (document.activeElement?.matches(':focus-visible') ? document.activeElement : null)

/**
 * The space bar plays and stops, and cancels the loading, as a press of the Play button does (rule P10). It is left
 * to whatever has the focus and needs it, and to whatever is open over the page. For a screen with one `usePlayback`.
 */
export function useSpaceBar({ state, play, stop }: Pick<PlaybackControls, 'state' | 'play' | 'stop'>) {
  // Asked as soon as something gets the focus. Chrome and Safari show the focus of what was clicked too, once a key is
  // pressed, so on the key itself it is too late.
  const reached = useRef<Element | null>(null)
  useEffect(() => {
    const onFocus = () => void (reached.current = reachedWithKeys())
    onFocus()
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])

  /** Whether Space is held down and was taken for playback. */
  const held = useRef(false)
  useEffect(() => {
    const isTaken = ({ target }: KeyboardEvent) =>
      target instanceof Element && (target.closest(TAKES_SPACE) !== null || (target === reached.current && target.closest(BUTTON) !== null))
    // Not for the browser, which would scroll the page or press the button, and not for the button's own code, which
    // reacts when the key is let go. That is why this listens on the way down to the button.
    const take = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.isComposing) return
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
      if (isTaken(event) || document.querySelector(OPEN_OVER_PAGE)) return
      take(event)
      // Held down, it is still one press.
      if (event.repeat) return
      held.current = true
      if (state === 'stopped') play()
      else stop()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !held.current) return
      held.current = false
      take(event)
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('keyup', onKeyUp, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('keyup', onKeyUp, true)
    }
  }, [state, play, stop])
}
