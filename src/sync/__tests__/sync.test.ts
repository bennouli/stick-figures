import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Locks, tabLocks } from '../../lib/locks'
import { connecting } from '../../store/device'
import { type DeviceStore, deviceStore } from '../../store/deviceStore'
import { contentsOf, saving } from '../../store/held'
import { unreliable } from '../../test/standInServer'
import { accountOf, newAccount, pulls } from '../../test/sync'
import { create, pull, push } from '../../test/sync.contract'
import { otherTab } from '../../test/tabs'
import type { SyncRoutes } from '../server'
import { createSync, requestSync } from '../sync'

// Asking for a sync run: one run at a time for the device, across its tabs, and one more after a run that
// was going on when it was asked for (rule Y2).

const own = (id: string) => ({ exercise: { id, title: id, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const save = (id: string, store: DeviceStore = deviceStore()) => store.change(saving({ kind: 'exercise', id }, own(id), null, 1000))
const synced = { ended: 'synced', kept: [] }
/** Which requests went over a line, in order. */
const sentOver = (line: { requests: object[] }) => line.requests.map((request) => Object.keys(request)[0])

/** The app's tab with a line to a new account and the locks of its browser, connected to the account unless told not to. */
async function tab(connect = true) {
  const account = await newAccount()
  const [line, locks] = [unreliable(account), tabLocks()]
  if (connect) await deviceStore().carryOut(connecting(accountOf(account)))
  return { account, line, locks, sync: createSync({ store: deviceStore, server: line, locks }) }
}

afterEach(() => vi.unstubAllGlobals())

describe('asking for a sync run', () => {
  it('Y2: runs: the device sends and receives, and whoever asked gets how the run ended', async () => {
    const { account, line, sync } = await tab()
    save('a')

    expect(await sync.request()).toEqual(synced)

    expect(sentOver(line)).toEqual(['push', 'pull'])
    expect((await pull(account)).live).toEqual([['exercise', 'a']])
  })

  it('Y2: a trigger that comes during a run causes one more run after it, and several of them cause only the one', async () => {
    const { line, sync } = await tab()
    const during: Array<Promise<unknown>> = []
    line.whileOnItsWay(() => {
      // Saved while the first run is receiving: only another run can send it.
      save('a')
      during.push(sync.request(), sync.request(), sync.request())
    })

    const first = await sync.request()
    const after = await Promise.all(during)

    expect([first, ...after]).toEqual([synced, synced, synced, synced])
    expect(after[1]).toBe(after[0])
    expect(after[2]).toBe(after[0])
    expect(after[0]).not.toBe(first)
    // The first run: a pull. The one more run: the push of what was saved, and a pull.
    expect(sentOver(line)).toEqual(['pull', 'push', 'pull'])
  })

  it('Y2: a run that was asked for during a run starts only when that run has ended', async () => {
    const { line, sync } = await tab()
    let second: Promise<unknown> | undefined
    line.whileOnItsWay(() => void (second = sync.request()))

    await sync.request()
    // The first run is over, and the one that was asked for meanwhile has sent nothing yet.
    expect(pulls(line)).toEqual([undefined])
    await second

    expect(pulls(line)).toEqual([undefined, 0])
  })

  it('Y2: once no run is going on or waiting, the next trigger starts a run of its own', async () => {
    const { line, sync } = await tab()

    const first = await sync.request()
    const second = await sync.request()

    expect(second).not.toBe(first)
    expect(pulls(line)).toEqual([undefined, 0])
  })

  it('Y2: one run at a time for the device across its tabs: a second tab’s run waits for the first tab’s to end, and then finds nothing left to send', async () => {
    const { account, line, locks } = await tab()
    const other = await otherTab()
    const sent: string[] = []
    /** A tab's line to the server, which notes every request with the tab's name. */
    const noting = (name: string, over: SyncRoutes): SyncRoutes => ({
      push: (body) => (sent.push(`${name} pushes`), over.push(body)),
      pull: (query) => (sent.push(`${name} pulls`), over.pull(query)),
    })
    const here = createSync({ store: deviceStore, server: noting('this tab', line), locks })
    const there = createSync({ store: () => other, server: noting('the other tab', unreliable(account)), locks })
    save('a')
    await deviceStore().settled()

    expect(await Promise.all([here.request(), there.request()])).toEqual([synced, synced])

    expect(sent).toEqual(['this tab pushes', 'this tab pulls', 'the other tab pulls'])
  })

  it('Y2: a trigger in a tab whose run is still waiting for another tab’s run is covered by the run that waits', async () => {
    const { account, line, locks, sync } = await tab()
    const other = await otherTab()
    const elsewhere = unreliable(account)
    const there = createSync({ store: () => other, server: elsewhere, locks })
    const waiting: Array<Promise<unknown>> = []
    line.whileOnItsWay(() => void waiting.push(there.request(), there.request()))

    await sync.request()
    await Promise.all(waiting)

    expect(waiting[1]).toBe(waiting[0])
    expect(elsewhere.requests).toHaveLength(1)
  })

  it('D4: another open tab shows what a run received without a reload', async () => {
    const { account, sync } = await tab()
    const other = await otherTab()
    await push(account, [create('exercise', 'a', own('a'))])

    await sync.request()
    await other.settled()

    expect(contentsOf(other.records(), 'exercise').map(({ id }) => id)).toEqual(['a'])
  })

  it('Y3: a device that is connected to no account does not run', async () => {
    const { line, sync } = await tab(false)
    save('a')

    expect(await sync.request()).toEqual({ ended: 'not-connected', kept: [] })

    expect(line.requests).toEqual([])
  })

  it('D8: in a store that runs from memory there is no sync run: nothing could be stored', async () => {
    const { line, sync } = await tab()
    // IndexedDB cannot store a function: from here on the store runs from memory.
    deviceStore().change(() => [[{ kind: 'exercise', id: 'b' }, { kind: 'exercise', id: 'b', arrival: 0, state: 'unsent', doc: { play: () => {} }, savedAt: 1, base: null }]])
    await deviceStore().settled()

    expect(await sync.request()).toEqual({ ended: 'not-stored', kept: [] })

    expect(line.requests).toEqual([])
  })
})

describe('the lock that a run takes', () => {
  it('Tabs: is a Web Lock of the browser’s, held for as long as the run lasts, so that only one tab syncs', async () => {
    const { line } = await tab()
    const held: string[] = []
    const duringTheRun: string[][] = []
    const locks: Locks = {
      request: async (name, run) => {
        held.push(name)
        const outcome = await run()
        held.pop()
        return outcome
      },
    }
    vi.stubGlobal('navigator', { locks })
    line.whileOnItsWay(() => void duringTheRun.push([...held]))

    expect(await createSync({ store: deviceStore, server: line }).request()).toEqual(synced)

    expect(duringTheRun).toEqual([['stick-figures.sync']])
    expect(held).toEqual([])
  })

  it('Tabs: in a browser without Web Locks a run still runs, and one at a time within its tab', async () => {
    const { line } = await tab()
    vi.stubGlobal('navigator', {})
    const sync = createSync({ store: deviceStore, server: line })
    let second: Promise<unknown> | undefined
    line.whileOnItsWay(() => void (second = sync.request()))

    expect(await sync.request()).toEqual(synced)
    expect(pulls(line)).toEqual([undefined])
    expect(await second).toEqual(synced)
    expect(pulls(line)).toEqual([undefined, 0])
  })

  it('Tabs: a browser that refuses its lock is like one without: the run still runs, under the tab’s own lock, and the tab can ask again', async () => {
    const { line } = await tab()
    const refusing = vi.fn(() => Promise.reject(new DOMException('The lock is refused', 'SecurityError')))
    vi.stubGlobal('navigator', { locks: { request: refusing } })
    const sync = createSync({ store: deviceStore, server: line })

    expect(await sync.request()).toEqual(synced)
    expect(await sync.request()).toEqual(synced)

    expect(refusing).toHaveBeenCalledTimes(2)
    expect(pulls(line)).toEqual([undefined, 0])
  })

  it('Tabs: a lock that is given back after a run that failed is given to the next run', async () => {
    const locks = tabLocks()
    await expect(locks.request('a', () => Promise.reject(new Error('failed')))).rejects.toThrow('failed')
    expect(await locks.request('a', async () => 'the next run')).toBe('the next run')
  })

  it('Tabs: locks of different names do not wait for each other', async () => {
    const locks = tabLocks()
    const order: string[] = []
    let release = () => {}
    const first = locks.request('a', () => new Promise<void>((resolve) => void (release = resolve)).then(() => void order.push('a')))
    await locks.request('b', async () => void order.push('b'))
    release()
    await first
    expect(order).toEqual(['b', 'a'])
  })
})

describe('the app’s own sync', () => {
  it('Y2: syncs the app’s device store with the server over the network', async () => {
    const account = await newAccount()
    await deviceStore().carryOut(connecting(accountOf(account)))
    save('a')
    const asked = vi.fn<typeof fetch>(async (url, request) => {
      const reply = request?.body ? await account.push(JSON.parse(String(request.body))) : await account.pull({ account: new URL(String(url), 'http://localhost').searchParams.get('account') ?? '' })
      return new Response(JSON.stringify(reply.ok ? reply.value : { error: reply.error }), { status: reply.ok ? 200 : 500 })
    })
    vi.stubGlobal('fetch', asked)

    expect(await requestSync()).toEqual(synced)

    expect(asked.mock.calls.map(([url]) => url)).toEqual(['/api/sync', `/api/sync?account=${account.account}`])
    expect((await pull(account)).live).toEqual([['exercise', 'a']])
  })
})
