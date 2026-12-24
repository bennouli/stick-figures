import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Instrument } from '../exercise/model'
import { changePlaybackSettings, playbackSettings, type PlaybackSettings } from '../playback/settings'
import { button, open, tap } from '../test/app'
import { imported } from '../test/importedSets'
import { METRONOME } from '../test/metronomeEngine'
import { own, storeOwn } from '../test/routines'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'

// The settings of playback beside Play, and the space bar, on the Exercises page. What the settings do to a run is in
// App.playback.test.tsx.

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))

beforeEach(standInSound)
beforeEach(async () => {
  localStorage.setItem(METRONOME, JSON.stringify({ bpm: 120 }))
  await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
})
afterEach(removeSound)

const settings = (changes: Partial<PlaybackSettings>) => act(() => changePlaybackSettings(changes))
const SOME_MUTED = 'Playback settings, some drums are muted'

async function openSettings(url = '/exercises/rock-8ths') {
  const page = open(url)
  await tap(/^Playback settings/)
  await screen.findByRole('dialog', { name: 'Playback settings' })
  return page
}
const toggle = (name: string) => screen.getByRole('switch', { name })
const isOn = (name: string) => toggle(name).getAttribute('aria-checked') === 'true'
/** Hidden, and so without a name, until it is measured: jsdom lays nothing out. */
const volume = () => screen.getByRole<HTMLInputElement>('slider', { hidden: true })
const drumNames = () => within(screen.getByRole('group', { name: 'Drums' })).queryAllByRole('switch').map((each) => each.closest('label')?.textContent)
const heard = (drum: Instrument) => sound.heard.filter(({ sample }) => sample === `${drum}-1-1`).length

describe('the settings of playback', () => {
  it('are all on at first, with the volume at 80 and the built-in sounds (rule P11)', async () => {
    await openSettings()
    expect(['Count-in', 'Loop', 'Kick', 'Snare', 'Hi-hat'].map(isOn)).toEqual([true, true, true, true, true])
    expect(volume().value).toBe('80')
    expect(button(/^Sounds/).textContent).toBe('SoundsBig Rusty Drums')
  })

  it('are changed there, and are there again after a reload (rule P11)', async () => {
    const page = await openSettings()
    await userEvent.click(toggle('Count-in'))
    // The name belongs to the switch, too.
    await userEvent.click(screen.getByText('Loop'))
    await userEvent.click(screen.getByText('Snare'))
    volume().focus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(playbackSettings()).toMatchObject({ countIn: false, loop: false, muted: ['snare'], volume: 0.7 })
    await page.reload()
    await tap(SOME_MUTED)
    expect(['Count-in', 'Loop', 'Kick', 'Snare'].map(isOn)).toEqual([false, false, true, false])
  })

  it('have a switch for each drum of the exercise, whatever voice it is in, and none for the others (rule P11)', async () => {
    const { exercise } = own('own-1', 'Mine')
    const notes = (...drums: Instrument[]) => drums.map((instrument) => ({ instrument }))
    const hands = [{ duration: 4 as const, notes: notes('crash', 'kick') }, { duration: 4 as const, notes: notes('snareRim'), grace: 1 as const, graceInstrument: 'tomFloor' as const }, { duration: 2 as const, notes: notes('hihatOpen', 'snare') }]
    storeOwn({ exercise: { ...exercise, measures: [{ voices: [hands, [{ duration: 1, notes: notes('kick') }]] }] } })
    await openSettings('/exercises/own-1')
    expect(drumNames()).toEqual(['Kick', 'Snare', 'Hi-hat', 'Floor tom', 'Crash'])
  })

  it('of an exercise without a note have no drums', async () => {
    storeOwn(own('own-1', 'Mine'))
    await openSettings('/exercises/own-1')
    expect(screen.queryByRole('group', { name: 'Drums' })).toBeNull()
    expect(toggle('Loop')).toBeTruthy()
  })

  it('mute a drum at once while it plays, and one press turns all on again (rules T6 and P11)', async () => {
    settings({ countIn: false })
    await openSettings()
    await userEvent.keyboard('{Escape}')
    await tap('Play')
    await screen.findByRole('button', { name: 'Stop' })
    await tap('Playback settings')
    await userEvent.click(toggle('Hi-hat'))
    const before = heard('hihat')
    await sound.pass(2)
    expect([heard('hihat'), heard('kick')]).toEqual([before, 3])
    expect(button(SOME_MUTED)).toBeTruthy()
    await tap('Turn all on')
    expect(isOn('Hi-hat')).toBe(true)
    await sound.pass(1)
    expect(heard('hihat')).toBeGreaterThan(before)
    expect(button('Playback settings')).toBeTruthy()
    // The focus stays, so that a space that follows is not one for the page.
    expect(document.activeElement).toBe(button('Turn all on'))
  })

  it('say that something is muted only where the exercise has it (rule P11)', () => {
    settings({ muted: ['ride'] })
    open('/exercises/rock-8ths')
    expect(button('Playback settings')).toBeTruthy()
    settings({ muted: ['ride', 'kick'] })
    expect(button(SOME_MUTED)).toBeTruthy()
  })
})

describe('the sounds', () => {
  it('are chosen in a dialog that lists the built-in ones first, and named in the settings (rules P11 and I1)', async () => {
    const mine = await imported('Mine')
    await openSettings()
    await tap(/^Sounds/)
    const dialog = await screen.findByRole('dialog', { name: 'Sounds' })
    const choices = within(dialog).getAllByRole('radio')
    expect(choices.map((each) => each.closest('label')?.textContent)).toEqual(['Big Rusty DrumsBuilt in', 'Mine'])
    expect(choices.map((each) => each.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    await userEvent.click(within(dialog).getByText('Mine'))
    expect(playbackSettings().soundSet).toBe(mine.id)
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(button('Playback settings'))
    await tap('Playback settings')
    expect(button(/^Sounds/).textContent).toBe('SoundsMine')
  })

  it('are the built-in ones when the chosen set has gone (rule K3)', async () => {
    settings({ soundSet: 'gone' })
    await openSettings()
    await tap(/^Sounds/)
    expect((await screen.findByRole('radio', { name: /Big Rusty Drums/ })).getAttribute('aria-checked')).toBe('true')
  })
})

describe('the space bar on the Exercises page (rule P10)', () => {
  it('plays and stops', async () => {
    open('/exercises/rock-8ths')
    await userEvent.keyboard(' ')
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeTruthy()
    await userEvent.keyboard(' ')
    expect(button('Play')).toBeTruthy()
  })

  it('on Play itself is one press and not two', async () => {
    open('/exercises/rock-8ths')
    button('Play').focus()
    await userEvent.keyboard(' ')
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('in the settings turns a switch and plays nothing', async () => {
    await openSettings()
    toggle('Loop').focus()
    await userEvent.keyboard(' ')
    expect(isOn('Loop')).toBe(false)
    expect(button('Play')).toBeTruthy()
  })
})
