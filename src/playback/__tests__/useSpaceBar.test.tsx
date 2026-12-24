import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogTitle } from '../../components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { Switch } from '../../components/ui/switch'
import type { PlaybackState } from '../playback'
import { useSpaceBar } from '../useSpaceBar'

afterEach(() => vi.restoreAllMocks())

function onScreen(state: PlaybackState = 'stopped', children?: ReactNode) {
  const controls = { play: vi.fn(), stop: vi.fn() }
  function Page() {
    useSpaceBar({ state, ...controls })
    return <>{children}</>
  }
  return { ...controls, ...render(<Page />) }
}

describe('the space bar (rule P10)', () => {
  it.each<[PlaybackState, number, number]>([
    ['stopped', 1, 0],
    ['loading', 0, 1],
    ['playing', 0, 1],
  ])('while it is %s, plays %d times and stops %d times', (state, plays, stops) => {
    const { play, stop } = onScreen(state)
    // Not handled any further: the page does not scroll.
    expect(fireEvent.keyDown(document.body, { key: ' ' })).toBe(false)
    expect([play.mock.calls.length, stop.mock.calls.length]).toEqual([plays, stops])
  })

  it('held down is one press, and the page does not scroll', () => {
    const { play } = onScreen()
    expect(fireEvent.keyDown(document.body, { key: ' ', repeat: true })).toBe(false)
    expect(play).not.toHaveBeenCalled()
  })

  it.each(['ctrlKey', 'altKey', 'metaKey', 'shiftKey'])('with %s does nothing', (modifier) => {
    const { play } = onScreen()
    expect(fireEvent.keyDown(document.body, { key: ' ', [modifier]: true })).toBe(true)
    expect(play).not.toHaveBeenCalled()
  })

  const inFocus: Record<string, ReactNode> = {
    'a field': <input data-testid="focused" />,
    'a text area': <textarea data-testid="focused" />,
    'editable text': <div contentEditable suppressContentEditableWarning tabIndex={0} data-testid="focused" />,
    'a slider': <input type="range" data-testid="focused" />,
    'a button': <button type="button" data-testid="focused" />,
    'a switch': <Switch data-testid="focused" />,
    'an entry of a menu': <div role="menu"><div role="menuitem" tabIndex={0} data-testid="focused" /></div>,
    'text in a dialog': <div role="dialog"><p tabIndex={-1} data-testid="focused" /></div>,
  }
  it.each(Object.entries(inFocus))('is left to %s that has the focus', async (_what, focused) => {
    const { play } = onScreen('stopped', focused)
    screen.getByTestId('focused').focus()
    await userEvent.keyboard(' ')
    expect(play).not.toHaveBeenCalled()
  })

  /** jsdom takes every focus for one that is shown, so a test says it. What browsers do is tested in sound/spaceBar.spec.ts. */
  const showFocus = (isShown: boolean) => {
    vi.restoreAllMocks()
    const matches = Element.prototype.matches
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':focus-visible' ? isShown && this === document.activeElement : matches.call(this, selector)
    })
  }

  it('plays, and is no press of the button, when that has the focus because it was clicked', async () => {
    showFocus(false)
    const pressed = vi.fn()
    const { play } = onScreen('stopped', <button type="button" onClick={pressed} />)
    await userEvent.click(screen.getByRole('button'))
    await userEvent.keyboard(' ')
    expect([pressed.mock.calls.length, play.mock.calls.length]).toEqual([1, 1])
  })

  it('plays when the focused button was clicked after it was reached with the keyboard', async () => {
    const pressed = vi.fn()
    const { play } = onScreen('stopped', <button type="button" onClick={pressed} />)
    await userEvent.tab()
    await userEvent.click(screen.getByRole('button'))
    await userEvent.keyboard(' ')
    expect([pressed.mock.calls.length, play.mock.calls.length]).toEqual([1, 1])
  })

  describe('after settings are closed with Escape, which hands the focus back to their button', () => {
    const settings = (
      <Popover>
        <PopoverTrigger>Settings</PopoverTrigger>
        <PopoverContent>
          <Switch aria-label="Snare" />
        </PopoverContent>
      </Popover>
    )
    const close = async () => {
      await userEvent.click(await screen.findByRole('switch'))
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Settings' })))
      expect(screen.queryByRole('dialog')).toBeNull()
    }

    it('plays when that button was clicked', async () => {
      showFocus(false)
      const { play } = onScreen('stopped', settings)
      await userEvent.click(screen.getByRole('button'))
      // After Escape browsers show it.
      showFocus(true)
      await close()
      await userEvent.keyboard(' ')
      expect(play).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('opens them again when it was pressed with the keyboard', async () => {
      const { play } = onScreen('stopped', settings)
      await userEvent.tab()
      await userEvent.keyboard('{Enter}')
      await close()
      await userEvent.keyboard(' ')
      expect(await screen.findByRole('dialog')).toBeTruthy()
      expect(play).not.toHaveBeenCalled()
    })
  })

  it('does nothing while a dialog is open, also when that has lost the focus', async () => {
    const { play } = onScreen('stopped', <Dialog open><DialogContent><DialogTitle>Question</DialogTitle></DialogContent></Dialog>)
    await screen.findByRole('dialog')
    fireEvent.keyDown(document.body, { key: ' ' })
    expect(play).not.toHaveBeenCalled()
  })

  it('plays with the focus on a link, as after the page was opened from the tabs', async () => {
    const { play } = onScreen('stopped', <a href="#here">Exercises</a>)
    screen.getByRole('link').focus()
    await userEvent.keyboard(' ')
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('does nothing any more once the screen has gone', () => {
    const { play, unmount } = onScreen()
    unmount()
    fireEvent.keyDown(document.body, { key: ' ' })
    expect(play).not.toHaveBeenCalled()
  })
})
