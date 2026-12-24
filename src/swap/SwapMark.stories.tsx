import type { Meta, StoryObj } from '@storybook/react-vite'
import { Toggle } from '../ui/Toggle'
import { SwapMark } from './SwapMark'

const meta = {
  title: 'Swap/SwapMark',
  component: SwapMark,
} satisfies Meta<typeof SwapMark>

export default meta
type Story = StoryObj<typeof meta>

/** On its own, in the colour of the text around it. */
export const Default: Story = {}

const entry = 'flex w-64 items-center justify-between gap-2 px-4 py-3.5 text-left'

/** As on an entry of the Exercises list: one that is not selected, and one that is. */
export const OnAnEntry: Story = {
  render: () => (
    <div className="flex flex-col gap-1.5">
      <Toggle pressed={false} className={entry}>
        Paradiddle <SwapMark />
      </Toggle>
      <Toggle pressed className={entry}>
        Six-stroke roll <SwapMark />
      </Toggle>
    </div>
  ),
}

/** As beside a routine's name on its tile in the Routines catalog. */
export const BesideAName: Story = {
  render: () => (
    <span className="flex max-w-48 items-center gap-1.5">
      <span className="truncate font-semibold">Warm-up for the long weekend</span>
      <SwapMark />
    </span>
  ),
}
