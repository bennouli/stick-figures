import { useEffect } from 'react'
import type { PlaybackControls } from './usePlayback'

/** What does something of its own with the space bar, or holds what does. A link does not: the page would only scroll. */
const TAKES_SPACE = [
  'input, textarea, select, button, summary, audio, video, [contenteditable]:not([contenteditable="false"])',
  ...['button', 'switch', 'checkbox', 'radio', 'slider', 'spinbutton', 'textbox', 'combobox', 'listbox', 'option', 'tab', 'treeitem'].map((role) => `[role="${role}"]`),
  ...['menu', 'menubar', 'dialog', 'alertdialog'].map((role) => `[role="${role}"]`),
].join(', ')

/** What lies over the page while it is open. Its focus can be lost to the page, as when the button that had it goes away. */
const OPEN_OVER_PAGE = ['menu', 'dialog', 'alertdialog'].map((role) => `[role="${role}"]:not([hidden])`).join(', ')

/**
 * The space bar plays and stops, and cancels the loading, as a press of the Play button does (rule P10). It is left
 * to whatever has the focus and needs it, and to whatever is open over the page. For a screen with one `usePlayback`.
 */
export function useSpaceBar({ state, play, stop }: Pick<PlaybackControls, 'state' | 'play' | 'stop'>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.defaultPrevented || event.isComposing) return
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest(TAKES_SPACE)) return
      if (document.querySelector(OPEN_OVER_PAGE)) return
      // Else the page scrolls.
      event.preventDefault()
      // Held down, it is still one press.
      if (event.repeat) return
      if (state === 'stopped') play()
      else stop()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [state, play, stop])
}
