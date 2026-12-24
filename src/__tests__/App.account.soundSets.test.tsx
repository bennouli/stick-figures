import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseSoundSet, openChosen } from '../sounds/store/chosen'
import { createSoundSetStore } from '../sounds/store/soundSetStore'
import { deviceStore } from '../store/deviceStore'
import { connectedNow, signedInAs } from '../test/account'
import { open, tap } from '../test/app'
import { imported, itsSamples } from '../test/importedSets'
import { resetEngine } from '../test/metronomeEngine'
import { own, storedOwn } from '../test/routines'
import { withSession } from '../test/sync'
import { create, push } from '../test/sync.contract'

// What becomes of an imported sound set when something happens to the account: nothing. alphaTab does not run
// in jsdom: the notation is left out, and the metronome's engine makes no sound.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(resetEngine)
afterEach(() => vi.restoreAllMocks())

/** The app at the account page of Anna's device, with an exercise of the account's and a sound set that is chosen. */
async function annasDevice() {
  const device = await signedInAs('anna@example.com')
  await push(device.elsewhere, [create('exercise', 'own-0', own('own-0', 'My fill'))])
  const set = await imported('Studio')
  chooseSoundSet(set.id)
  open('/account')
  await device.network.atRest()
  expect(storedOwn()).toHaveLength(1)
  return { ...device, set }
}

describe('an imported sound set stays on the device, complete and chosen (rule K2)', () => {
  it.each<[string, (device: Awaited<ReturnType<typeof annasDevice>>) => Promise<void>]>([
    [
      'signing out',
      async () => {
        await tap('Sign out')
        await waitFor(() => expect(connectedNow()).toBeUndefined())
        expect(storedOwn()).toEqual([])
      },
    ],
    [
      'Remove from this device',
      async () => {
        await act(() => deviceStore().carryOut(withSession('ended')))
        await tap('Remove from this device')
        await waitFor(() => expect(connectedNow()).toBeUndefined())
        expect(storedOwn()).toEqual([])
      },
    ],
    [
      'another account that takes the device over',
      async ({ server }) => {
        const { account: ben } = server.signedIn('ben@example.com')
        await act(() => deviceStore().carryOut(withSession({ waiting: ben })))
        await tap('Remove and sign in')
        await waitFor(() => expect(connectedNow()).toMatchObject({ email: 'ben@example.com' }))
        expect(storedOwn()).toEqual([])
      },
    ],
    [
      'deleting the account',
      async () => {
        await tap('Delete account')
        await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete account' }))
        await waitFor(() => expect(connectedNow()).toBeUndefined())
      },
    ],
  ])('%s', async (_, happens) => {
    const device = await annasDevice()
    await happens(device)
    await device.network.atRest()

    // As the app finds it when it is started again.
    const later = createSoundSetStore()
    const source = await later.open(device.set.id)
    expect(source?.set).toEqual(device.set)
    for (const [key, data] of itsSamples()) expect(await source?.sample(key)).toEqual(data)
    later.close()
    expect((await openChosen()).set).toEqual(device.set)
  })
})
