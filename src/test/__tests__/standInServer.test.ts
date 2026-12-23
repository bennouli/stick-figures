import { describe, expect, it } from 'vitest'
import { MAX_LIVE_RECORDS } from '../../sync/protocol'
import { signInContract } from '../signIn.contract'
import { standInServer, unreliable } from '../standInServer'
import { create, deletion, edit, filled, paradiddle, pull, push, syncContract, versionIn } from '../sync.contract'

// The server that the app's tests sync against, held to what the Worker does: the contract suite that the
// Worker passes too, and then the readings that only the Worker's own tests pin.
syncContract(() => standInServer())
signInContract(
  () => standInServer(),
  () => standInServer({ setUp: false }),
)

describe('the stand-in server, where only the Worker’s own tests say what a server does', () => {
  it('S7: a mutation whose id was applied to another record is rejected as invalid, and both records stay as they are', async () => {
    const device = await standInServer().signInToNewAccount()
    const made = create('exercise', 'paradiddle', paradiddle())
    const [version] = (await push(device, [made])).map(versionIn)

    const answers = await push(device, [{ ...create('exercise', 'flam', paradiddle('Flam')), mutationId: made.mutationId }])

    expect(answers).toEqual([{ status: 'rejected', reason: 'invalid' }])
    expect(await pull(device)).toMatchObject({ changed: [{ id: 'paradiddle', version }], live: [['exercise', 'paradiddle']] })
  })

  it('S8: a delete without a base for a record the account never had is answered ok and leaves a deleted record', async () => {
    const device = await standInServer().signInToNewAccount()
    const gone = { ...create('exercise', 'paradiddle', paradiddle()), doc: null }

    const [version] = (await push(device, [gone])).map(versionIn)

    expect(await pull(device)).toEqual({ cursor: version, changed: [{ kind: 'exercise', id: 'paradiddle', version, doc: null, savedAt: gone.savedAt }], live: [] })
  })

  it('S9: a save made from the version of a deleted record brings the record back, and S13: not into an account that is full', async () => {
    const device = await standInServer().signInToNewAccount()
    const held = await filled(device, MAX_LIVE_RECORDS)
    const [first, second] = [...held.values()]
    const deletionMarks = (await push(device, [deletion('exercise', first.made.id, first.version)])).map(versionIn)
    deletionMarks.push(...(await push(device, [deletion('exercise', second.made.id, second.version)])).map(versionIn))
    const back = edit('exercise', first.made.id, deletionMarks[0], paradiddle('Back again'))

    const answers = await push(device, [back, create('exercise', 'in-its-place', paradiddle()), edit('exercise', second.made.id, deletionMarks[1], paradiddle('Too late'))])

    expect(answers).toEqual([{ status: 'ok', version: expect.any(Number) }, { status: 'ok', version: expect.any(Number) }, { status: 'rejected', reason: 'account-full' }])
    expect((await pull(device, deletionMarks[1])).live).toHaveLength(MAX_LIVE_RECORDS)
  })

  it('S13: a delete is never refused by an account that is full, also not one for a record the account never had', async () => {
    const device = await standInServer().signInToNewAccount()
    const held = await filled(device, MAX_LIVE_RECORDS)
    const [{ made, version }] = [...held.values()]

    const answers = await push(device, [deletion('exercise', made.id, version), { ...create('exercise', 'never-there', paradiddle()), doc: null }])

    expect(answers.map((answer) => answer.status)).toEqual(['ok', 'ok'])
  })

  it('S13: a content that is too large is rejected as too large also where it would be a conflict', async () => {
    const device = await standInServer().signInToNewAccount()
    await push(device, [create('exercise', 'paradiddle', paradiddle())])

    expect(await push(device, [create('exercise', 'paradiddle', 'x'.repeat(300_000))])).toEqual([{ status: 'rejected', reason: 'too-large' }])
  })

  it('S11: a push that applies nothing raises the account’s counter all the same', async () => {
    const device = await standInServer().signInToNewAccount()
    const [first] = (await push(device, [create('exercise', 'paradiddle', paradiddle())])).map(versionIn)

    await push(device, [edit('exercise', 'paradiddle', first + 100, paradiddle('From nowhere'))])

    expect((await pull(device)).cursor).toBe(first + 1)
  })

  it('S13: a body that is no push is answered bad-request before the account it names is looked at', async () => {
    const device = await standInServer().signInToNewAccount()

    expect(await device.push({ account: 'no-account-at-all', mutations: 'none' })).toEqual({ ok: false, error: 'bad-request' })
    expect(await device.push('no push')).toEqual({ ok: false, error: 'bad-request' })
  })

  it('S17: hands out a content as its own copy, so that no device can reach into what the account or another device holds', async () => {
    const device = await standInServer().signInToNewAccount()
    const made = create('exercise', 'paradiddle', { exercise: { title: 'Paradiddle' } })
    await push(device, [made])

    const [first] = (await pull(device)).changed
    ;(first.doc as { exercise: { title: string } }).exercise.title = 'Changed on the device'

    expect((await pull(device)).changed[0].doc).toEqual({ exercise: { title: 'Paradiddle' } })
    expect(made.doc).toEqual({ exercise: { title: 'Paradiddle' } })
  })
})

describe('the line to the stand-in server', () => {
  /** An account with a line to it, and a second device of the account that is always reached. */
  async function reached() {
    const device = await standInServer().signInToNewAccount()
    return { device, line: unreliable(device) }
  }
  const saving = (id = 'paradiddle') => create('exercise', id, paradiddle(id))

  it('answers as the server does while nothing is wrong with it, and notes every request', async () => {
    const { device, line } = await reached()
    const body = { account: device.account, mutations: [saving()] }

    const pushed = await line.push(body)
    const pulled = await line.pull({ account: device.account })

    expect(pushed).toEqual({ ok: true, value: { answers: [{ status: 'ok', version: 1 }] } })
    expect(pulled).toMatchObject({ ok: true, value: { cursor: 1, live: [['exercise', 'paradiddle']] } })
    expect(line.requests).toEqual([{ push: body }, { pull: { account: device.account } }])
  })

  it('Y13: a request on a line that is cut does not reach the server and has no answer, until the line is mended', async () => {
    const { device, line } = await reached()

    line.cut()
    expect(await line.push({ account: device.account, mutations: [saving()] })).toEqual({ ok: false, error: 'no-answer' })
    expect(await line.pull({ account: device.account })).toEqual({ ok: false, error: 'no-answer' })
    expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })

    line.mend()
    expect(await line.pull({ account: device.account })).toMatchObject({ ok: true })
  })

  it('Y13: an answer that is lost was applied by the server all the same, and only that one answer is lost', async () => {
    const { device, line } = await reached()

    line.loseNextAnswer()
    expect(await line.push({ account: device.account, mutations: [saving()] })).toEqual({ ok: false, error: 'no-answer' })

    expect((await pull(device)).live).toEqual([['exercise', 'paradiddle']])
    expect(await line.pull({ account: device.account })).toMatchObject({ ok: true })
  })

  it('Y13: a line that is cut after so many requests lets those through and no more', async () => {
    const { device, line } = await reached()

    line.cutAfter(1)

    expect(await line.pull({ account: device.account })).toMatchObject({ ok: true })
    expect(await line.pull({ account: device.account })).toEqual({ ok: false, error: 'no-answer' })
    expect(await line.pull({ account: device.account })).toEqual({ ok: false, error: 'no-answer' })
  })

  it.each(['not-signed-in', 'server-error', 'no-answer'] as const)('Y13: the next request can be answered %s without reaching the server, and the one after it is answered as usual', async (error) => {
    const { device, line } = await reached()

    line.answerNext(error)

    expect(await line.push({ account: device.account, mutations: [saving()] })).toEqual({ ok: false, error })
    expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })
    expect(await line.pull({ account: device.account })).toMatchObject({ ok: true })
  })

  it('lets a test do something while a request is on its way: after the server has taken it, before its answer arrives', async () => {
    const { device, line } = await reached()
    const seen: unknown[] = []

    line.whileOnItsWay(async () => void seen.push((await pull(device)).live))
    const answer = await line.push({ account: device.account, mutations: [saving()] })
    await line.push({ account: device.account, mutations: [saving('flam')] })

    expect(seen).toEqual([[['exercise', 'paradiddle']]])
    expect(answer).toMatchObject({ ok: true })
  })
})
