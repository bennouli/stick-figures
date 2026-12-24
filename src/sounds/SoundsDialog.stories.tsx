import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { SoundsDialog } from './SoundsDialog'
import { BUILT_IN } from './builtIn'
import { chooseSoundSet } from './store/chosen'
import { soundSetStore } from './store/soundSetStore'

const meta = {
  title: 'Sounds/SoundsDialog',
  component: SoundsDialog,
  // The dialog covers the screen: on a docs page each story gets its own frame.
  parameters: { docs: { story: { inline: false, height: '24rem' } } },
  args: { open: true, onOpenChange: fn() },
  beforeEach: () => chooseSoundSet(BUILT_IN.id),
} satisfies Meta<typeof SoundsDialog>

export default meta
type Story = StoryObj<typeof meta>

/** Without an imported set there is only the one that comes with the app. */
export const OnlyBuiltIn: Story = {}

const NAMES = ['Practice room', 'The kit from the rehearsal studio in the old brewery, all microphones']

/** With imported sets, one of them chosen, and a name that is longer than its row. */
export const Imported: Story = {
  beforeEach: async () => {
    const ids: string[] = []
    for (const name of NAMES) {
      const added = await soundSetStore().add(async () => ({ name, drums: {} }))
      if (added.ended !== 'no-room') ids.push(added.set.id)
    }
    chooseSoundSet(ids[0])
    // The browser keeps the sets, so they go again when the story does.
    return async () => {
      for (const id of ids) await soundSetStore().remove(id)
    }
  },
}
