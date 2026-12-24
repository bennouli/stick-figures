import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { SoundsDialog } from './SoundsDialog'
import { BUILT_IN } from './builtIn'
import { cancelImport, finishImport, importFiles } from './importing/importing'
import { chooseSoundSet } from './store/chosen'
import { soundSetStore } from './store/soundSetStore'

const meta = {
  title: 'Sounds/SoundsDialog',
  component: SoundsDialog,
  // The dialog covers the screen: on a docs page each story gets its own frame.
  parameters: { docs: { story: { inline: false, height: '24rem' } } },
  args: { open: true, onOpenChange: fn() },
  beforeEach: () => {
    chooseSoundSet(BUILT_IN.id)
    return cancelImport
  },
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

/** A sound file as short as can be: 16 bits, one channel, half of full level. */
function wav(): Blob {
  const FRAMES = 64
  const view = new DataView(new ArrayBuffer(44 + FRAMES * 2))
  const text = (at: number, letters: string) => [...letters].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + FRAMES * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 44100, true)
  view.setUint32(28, 88200, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, FRAMES * 2, true)
  for (let frame = 0; frame < FRAMES; frame++) view.setInt16(44 + frame * 2, frame % 2 ? -16384 : 16384, true)
  return new Blob([view])
}

/** A folder as the user chooses it. */
const folder = (name: string, files: Record<string, Blob>) =>
  Object.entries(files).map(([path, content]) => Object.defineProperty(new File([content], path.split('/').at(-1)!), 'webkitRelativePath', { value: `${name}/${path}` }))
const sounds = (...names: string[]) => Object.fromEntries(names.map((name) => [`${name}.wav`, wav()]))
const FOUND = ['Kick', 'Snare', 'Snare rimshot', 'Hi-hat closed', 'Hi-hat open', 'Tom high', 'Tom floor', 'Ride cymbal 20 inch', 'Crash 16 inch', 'Cowbell', 'Tambourine with the long name that a sample library can give it']

/** The drums of a library before it is stored: what was found for each, and what stands in for those without a sound. */
export const Drums: Story = { beforeEach: () => importFiles(folder('Practice room', sounds(...FOUND))) }

/** Without a kick and a snare it goes no further. */
export const DrumsWithoutKickAndSnare: Story = { beforeEach: () => importFiles(folder('Cymbals', sounds('Hi-hat closed', 'Crash', 'Cowbell'))) }

/** A library with several programs, of which one is chosen. */
export const SeveralPrograms: Story = {
  beforeEach: () => {
    const program = new Blob(['<region> key=36 sample=Kick.wav <region> key=38 sample=Snare.wav'])
    const names = ['Jazz', 'Jazz, brushes', 'Rock', 'Rock with all the microphones of the large room', 'Dry', 'Electronic', 'Funk', 'Reggae', 'Orchestra', 'Metal']
    return importFiles(folder('Collection', { ...Object.fromEntries(names.map((name) => [`${name}.sfz`, program])), ...sounds('Kick', 'Snare') }))
  },
}

/** A file that is of no use here. */
export const Refused: Story = { beforeEach: () => importFiles([new File(['%PDF-1.7'], 'manual.pdf')]) }

/** Imported and chosen, without the files that the browser cannot read. */
export const JustImported: Story = {
  beforeEach: async () => {
    const broken = new Blob(['no sound'])
    await importFiles(folder('Practice room', { ...sounds('Kick', 'Snare', 'Hi-hat closed'), 'Crash.wav': broken, 'Ride.wav': broken }))
    await finishImport()
    return async () => {
      for (const { id } of soundSetStore().sets() ?? []) await soundSetStore().remove(id)
    }
  },
}
