import type { Meta, StoryObj } from '@storybook/react-vite'
import { PlayButton } from './PlayButton'

const controls = { play: () => {}, stop: () => {} }

const meta = {
  title: 'Playback/PlayButton',
  component: PlayButton,
} satisfies Meta<typeof PlayButton>

export default meta
type Story = StoryObj<typeof meta>

export const Stopped: Story = { args: { playback: { ...controls, state: 'stopped' } } }

/** While the sounds are being loaded. A press cancels it. */
export const Loading: Story = { args: { playback: { ...controls, state: 'loading' } } }

export const Playing: Story = { args: { playback: { ...controls, state: 'playing' } } }

/** As in the header of the editor. Its text is still its name. */
export const IconOnly: Story = { args: { playback: { ...controls, state: 'stopped' }, iconOnly: true, className: 'h-11 w-10 rounded-xl' } }

/** As in the row on the Exercises page. */
export const Large: Story = { args: { playback: { ...controls, state: 'playing' }, className: 'h-13 min-w-28 rounded-xl px-3 text-lg font-semibold' } }
