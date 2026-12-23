import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from '../Modal'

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

  it('stays open when a press that began inside is released outside, as when selecting text', () => {
    const onClose = renderModal()
    const backdrop = screen.getByTestId('modal-backdrop')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Inside' }))
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('takes the focus, makes the app behind it inert, and gives both back', async () => {
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Settings</button>
          <Modal open={open} onClose={() => setOpen(false)} title="Exercise settings">
            <button>Inside</button>
          </Modal>
        </>
      )
    }
    const root = document.body.appendChild(document.createElement('div'))
    root.id = 'root'
    render(<Page />, { container: root })
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    expect(root.hasAttribute('inert')).toBe(true)
    await userEvent.keyboard('{Escape}')
    expect(root.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Settings' }))
    root.remove()
  })

  it('keeps the app inert until the last of two dialogs closes', () => {
    const root = document.body.appendChild(document.createElement('div'))
    root.id = 'root'
    const both = (second: boolean) => (
      <>
        <Modal open onClose={() => {}} title="Settings">
          text
        </Modal>
        <Modal open={second} onClose={() => {}} title="Discard?">
          text
        </Modal>
      </>
    )
    const { rerender } = render(both(true))
    rerender(both(false))
    expect(root.hasAttribute('inert')).toBe(true)
    root.remove()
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
