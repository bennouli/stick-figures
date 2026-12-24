import { useEffect, useRef, useState } from 'react'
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

const OVER_PAGE = ['menu', 'dialog', 'alertdialog'].map(role)
/** What lies over the page while it is open. Its focus can be lost to the page, as when the button that had it goes away. */
const OPEN_OVER_PAGE = OVER_PAGE.map((selector) => `${selector}:not([hidden])`).join(', ')

/**
 * Notes in `reached` which elements were reached with the keyboard, until they are clicked or tapped. Only then the browser
 * shows the focus. That is asked as soon as something gets it: Chrome and Safari show the focus of what was clicked too,
 * once a key is pressed, so on the key itself it is too late.
 *
 * A popover or a dialog that closes hands the focus back, and after Escape the browser shows it. That says nothing of how
 * the button was reached, so what is known of it stays as it was.
 */
function watchFocus(reached: Set<Element>, signal: AbortSignal) {
  let wasOverPage = false
  let isTabbing = false
  const gets = (element: Element) => {
    const isHandedBack = wasOverPage && !isTabbing
    wasOverPage = element.closest(OVER_PAGE.join(', ')) !== null
    if (!element.matches(':focus-visible')) reached.delete(element)
    else if (!isHandedBack) reached.add(element)
  }
  if (document.activeElement) gets(document.activeElement)
  // On the way down, before anything reacts to them.
  const listening = { capture: true, signal }
  document.addEventListener('focusin', ({ target }) => gets(target as Element), listening)
  document.addEventListener('keydown', ({ key }) => void (isTabbing = key === 'Tab'), listening)
  const onPointerDown = ({ target }: PointerEvent) => {
    isTabbing = false
    const button = (target as Element).closest(BUTTON)
    if (button) reached.delete(button)
  }
  document.addEventListener('pointerdown', onPointerDown, listening)
}

/**
 * The button that was clicked before would show the focus from now on, as if Space were for it. It gets the focus anew and
 * not shown, so that Tab goes on from there: Safari would begin at the top of the page after a mere `blur`. A browser that
 * does not know `focusVisible` may show it all the same.
 */
function hideFocus(button: HTMLElement) {
  button.blur()
  button.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
}

/**
 * The space bar plays and stops, and cancels the loading, as a press of the Play button does (rule P10). It is left
 * to whatever has the focus and needs it, and to whatever is open over the page. For a screen with one `usePlayback`.
 */
export function useSpaceBar({ state, play, stop }: Pick<PlaybackControls, 'state' | 'play' | 'stop'>) {
  const [reached] = useState(() => new Set<Element>())
  useEffect(() => {
    const end = new AbortController()
    watchFocus(reached, end.signal)
    return () => {
      end.abort()
      reached.clear()
    }
  }, [reached])

  /** Whether Space is held down and was taken for playback. */
  const held = useRef(false)
  useEffect(() => {
    const isTaken = ({ target }: KeyboardEvent) =>
      target instanceof Element && (target.closest(TAKES_SPACE) !== null || (reached.has(target) && target.closest(BUTTON) !== null))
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
      if (event.target instanceof HTMLElement && event.target.closest(BUTTON)) {
        hideFocus(event.target)
        reached.delete(event.target)
      }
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
  }, [reached, state, play, stop])
}
