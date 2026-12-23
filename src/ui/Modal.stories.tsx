import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { fn } from 'storybook/test'
import { Button } from './Button'
import { Modal, type ModalProps } from './Modal'

/** Keeps the open state, which the modal's owner holds in the app. */
function ModalWithTrigger({ open: initial, onClose, ...props }: ModalProps) {
  const [open, setOpen] = useState(initial)
  return (
    <>
      <Button className="min-h-11 px-4" onClick={() => setOpen(true)}>
        Open modal
      </Button>
      <Modal
        {...props}
        open={open}
        onClose={() => {
          setOpen(false)
          onClose()
        }}
      />
    </>
  )
}

const meta = {
  title: 'UI/Modal',
  component: Modal,
  // The backdrop covers the screen: on a docs page each story gets its own frame.
  parameters: { docs: { story: { inline: false, height: '28rem' } } },
  // The stories pass elements, which the object control cannot edit.
  argTypes: { children: { control: false } },
  args: { open: true, title: 'Exercise settings', onClose: fn(), children: null },
  // Keyed, so the `open` control restarts the story's own state.
  render: (args) => <ModalWithTrigger key={String(args.open)} {...args} />,
} satisfies Meta<typeof Modal>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    children: (
      <>
        <p className="text-fg-muted">Closes on Escape and on a click on the backdrop.</p>
        <Button variant="raised" className="min-h-11 px-4">
          Done
        </Button>
      </>
    ),
  },
}

export const Alert: Story = {
  args: {
    role: 'alertdialog',
    title: 'Delete this exercise?',
    children: (
      <div className="flex justify-end gap-3">
        <Button variant="raised" className="min-h-11 px-4">
          Cancel
        </Button>
        <Button variant="danger-solid" className="min-h-11 px-4 font-semibold">
          Delete
        </Button>
      </div>
    ),
  },
}

/** Content taller than the screen scrolls inside the dialog. */
export const Scrolling: Story = {
  args: {
    title: 'Legal',
    children: Array.from({ length: 30 }, (_, i) => (
      <p key={i} className="text-fg-muted">
        Paragraph {i + 1} of a long text.
      </p>
    )),
  },
}

export const StartsClosed: Story = { args: { open: false, children: <p className="text-fg-muted">Opened from the trigger.</p> } }
