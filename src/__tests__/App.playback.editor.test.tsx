import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Cursor } from '../editor/sheet'
import type { Beat, Exercise, Instrument } from '../exercise/model'
import { changePlaybackSettings, type PlaybackSettings } from '../playback/settings'
import type { PlaybackControls } from '../playback/usePlayback'
import { deviceStore } from '../store/deviceStore'
import { changingUserSetting } from '../store/userSettings'
import { button, open, tap } from '../test/app'
import { METRONOME } from '../test/metronomeEngine'
import { storeOwn } from '../test/routines'
import { removeSound, sound, standInSound } from '../test/sound'
import { answerWithSounds, soundSetOf } from '../test/sounds'

// Playback in the editor, down to the browser's sound, which src/test/sound.ts stands in for. The exercise is at
// 120, so a beat is half a second and a bar of 4/4 two. The metronome is the user's, at 200.

// alphaTab does not run in jsdom: the sheet is a button for each bar that puts the cursor there.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({
  SheetSurface: ({ ex, cursor, onSelect, playback }: { ex: Exercise; cursor: Cursor; onSelect: (cursor: Cursor) => void; playback: PlaybackControls }) => (
    <section aria-label="Sheet" data-playback={playback.state}>
      {ex.measures.map((_, measure) => (
        <button key={measure} aria-current={cursor.measure === measure} onClick={() => onSelect({ measure, voice: 0, beat: 0 })}>
          Bar {measure + 1}
        </button>
      ))}
    </section>
  ),
}))

const hit = (duration: Beat['duration'], instrument: Instrument): Beat => ({ duration, notes: [{ instrument }] })
const rest = (duration: Beat['duration']): Beat => ({ duration, notes: [] })

/** Each of the three bars begins with another drum. */
const three: Exercise = {
  id: 'own-1',
  title: 'Three bars',
  tempo: { start: 120 },
  timeSignature: { beats: 4, unit: 4 },
  measures: (['kick', 'snare', 'hihat'] as const).map((drum) => ({ voices: [[hit(4, drum), rest(4), rest(2)]] })),
}

beforeEach(standInSound)
beforeEach(async () => {
  localStorage.setItem(METRONOME, JSON.stringify({ bpm: 200 }))
  await answerWithSounds(soundSetOf('kick', 'snare', 'hihat'))
})
afterEach(removeSound)

const settings = (changes: Partial<PlaybackSettings>) => act(() => changePlaybackSettings(changes))
const ms = (seconds: number) => Math.round(seconds * 1000)
/** When clicks are heard, in milliseconds after `from`. */
const clicks = (from = 0) => sound.heard.filter(({ kind, at }) => kind === 'click' && at > from).map(({ at }) => ms(at - from))
/** Which drums are heard, each with when, in milliseconds after `from`. */
const strokes = (from = 0) => sound.heard.filter(({ kind }) => kind === 'stroke').map(({ sample, at }) => [sample?.split('-')[0], ms(at - from)])
const isPlaying = () => screen.queryByRole('button', { name: 'Stop' }) !== null

/** Opens the editor with an exercise of the user's. */
async function edit(exercise: Exercise = three) {
  storeOwn({ exercise })
  const page = open(`/editor/${exercise.id}`)
  await screen.findByRole('button', { name: 'Play' })
  return page
}

/** Presses Play and waits until it plays. Gives the time it was pressed at. */
async function play() {
  const pressedAt = sound.now
  await tap('Play')
  await screen.findByRole('button', { name: 'Stop' })
  return pressedAt
}

describe('Play in the editor', () => {
  it('is in the header with the settings of playback, and plays at the tempo of the exercise', async () => {
    settings({ countIn: false, loop: false })
    await edit()
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('button', { name: 'Play' })).toBeTruthy()
    expect(header.getByRole('button', { name: 'Playback settings' })).toBeTruthy()
    const from = await play()
    await sound.pass(7)
    expect(strokes(from)).toEqual([['kick', 100], ['snare', 2100], ['hihat', 4100]])
    expect(isPlaying()).toBe(false)
  })

  it('starts at the bar of the cursor, goes back to it when it loops, and leaves the cursor there (rule P1)', async () => {
    settings({ countIn: false })
    await edit()
    await tap('Bar 2')
    const from = await play()
    await sound.pass(9)
    expect(strokes(from)).toEqual([['snare', 100], ['hihat', 2100], ['snare', 4100], ['hihat', 6100], ['snare', 8100]])
    await tap('Stop')
    expect(button('Bar 2').getAttribute('aria-current')).toBe('true')
    const again = await play()
    await sound.pass(1)
    expect(strokes(again).at(-1)).toEqual(['snare', 100])
  })

  it('goes on when the cursor moves, which holds from the next Play (rules P1 and H7)', async () => {
    settings({ countIn: false })
    await edit()
    const from = await play()
    await sound.pass(1)
    await tap('Bar 3')
    await sound.pass(2)
    expect(strokes(from)).toEqual([['kick', 100], ['snare', 2100]])
    await tap('Stop')
    const again = await play()
    await sound.pass(1)
    expect(strokes(again).at(-1)).toEqual(['hihat', 100])
  })

  it('counts in with a bar as the one at the cursor is written (rule P2)', async () => {
    await edit({ ...three, measures: [three.measures[0], { voices: [[hit(4, 'snare'), rest(4), rest(4)]], timeSignature: { beats: 3, unit: 4 } }] })
    await tap('Bar 2')
    const from = await play()
    await sound.pass(2)
    expect([clicks(from), strokes(from)]).toEqual([[100, 600, 1100], [['snare', 1600]]])
  })

  it('plays what is written now, saved or not', async () => {
    settings({ countIn: false })
    await edit()
    await tap('Snare')
    const from = await play()
    await sound.pass(1)
    expect(strokes(from)).toEqual([['kick', 100], ['snare', 100]])
  })

  it('keeps the beat through bars that are too short and too long (rule T1)', async () => {
    settings({ countIn: false, loop: false })
    deviceStore().change(changingUserSetting('autofill', false, 1))
    const quarters = (count: number, drum: Instrument) => Array.from({ length: count }, () => hit(4, drum))
    await edit({ ...three, measures: [{ voices: [quarters(1, 'kick')] }, { voices: [quarters(6, 'snare')] }, { voices: [quarters(1, 'hihat')] }] })
    const from = await play()
    await sound.pass(7)
    expect(strokes(from)).toEqual([['kick', 100], ['snare', 2100], ['snare', 2600], ['snare', 3100], ['snare', 3600], ['hihat', 4100]])
  })

  it('counts through an exercise in which nothing is written yet', async () => {
    settings({ loop: false })
    open('/editor')
    await screen.findByRole('button', { name: 'Play' })
    await play()
    await sound.pass(7)
    expect([clicks().length, strokes(), isPlaying()]).toEqual([4, [], false])
  })
})

describe('an exercise that asks for what cannot be played', () => {
  // The editors once stored whatever was typed as the tempo.
  it.each([0, -5, 100_000])('is played at the nearest tempo that there is: %s', async (start) => {
    await edit({ ...three, tempo: { start } })
    await play()
    await sound.pass(2)
    expect(isPlaying()).toBe(true)
    expect(clicks().length).toBeGreaterThan(0)
  })

  it('without a single bar has the one that the editor gives it', async () => {
    await edit({ ...three, measures: [] })
    await play()
    await sound.pass(3)
    expect([isPlaying(), clicks().length]).toEqual([true, 4])
  })
})

describe('playback in the editor stops', () => {
  /** Plays, does it, and gives what is heard after that. */
  async function heardAfter(doing: () => Promise<unknown>) {
    settings({ countIn: false })
    await play()
    await sound.pass(0.5)
    await doing()
    const from = sound.now
    expect(isPlaying()).toBe(false)
    await sound.pass(3)
    return sound.heard.filter(({ at }) => at > from)
  }

  it('when a note is written, and is not played again by itself (rule P9)', async () => {
    await edit()
    expect(await heardAfter(() => tap('Snare'))).toEqual([])
  })

  it('when an edit is undone or done again, also with the keyboard (rule P9)', async () => {
    await edit()
    await tap('Snare')
    expect(await heardAfter(() => tap('Undo'))).toEqual([])
    expect(await heardAfter(() => tap('Redo'))).toEqual([])
    expect(await heardAfter(() => userEvent.keyboard('{Control>}z{/Control}'))).toEqual([])
  })

  it('when the tempo of the exercise is changed (rule P9)', async () => {
    await edit()
    const slower = async () => {
      await tap('Exercise settings')
      const field = screen.getByRole('spinbutton', { name: 'Start tempo (BPM)' })
      await userEvent.clear(field)
      await userEvent.type(field, '90')
    }
    expect(await heardAfter(slower)).toEqual([])
  })

  it('when the editor is closed or left (rule P9)', async () => {
    const page = await edit()
    expect(await heardAfterLeaving(() => tap('Close editor'))).toEqual([])
    await page.goTo('/editor/own-1')
    await screen.findByRole('button', { name: 'Play' })
    expect(await heardAfterLeaving(() => tap('Metronome', 'link'))).toEqual([])
  })

  async function heardAfterLeaving(leaving: () => Promise<unknown>) {
    settings({ countIn: false })
    await play()
    await sound.pass(0.5)
    await leaving()
    const from = sound.now
    await sound.pass(3)
    return sound.heard.filter(({ at }) => at > from)
  }

  it('also while it still loads', async () => {
    sound.decoding = 'when let'
    await edit()
    await tap('Play')
    await screen.findByRole('button', { name: 'Loading sounds, press to cancel' })
    await tap('Snare')
    await sound.letDecode()
    await sound.pass(3)
    expect([button('Play') !== null, sound.heard]).toEqual([true, []])
  })
})

describe('playback in the editor goes on', () => {
  it('when the exercise is saved', async () => {
    await edit()
    await tap('Snare')
    await play()
    await tap('Save')
    await sound.pass(3)
    expect([button('Saved ✓') !== null, isPlaying()]).toEqual([true, true])
  })

  it('when a dialog is opened, and the settings of playback hold at once', async () => {
    settings({ countIn: false })
    await edit()
    const from = await play()
    await tap('Exercise settings')
    await tap('Done')
    await tap('Playback settings')
    await tap('Snare', 'switch')
    await sound.pass(5)
    expect(strokes(from)).toEqual([['kick', 100], ['hihat', 4100]])
  })
})

describe('the space bar in the editor', () => {
  it('neither plays nor stops (rule P10)', async () => {
    await edit()
    await userEvent.keyboard(' ')
    expect(isPlaying()).toBe(false)
    await play()
    act(() => (document.activeElement as HTMLElement).blur())
    await userEvent.keyboard(' ')
    expect(isPlaying()).toBe(true)
  })
})

describe('a click that is on in the editor', () => {
  /** The click is switched on on the Exercises page, and goes on in the editor. */
  async function editWithClick(exercise: Exercise = three) {
    storeOwn({ exercise })
    const page = open(`/exercises/${exercise.id}`)
    await tap('Click')
    await tap('Edit')
    await screen.findByRole('button', { name: 'Play' })
    await sound.pass(1)
    return page
  }

  it('starts again with the count-in at the tempo of the exercise, and goes on in time after Stop (rules P3 and P4)', async () => {
    await editWithClick()
    // At the user's 200 until then.
    expect(clicks().slice(0, 4)).toEqual([50, 350, 650, 950])
    const from = await play()
    await sound.pass(3.2)
    expect(clicks(from)).toEqual([100, 600, 1100, 1600, 2100, 2600, 3100])
    expect(strokes(from)).toEqual([['kick', 2100]])
    await tap('Stop')
    await sound.pass(2)
    expect(clicks(from)).toEqual([100, 600, 1100, 1600, 2100, 2600, 3100, 3600, 4100, 4600, 5100])
  })

  it('is at the user’s tempo again when the editor is left', async () => {
    await editWithClick()
    await play()
    await sound.pass(3)
    await tap('Close editor')
    await sound.pass(0.5)
    const from = sound.now
    await sound.pass(2)
    const after = clicks(from)
    expect(after.slice(1).map((at, i) => at - after[i])).toEqual(after.slice(1).map(() => 300))
  })

  it('has the beats that are written, before Play too (rule P7)', async () => {
    await editWithClick({ ...three, timeSignature: { beats: 6, unit: 8 }, measures: [{ voices: [[hit(2, 'kick'), rest(4)]] }] })
    // Eighths at 200.
    expect(clicks().slice(0, 4)).toEqual([50, 200, 350, 500])
  })
})
