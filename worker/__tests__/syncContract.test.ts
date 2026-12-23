import { syncContract } from '../../src/test/syncContract'
import { server } from '../test/server'
import { syncServer } from '../test/syncServer'

// The contract of the sync routes, run against the Worker itself.
syncContract(() => syncServer(server()))
