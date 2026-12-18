import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

const renderModal = (open = true) => {
  const onClose = vi.fn()
  render(
    <Modal open={open} onClose={onClose} title="Exercise settings">
      <button>Inside</button>
    </Modal>,
  )
  return onClose
}

describe('Modal', () => {
  it('shows a dialog named by its title', () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: 'Exercise settings' })).toBeTruthy()
  })

  it('renders nothing while closed', () => {
    renderModal(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes on Escape', async () => {
    const onClose = renderModal()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('closes on a click on the dimmed backdrop', async () => {
    const onClose = renderModal()
    await userEvent.click(screen.getByTestId('modal-backdrop'))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('stays open on a click inside the dialog', async () => {
    const onClose = renderModal()
    await userEvent.click(screen.getByRole('button', { name: 'Inside' }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('can be an alertdialog', () => {
    render(
      <Modal open onClose={() => {}} title="Discard unsaved changes?" role="alertdialog">
        text
      </Modal>,
    )
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeTruthy()
  })
})
