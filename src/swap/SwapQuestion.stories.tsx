import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { SwapQuestion } from './SwapQuestion'

const device = { content: null, savedAt: new Date(2026, 11, 21, 18, 4).getTime() }
const inAccount = new Date(2026, 11, 22, 9, 30).getTime()

const meta = {
  title: 'Swap/SwapQuestion',
  component: SwapQuestion,
  // The question covers the screen: on a docs page each story gets its own frame.
  parameters: { docs: { story: { inline: false, height: '24rem' } } },
  args: {
    name: 'Paradiddle',
    swap: { device, account: { content: null, savedAt: inAccount } },
    onOpenAccounts: fn(),
    onOpenDevices: fn(),
    onDiscard: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof SwapQuestion>

export default meta
type Story = StoryObj<typeof meta>

/** The account has a version too: three choices. */
export const BothVersions: Story = {}

/** The account deleted it, and still knows when: two choices. */
export const DeletedOnAnotherDevice: Story = { args: { swap: { device, account: null, deletedAt: inAccount } } }

/** The account deleted it and has no trace of that left. */
export const DeletedWithNoTrace: Story = { args: { swap: { device, account: null, deletedAt: null } } }

/** A name that needs more than one line. */
export const LongName: Story = { args: { name: 'Warm-up for the long weekend, with the paradiddles that never get any faster' } }
