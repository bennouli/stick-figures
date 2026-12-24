import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Popover } from '../Popover'

const renderPopover = (open = true) => {
  const onClose = vi.fn()
  render(
    <>
      <button>Outside</button>
      <Popover open={open} onClose={onClose} role="menu" aria-label="Tuplet division">
        <button role="menuitemradio" aria-checked>
          3
        </button>
      </Popover>
    </>,
  )
  return onClose
}

describe('Popover', () => {
  it('shows its content with the given role and label', () => {
    renderPopover()
    expect(screen.getByRole('menu', { name: 'Tuplet division' })).toBeTruthy()
  })

  it('renders nothing while closed', () => {
    renderPopover(false)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('closes on Escape', async () => {
    const onClose = renderPopover()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('closes when pressing outside it', async () => {
    const onClose = renderPopover()
    await userEvent.pointer({ keys: '[MouseLeft]', target: screen.getByTestId('popover-backdrop') })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('waits for the release outside, so the same tap does not reach what is underneath', () => {
    const onClose = renderPopover()
    fireEvent.pointerDown(screen.getByTestId('popover-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stays open when only the release of the press that opened it lands outside', () => {
    const onClose = renderPopover()
    fireEvent.pointerUp(screen.getByTestId('popover-backdrop'))
    fireEvent.click(screen.getByTestId('popover-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('gives the focus back to its trigger once something in it was picked', async () => {
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Trigger</button>
          <Popover open={open} onClose={() => setOpen(false)}>
            <button onClick={() => setOpen(false)}>Pick</button>
          </Popover>
        </>
      )
    }
    render(<Page />)
    await userEvent.click(screen.getByRole('button', { name: 'Trigger' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pick' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Trigger' }))
  })

  describe('near a screen edge', () => {
    afterEach(() => vi.restoreAllMocks())
    it.each([
      ['left', { left: -50, right: 290 }, '58px'],
      ['right', { left: 800, right: 1100 }, '-84px'],
      ['no', { left: 100, right: 400 }, '0px'],
    ])('%s edge: moves just enough to stay on screen', (_, rect, shift) => {
      // jsdom's window is 1024 px wide and lays nothing out.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect)
      renderPopover()
      expect(screen.getByRole('menu').style.marginLeft).toBe(shift)
    })
  })

  it('measures from its natural place each time, so running twice keeps the shift', () => {
    const rect = function (this: HTMLElement) {
      const left = -50 + (parseFloat(this.style.marginLeft) || 0)
      return { left, right: left + 340 } as DOMRect
    }
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(rect)
    render(
      <StrictMode>
        <Popover open onClose={() => {}} role="menu" />
      </StrictMode>,
    )
    spy.mockRestore()
    expect(screen.getByRole('menu').style.marginLeft).toBe('58px')
  })

  it('stays open when pressing inside it', async () => {
    const onClose = renderPopover()
    await userEvent.click(screen.getByRole('menuitemradio'))
    expect(onClose).not.toHaveBeenCalled()
  })
})
