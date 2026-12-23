import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { TupletIcon } from '../editor/TupletIcon'
import { IconButton } from './IconButton'

const meta = {
  title: 'UI/IconButton',
  component: IconButton,
  // One story passes an element, which the control cannot edit.
  argTypes: { children: { control: false } },
  args: { label: 'Exercise settings', children: '⚙', className: 'min-h-11 px-3 py-1.5 text-xl leading-none', onClick: fn() },
} satisfies Meta<typeof IconButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Round: Story = { args: { round: true, className: 'size-11 text-xl leading-none' } }

export const Primary: Story = { args: { variant: 'primary' } }

export const Disabled: Story = { args: { label: 'Undo', children: '↶', disabled: true } }

/** An icon drawn with the notation font (Leland), as on the editor's toolbar. */
export const NotationIcon: Story = {
  args: { label: '3-tuplet', children: <TupletIcon n={3} />, className: 'h-14 min-w-14 px-2' },
}
