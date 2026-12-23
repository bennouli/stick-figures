import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { fn } from 'storybook/test'
import { Button } from './Button'
import { Popover, type PopoverProps } from './Popover'

/** The popover's place in the app: next to its trigger, inside a `relative` wrapper. */
function PopoverWithTrigger({ open: initial, onClose, ...props }: PopoverProps) {
  const [open, setOpen] = useState(initial)
  return (
    <span className="relative inline-flex">
      <Button className="min-h-11 px-4" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(true)}>
        Subdivision
      </Button>
      <Popover
        {...props}
        open={open}
        onClose={() => {
          setOpen(false)
          onClose()
        }}
      />
    </span>
  )
}

const meta = {
  title: 'UI/Popover',
  component: Popover,
  // Its backdrop covers the screen: on a docs page each story gets its own frame.
  parameters: { docs: { story: { inline: false, height: '14rem' } } },
  // The stories pass elements as children, which the object control cannot edit.
  argTypes: { align: { control: 'inline-radio', options: ['start', 'center'] }, children: { control: false } },
  args: {
    open: true,
    onClose: fn(),
    role: 'menu',
    'aria-label': 'Subdivision',
    children: ['1', '2', '3', '4'].map((n) => (
      <Button key={n} variant="raised" role="menuitem" className="size-14 text-lg">
        {n}
      </Button>
    )),
  },
  // Keyed, so the `open` control restarts the story's own state.
  render: (args) => <PopoverWithTrigger key={String(args.open)} {...args} />,
} satisfies Meta<typeof Popover>

export default meta
type Story = StoryObj<typeof meta>

export const AlignStart: Story = {}

export const AlignCenter: Story = { args: { align: 'center' } }

/** Near a side of the screen the panel moves sideways to stay on it. */
export const AtScreenEdge: Story = {
  parameters: { layout: 'fullscreen' },
  args: { align: 'center' },
  render: (args) => (
    <div className="flex justify-end">
      <PopoverWithTrigger key={String(args.open)} {...args} />
    </div>
  ),
}

export const StartsClosed: Story = { args: { open: false } }
