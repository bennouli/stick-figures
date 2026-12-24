import { describe, expect, it, vi } from 'vitest'
import { ERROR_STATUS, type ErrorCode, type Mutation, type PullAnswer } from '../protocol'
import { serverOverTheNetwork } from '../server'

// The server as the app reaches it over the network, with a `fetch` that the test answers.

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
/** A `fetch` that answers every request with this, and notes what it was asked. */
const answering = (response: () => Response | Promise<Response>) => vi.fn<typeof fetch>(async () => response())
const mutation: Mutation = { mutationId: 'm1', kind: 'exercise', id: 'a', base: null, doc: { title: 'a' }, savedAt: 1 }
const body = { account: 'anna', mutations: [mutation] }
const answers = { answers: [{ status: 'ok', version: 3 }] }
const pulled: PullAnswer = { more: false, cursor: 3, changed: [{ kind: 'exercise', id: 'a', version: 3, doc: { title: 'a' }, savedAt: 1 }], live: [['exercise', 'a']] }
const unanswered = { ok: false, error: 'no-answer' }

describe('the server over the network', () => {
  it('Y4: a push is a POST to /api/sync with the account and the mutations as JSON, and comes back with the answers', async () => {
    const asked = answering(() => json(answers))

    expect(await serverOverTheNetwork(asked).push(body)).toEqual({ ok: true, value: answers })

    expect(asked).toHaveBeenCalledExactlyOnceWith('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  })

  it('Y11: a pull is a GET of /api/sync that names the account and the cursor, and comes back with the answer', async () => {
    const asked = answering(() => json(pulled))

    expect(await serverOverTheNetwork(asked).pull({ account: 'anna & co', since: 2 })).toEqual({ ok: true, value: pulled })

    expect(asked).toHaveBeenCalledExactlyOnceWith('/api/sync?account=anna+%26+co&since=2', { cache: 'no-store' })
  })

  it('A14: every pull tells the browser to keep no copy of the answer: what an account holds is on the device in one place, from where it can be removed', async () => {
    const asked = answering(() => json(pulled))

    await serverOverTheNetwork(asked).pull({ account: 'anna' })
    await serverOverTheNetwork(asked).pull({ account: 'anna', since: 2 })

    expect(asked.mock.calls.map(([, request]) => request?.cache)).toEqual(['no-store', 'no-store'])
  })

  it('Y10: a complete pull names no cursor, and one from the very start names 0', async () => {
    const asked = answering(() => json(pulled))

    await serverOverTheNetwork(asked).pull({ account: 'anna' })
    await serverOverTheNetwork(asked).pull({ account: 'anna', since: 0 })

    expect(asked.mock.calls.map(([path]) => path)).toEqual(['/api/sync?account=anna', '/api/sync?account=anna&since=0'])
  })

  it.each(Object.entries(ERROR_STATUS) as Array<[ErrorCode, number]>)('Y13: the server’s error answer %s, with its status %i, comes back as that code', async (error, status) => {
    const server = serverOverTheNetwork(answering(() => json({ error }, status)))

    expect(await server.push(body)).toEqual({ ok: false, error })
    expect(await server.pull({ account: 'anna' })).toEqual({ ok: false, error })
  })

  it.each<[string, () => Response | Promise<Response>]>([
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a body that is no JSON', () => new Response('OK')],
    ['an empty body', () => new Response(null, { status: 204 })],
    ['a proxy’s error page', () => new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', { status: 502, headers: { 'content-type': 'text/html' } })],
    ['a sign-in page of the network the device is on, with the status of an ended session', () => new Response('<html>Sign in to the WiFi</html>', { status: 401 })],
    ['an error code this version does not know', () => json({ error: 'teapot' }, 418)],
    ['an error that is no code but the name of something every object has', () => json({ error: 'constructor' }, 500)],
    ['an error code under a status that is not its own', () => json({ error: 'not-signed-in' }, 500)],
    ['an error that is a list with a code in it', () => json({ error: ['not-signed-in'] }, 401)],
    ['an error code under the status of an answer', () => json({ error: 'not-signed-in' })],
    ['an answer that is no object', () => json(null)],
    ['an answer under the status of an error', () => json(answers, 500)],
  ])('Y13: %s is no answer to work with', async (_, response) => {
    const server = serverOverTheNetwork(answering(response))

    expect(await server.push(body)).toEqual(unanswered)
    expect(await server.pull({ account: 'anna' })).toEqual(unanswered)
  })

  it('Y13: answers to a push that are not one for each mutation sent are no answer to work with', async () => {
    const server = serverOverTheNetwork(answering(() => json({ answers: [...answers.answers, ...answers.answers] })))

    expect(await server.push(body)).toEqual(unanswered)
  })

  it('Y13: an answer to a pull that holds a kind of record from a newer server is no answer to work with', async () => {
    const server = serverOverTheNetwork(answering(() => json({ ...pulled, changed: [{ ...pulled.changed[0], kind: 'recording' }] })))

    expect(await server.pull({ account: 'anna' })).toEqual(unanswered)
  })

  it('S4: asks the browser’s own fetch when it is given none', async () => {
    const asked = answering(() => json(pulled))
    vi.stubGlobal('fetch', asked)

    expect(await serverOverTheNetwork().pull({ account: 'anna' })).toEqual({ ok: true, value: pulled })

    expect(asked).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })
})
