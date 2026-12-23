import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hearing } from '../account/decision'
import { useConfirmLeave } from '../lib/useConfirmLeave'
import { type DeviceStep, forgettingAccount } from '../store/device'
import { connectedNow, signedInAs } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { own, routine, storedOwn } from '../test/routines'
import { withSession } from '../test/sync'
import { create, push } from '../test/sync.contract'
import { heardFrom, otherTab } from '../test/tabs'

// Deleting the account, on the device where the user does it and on the others. alphaTab does not run in
// jsdom: the notation is left out, the editor is one that always has unsaved changes, and the metronome's
// engine makes no sound.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: EditorWithChanges }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

function EditorWithChanges() {
  const leaving = useConfirmLeave(true)
  return <p>{leaving.asking ? 'Leave without saving?' : 'The editor, with unsaved changes'}</p>
}

beforeEach(resetEngine)
afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'

/** The app on Anna's device, with an exercise and a routine of hers that are synced. The app is at `at`. */
async function annasDevice({ at = '/account' }: { at?: string } = {}) {
  const device = await signedInAs(ANNA)
  await push(device.elsewhere, [create('exercise', 'own-0', own('own-0', 'My fill')), create('routine', 'r1', routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-0', tempo: 60 }))])
  const app = open('/account')
  await device.network.atRest()
  if (at !== '/account') await app.goTo(at)
  device.network.requests.length = 0
  return { ...device, app }
}

describe('the open tabs when the device forgets a deleted account', () => {
  /** Another tab of the browser carries out what `step` says, and this tab hears of it. */
  const elsewhereInTheBrowser = async (step: DeviceStep<unknown>) => {
    const tab = await otherTab()
    await tab.carryOut(step)
    await heardFrom(tab)
    await act(aMoment)
  }
  const forgets: [string, DeviceStep<unknown>] = ['its account was deleted', forgettingAccount]
  const renews: [string, DeviceStep<unknown>] = ['its address was signed in to the account that came after it', hearing({ account: { id: 'anna-2', email: ANNA } })]

  it.each([forgets, renews])('A17: an editor with unsaved changes stays open when %s: the record is still there', async (_, step) => {
    const { app } = await annasDevice({ at: '/editor/own-0' })
    await screen.findByText('The editor, with unsaved changes')

    await elsewhereInTheBrowser(step)

    expect(app.path()).toBe('/editor/own-0')
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
  })

  it.each([forgets, renews])('A17: an edit state keeps its unsaved changes when %s, and they can be saved', async (_, step) => {
    const { app } = await annasDevice({ at: '/routines/r1/edit' })
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')

    await elsewhereInTheBrowser(step)

    expect(app.path()).toBe('/routines/r1/edit')
    await tap('Save')
    expect(await screen.findByRole('heading', { name: 'Warm-up, changed' })).toBeTruthy()
    expect(screen.queryByText(/never sent|Which version/)).toBeNull()
  })

  it.each([forgets, renews])('A17: a practice goes on, and its click with it, when %s', async (_, step) => {
    const { app } = await annasDevice({ at: '/routines/r1/practise' })
    await tap('Click')
    expect(engine.running).toBe(true)

    await elsewhereInTheBrowser(step)

    expect(app.path()).toBe('/routines/r1/practise')
    expect(engine.running).toBe(true)
  })

  it.each([forgets, renews])('A17: the header’s tabs still lead to what they last showed when %s', async (_, step) => {
    const { app } = await annasDevice({ at: '/routines/r1' })
    await tap('Account', 'link')

    await elsewhereInTheBrowser(step)

    expect(app.path()).toBe('/account')
    await tap('Routines', 'link')
    expect(app.path()).toBe('/routines/r1')
  })

  it('A17: a tab on a device that holds no exercise or routine of its own stays where it is, too', async () => {
    await signedInAs(ANNA)
    const app = open('/editor')
    await screen.findByText('The editor, with unsaved changes')

    await elsewhereInTheBrowser(withSession('asked'))
    await elsewhereInTheBrowser(forgettingAccount)

    expect(app.path()).toMatch(/^\/editor\//)
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
  })

  it('A17: an open account page asks for an address again, and says nothing of an ended session', async () => {
    await annasDevice()
    await elsewhereInTheBrowser(withSession('asked'))
    await elsewhereInTheBrowser(forgettingAccount)

    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    expect(screen.getByText(/An account keeps/)).toBeTruthy()
    expect(connectedNow()).toBeUndefined()
    expect(storedOwn()).toEqual([own('own-0', 'My fill')])
    await waitFor(() => expect(notices()).toEqual([]))
  })
})
