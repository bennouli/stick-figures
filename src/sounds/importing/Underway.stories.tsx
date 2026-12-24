import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Making, Reading } from './Underway'

/** The steps of the Sounds dialog in which the app is at work and the user waits. */
const meta = {
  title: 'Sounds/Underway',
  component: Making,
  parameters: { docs: { story: { inline: false, height: '24rem' } } },
  args: { name: 'The kit from the rehearsal studio', focus: { current: null }, onCancel: fn() },
  decorators: [
    (Story) => (
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <Story />
        </DialogContent>
      </Dialog>
    ),
  ],
} satisfies Meta<typeof Making>

export default meta
type Story = StoryObj<typeof meta>

/** How long it takes to read the files is not known. */
export const FilesAreRead: Story = { render: (args) => <Reading {...args} /> }

/** Before the first sample. */
export const GettingReady: Story = {}

export const HalfDone: Story = { args: { takes: { done: 88, of: 176 } } }
