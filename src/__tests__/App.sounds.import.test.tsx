import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playbackSettings } from '../playback/settings'
import { cancelImport, importFiles, importing } from '../sounds/importing/importing'
import { soundSetStore } from '../sounds/store/soundSetStore'
import { button, notices, open, tap } from '../test/app'
import { imported, keysIn } from '../test/importedSets'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'
import { zipOf } from '../test/zip'

// The import of a sample library in the Sounds dialog, from the choice of a file to the set that is played. The readers
// have their own tests; here the libraries are zips of files whose names say which drum they are.

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))

/** While this is set, the files wait to be decoded. */
let hold: Promise<void> | undefined
let release = () => {}
function holdDecoding() {
  hold = new Promise((resolve) => void (release = resolve))
}
/** Decodes any file to a short click, but for those that say they are broken. */
class SilentOffline {
  sampleRate: number
  constructor(_channels: number, _length: number, sampleRate: number) {
    this.sampleRate = sampleRate
  }
  async decodeAudioData(bytes: ArrayBuffer) {
    await hold
    if (new TextDecoder().decode(bytes) === 'broken') throw new DOMException('Unable to decode audio data', 'EncodingError')
    return { sampleRate: this.sampleRate, numberOfChannels: 1, getChannelData: () => Float32Array.from([0.5, -0.5, 0.25, -0.25]) }
  }
}

let network: Awaited<ReturnType<typeof answerWithSounds>>
beforeEach(standInSound)
beforeEach(async () => {
  vi.stubGlobal('OfflineAudioContext', SilentOffline)
  network = await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
})
afterEach(async () => {
  hold = undefined
  release()
  act(cancelImport)
  removeSound()
  vi.restoreAllMocks()
})

const library = async (name: string, files: Record<string, string>) => new File([await zipOf(Object.entries(files).map(([path, content]) => ({ name: path, content })))], name)
const KIT_FILES = { 'kick.wav': 'a', 'snare.wav': 'b', 'hihat.wav': 'c', 'cowbell.wav': 'd' }
const kit = (name = 'Garage.zip', files: Record<string, string> = KIT_FILES) => library(name, files)

const dialog = () => screen.getByRole('dialog')
const inDialog = () => within(dialog())
async function openSounds(url = '/exercises/rock-8ths') {
  const page = open(url)
  await tap(/^Playback settings/)
  await tap(/^Sounds/)
  await screen.findByRole('dialog', { name: 'Sounds' })
  return page
}
const choose = (file: File) => userEvent.upload(screen.getByLabelText('File'), file)
const step = (name: string) => screen.findByRole('dialog', { name })
/** The row of a drum: its name and what is played for it. */
const rowOf = (drum: string) => within(screen.getByRole('list', { name: 'Drums' })).getAllByRole('listitem').find((row) => row.textContent?.startsWith(drum))?.textContent
const sets = async () => {
  await soundSetStore().settled()
  return soundSetStore().sets()?.map(({ name }) => name)
}
const checkedSet = () => inDialog().getAllByRole('radio').find((each) => each.getAttribute('aria-checked') === 'true')?.closest('label')?.textContent

describe('an import', () => {
  it('shows what was found for every drum, stores it, chooses it and says so (rules I1, I3 and I6)', async () => {
    await openSounds()
    const asked = network.mock.calls.length
    // An iPad greys out files whose ending it does not know, so all can be chosen.
    expect(screen.getByLabelText('File').hasAttribute('accept')).toBe(false)
    await choose(await kit())
    await step('Check the drums')
    expect(screen.getAllByRole('listitem')).toHaveLength(17)
    expect(rowOf('Kick')).toBe('Kickkick')
    expect(rowOf('Hi-hat open')).toBe('Hi-hat openNone, Hi-hat closed stands in')
    expect(rowOf('Crash')).toBe('CrashNone, stays silent')
    // Nothing is stored before the user has seen it.
    expect(await sets()).toEqual([])

    await tap('Import')
    await step('Sounds')
    expect((await screen.findByRole('status')).textContent).toBe('“Garage” is imported and is used from the next Play on.')
    expect(checkedSet()).toBe('Garage')
    expect(await sets()).toEqual(['Garage'])
    expect(playbackSettings().soundSet).toBe(soundSetStore().sets()?.[0].id)
    expect(network.mock.calls.length).toBe(asked)
  })

  it('gives a second import of the same library another name, and takes the one the user gives', async () => {
    await imported('Garage')
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    const name = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })
    expect(name.value).toBe('Garage (2)')
    await userEvent.clear(name)
    await userEvent.type(name, '  My  kit ')
    await tap('Import')
    await screen.findByText(/is imported/)
    expect(await sets()).toEqual(['Garage', 'My kit'])
  })

  it('lets one of several kits be chosen, looked for by name, and another one after it (rule I2)', async () => {
    const sfz = (kick: string) => `<region> key=36 sample=${kick}.wav <region> key=38 sample=snare.wav`
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`Kit ${index + 1}.sfz`, sfz('kick')]))
    await openSounds()
    await choose(await library('Kits.zip', { ...many, 'kick.wav': 'a', 'snare.wav': 'b' }))
    await step('Which sounds?')
    expect(screen.getAllByRole('listitem')).toHaveLength(12)
    await userEvent.type(screen.getByRole('searchbox'), '11 kit')
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    await userEvent.type(screen.getByRole('searchbox'), ' brass')
    expect(await screen.findByText('Nothing is called that.')).toBeTruthy()
    await userEvent.clear(screen.getByRole('searchbox'))
    await tap('Kit 11')
    await step('Check the drums')
    await tap('Back')
    await step('Which sounds?')
    await tap('Kit 3')
    await step('Check the drums')
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('Kit 3')
  })
})

describe('the drums of a library (rule I6)', () => {
  async function check(files?: Record<string, string>) {
    await openSounds()
    await choose(await kit('Garage.zip', files))
    await step('Check the drums')
  }

  it('can be given another sound or none, and the stand-in is named', async () => {
    await check()
    await tap(/^Snare\s*snare/)
    await step('Sound for Snare')
    expect(document.activeElement?.textContent).toBe('Sound for Snare')
    await userEvent.click(screen.getByRole('radio', { name: 'cowbell' }))
    await tap('Done')
    await step('Check the drums')
    expect(rowOf('Snare')).toBe('Snarecowbell')
    // Back to where the user was.
    expect(document.activeElement?.textContent).toBe('Snarecowbell')

    await tap(/^Hi-hat closed/)
    await userEvent.click(await screen.findByRole('radio', { name: /^None/ }))
    // Escape goes back one step, and does not close the dialog.
    await userEvent.keyboard('{Escape}')
    await step('Check the drums')
    expect(rowOf('Hi-hat closed')).toBe('Hi-hat closedNone, stays silent')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Hear Hi-hat closed' }).disabled).toBe(true)
  })

  it('cannot be imported without a kick and a snare, which it says', async () => {
    await check({ 'hihat.wav': 'c', 'cowbell.wav': 'd' })
    expect(rowOf('Kick')).toBe('KickNeeds a sound')
    const finish = button('Import')
    expect(finish.getAttribute('aria-disabled')).toBe('true')
    expect(document.getElementById(finish.getAttribute('aria-describedby')!)?.textContent).toBe('Give the kick and the snare a sound to go on. Nothing can stand in for them.')
    await userEvent.click(finish)
    expect(importing().step).toBe('drums')

    for (const drum of ['Kick', 'Snare']) {
      await tap(new RegExp(`^${drum}\\s*Needs`))
      await userEvent.click(await screen.findByRole('radio', { name: 'cowbell' }))
      await tap('Done')
      await step('Check the drums')
    }
    await tap('Import')
    expect(await screen.findByText(/is imported/)).toBeTruthy()
  })

  it('can be heard, each with its own sound or that of its stand-in, which stops playback', async () => {
    open('/exercises/rock-8ths')
    await tap('Play')
    await screen.findByRole('button', { name: 'Stop' })
    await tap(/^Playback settings/)
    await tap(/^Sounds/)
    await choose(await kit())
    await step('Check the drums')
    const strokes = () => sound.asked.filter(({ kind }) => kind === 'stroke').length
    const before = strokes()
    await tap('Hear Snare')
    await waitFor(() => expect(strokes()).toBe(before + 1))
    expect(screen.getByRole('button', { name: 'Play', hidden: true })).toBeTruthy()
    await tap('Hear Hi-hat open')
    await waitFor(() => expect(strokes()).toBe(before + 2))
  })

  it('say so when a sound cannot be read (rule I10)', async () => {
    await check({ ...KIT_FILES, 'crash.wav': 'broken' })
    await tap('Hear Crash')
    await waitFor(() => expect(rowOf('Crash')).toBe('Crashcrash cannot be read here'))
  })
})

describe('an import that does not get to its end', () => {
  it('is refused with the sentence for what is wrong, and another file can be chosen (rule I4)', async () => {
    await openSounds()
    await choose(new File(['%PDF-1.7'], 'manual.pdf'))
    const problem = await screen.findByRole('alert')
    expect(problem.textContent).toBe('No sounds were found in a format that can be read here.')
    expect(document.activeElement).toBe(problem)
    await choose(await library('Hostile.zip', { '../kick.wav': 'a' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe('No sounds were found in a format that can be read here.'))
    await choose(await kit())
    await step('Check the drums')
  })

  it('shows how far it is, and leaves nothing when it is cancelled (rule I8)', async () => {
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    holdDecoding()
    await tap('Import')
    await step('Importing “Garage”')
    expect(screen.getByRole('progressbar', { name: 'Import' })).toBeTruthy()
    await tap('Cancel')
    await step('Sounds')
    release()
    await waitFor(async () => expect(await keysIn('samples')).toEqual([]))
    expect(await keysIn('sets')).toEqual([])
    expect(checkedSet()).toBe('Big Rusty DrumsBuilt in')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('leaves nothing either when it is cancelled as the last of it is stored (rule I8)', async () => {
    const add = soundSetStore().add
    vi.spyOn(soundSetStore(), 'add').mockImplementation(async (...given) => {
      const added = await add(...given)
      act(cancelImport)
      return added
    })
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    await tap('Import')
    await step('Sounds')
    await waitFor(async () => expect(await keysIn('sets')).toEqual([]))
    expect(playbackSettings().soundSet).toBe('built-in')
  })

  it('names the files that could not be read and imports the rest (rule I10)', async () => {
    await openSounds()
    await choose(await kit('Garage.zip', { ...KIT_FILES, 'crash.wav': 'broken' }))
    await step('Check the drums')
    await tap('Import')
    expect((await screen.findByRole('status')).textContent).toBe('“Garage” is imported and is used from the next Play on.1 file could not be read here and was left out:crash.wav')
  })

  it('gives the set a name without marks that turn the text around it', async () => {
    await openSounds()
    await choose(await kit('Gar\u{202e}age\x07.zip'))
    await step('Check the drums')
    await tap('Import')
    expect((await screen.findByRole('status')).textContent).toBe('“Garage” is imported and is used from the next Play on.')
    expect(await sets()).toEqual(['Garage'])
  })

  it('goes back to the drums when the kick cannot be read, with the reason (rule I10)', async () => {
    await openSounds()
    await choose(await kit('Garage.zip', { ...KIT_FILES, 'kick.wav': 'broken' }))
    await step('Check the drums')
    await tap('Import')
    expect((await screen.findByRole('alert')).textContent).toBe('The library has no sound that can be read for the kick. “kick.wav” could not be read here.')
    expect(await sets()).toEqual([])
    // The user can take another sound for it.
    expect(rowOf('Kick')).toBe('Kickkick')
  })

  it('says when there is no room, and keeps nothing (rule K4)', async () => {
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...given) {
      if (this.transaction.db.name === 'stick-figures.sounds') throw new DOMException('No room', 'QuotaExceededError')
      return put.apply(this, given)
    })
    await tap('Import')
    expect((await screen.findByRole('alert')).textContent).toMatch(/^There is not enough room for these sounds on this device, so nothing was kept\./)
    expect(await sets()).toEqual([])
  })

  it('says when the browser stores nothing, so that the set is gone when the app is closed (rule K4)', async () => {
    const add = soundSetStore().add
    vi.spyOn(soundSetStore(), 'add').mockImplementation(async (...given) => ({ ...(await add(...given)), ended: 'memory' }) as Awaited<ReturnType<typeof add>>)
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    await tap('Import')
    expect((await screen.findByRole('status')).textContent).toContain('it is gone when you close the app')
  })
})

describe('closing the dialog', () => {
  it('lets an import go on, and a notice says that it is done (rule I8)', async () => {
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    holdDecoding()
    await tap('Import')
    await step('Importing “Garage”')
    await tap('Close')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Importing/ })).toBeNull())
    act(release)
    await waitFor(() => expect(notices()).toEqual(['“Garage” is imported and is used from the next Play on.']))
    expect(await sets()).toEqual(['Garage'])
  })

  it('keeps the drums that were being checked', async () => {
    await openSounds()
    await choose(await kit())
    await step('Check the drums')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Check the drums' })).toBeNull())
    await tap(/^Playback settings/)
    await tap(/^Sounds/)
    await step('Check the drums')
    expect(rowOf('Kick')).toBe('Kickkick')
  })

  it('has a notice say that an import failed, and shows why when it is opened again', async () => {
    open('/exercises/rock-8ths')
    await act(() => importFiles([new File(['nothing'], 'x.bin')]))
    await waitFor(() => expect(notices()).toEqual(['The import did not work. Open Sounds to see why.']))
    await tap(/^Playback settings/)
    await tap(/^Sounds/)
    expect((await screen.findByRole('alert')).textContent).toBe('No sounds were found in a format that can be read here.')
  })
})

describe('removing a set (rule K3)', () => {
  it('asks first, and playback goes back to the built-in sounds when it was the chosen one', async () => {
    const mine = await imported('Mine')
    await imported('Other')
    localStorage.clear()
    await openSounds()
    await userEvent.click(inDialog().getByText('Mine'))
    expect(playbackSettings().soundSet).toBe(mine.id)
    expect(screen.queryByRole('button', { name: 'Remove Big Rusty Drums' })).toBeNull()

    await tap('Remove Mine')
    const question = within(await screen.findByRole('alertdialog', { name: 'Remove “Mine”?' }))
    expect(question.getByText(/The drums are then played with Big Rusty Drums\./)).toBeTruthy()
    await userEvent.click(question.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await sets()).toEqual(['Mine', 'Other'])

    await tap('Remove Mine')
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await sets()).toEqual(['Other'])
    expect(playbackSettings().soundSet).toBe('built-in')
    expect(checkedSet()).toBe('Big Rusty DrumsBuilt in')
  })

  it('leaves the choice alone when another set is chosen', async () => {
    const mine = await imported('Mine')
    await imported('Other')
    await openSounds()
    await userEvent.click(inDialog().getByText('Mine'))
    await tap('Remove Other')
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect(await sets()).toEqual(['Mine']))
    expect(playbackSettings().soundSet).toBe(mine.id)
  })
})
