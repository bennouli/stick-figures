import type { Meta, StoryObj } from '@storybook/react-vite'
import type { Exercise, Instrument } from '@/exercise/model'
import { KIT } from '@/exercise/model'
import { PlaybackSettingsPopover } from './PlaybackSettingsPopover'
import { changePlaybackSettings } from './settings'

const exerciseOf = (...drums: Instrument[]): Exercise => ({
  id: 'story',
  title: 'Story',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: [{ voices: [[{ duration: 1, notes: drums.map((instrument) => ({ instrument })) }]] }],
})

const meta = {
  title: 'Playback/PlaybackSettingsPopover',
  component: PlaybackSettingsPopover,
  parameters: { layout: 'padded' },
  args: { exercise: exerciseOf('kick', 'snare', 'hihat'), className: 'size-13 rounded-xl' },
  // The settings are those of the device.
  beforeEach: () => changePlaybackSettings({ countIn: true, loop: true, muted: [], volume: 0.8 }),
} satisfies Meta<typeof PlaybackSettingsPopover>

export default meta
type Story = StoryObj<typeof meta>

export const NothingMuted: Story = {}

/** The mark says that something of this exercise is not heard. */
export const SomethingMuted: Story = { beforeEach: () => changePlaybackSettings({ muted: ['snare'] }) }

/** As many switches as there can be: on a low screen the settings scroll. */
export const EveryDrum: Story = {
  args: { exercise: exerciseOf(...(Object.keys(KIT) as Instrument[])) },
  beforeEach: () => changePlaybackSettings({ muted: ['hihatPedal', 'ride'], loop: false, volume: 0.4 }),
}
