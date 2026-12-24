import type { Meta, StoryObj } from '@storybook/react-vite'
import { ClickSwitch } from './ClickSwitch'

const meta = {
  title: 'Playback/ClickSwitch',
  component: ClickSwitch,
  args: { onToggle: () => {} },
} satisfies Meta<typeof ClickSwitch>

export default meta
type Story = StoryObj<typeof meta>

export const Off: Story = { args: { on: false } }

export const On: Story = { args: { on: true } }

/** As in the row on the Exercises page. */
export const Large: Story = { args: { on: true, className: 'h-13 rounded-xl bg-surface px-3 text-lg font-semibold' } }
