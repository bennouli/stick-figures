import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Popover } from './Popover'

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

  it('stays open when pressing inside it', async () => {
    const onClose = renderPopover()
    await userEvent.click(screen.getByRole('menuitemradio'))
    expect(onClose).not.toHaveBeenCalled()
  })
})
