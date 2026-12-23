import { afterAll, beforeAll, vi } from 'vitest'
import { syncContract } from '../../src/test/sync.contract'
import { server } from '../test/server'
import { syncServer } from '../test/syncServer'

// The contract of the sync routes, run against the Worker itself. The clock is the tests': it stands still
// until a test lets days pass, and then stays where that test left it.
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T09:00:00Z') }))
afterAll(() => void vi.useRealTimers())

syncContract(() => syncServer(server()))
