import { afterAll, beforeAll, vi } from 'vitest'
import { signInContract } from '../../src/test/signIn.contract'
import { server } from '../test/server'
import { signInServer } from '../test/signInServer'

// The contract of the account page's routes, run against the Worker itself: what it answers here is what
// the stand-in of the app's tests has to answer too. The clock is the tests': it stands still until a test
// lets minutes pass, and then stays where that test left it.
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T09:00:00Z') }))
afterAll(() => void vi.useRealTimers())

signInContract(
  () => signInServer(server()),
  () => signInServer(server({ BETTER_AUTH_SECRET: '' })),
)
