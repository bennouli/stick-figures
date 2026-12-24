import { env } from 'cloudflare:workers'
import { expect, test } from 'vitest'
import { contentSize, MAX_ACCOUNT_BYTES, MAX_CONTENT_BYTES, MAX_LIVE_RECORDS, MAX_MUTATIONS_PER_DAY, MAX_MUTATIONS_PER_PUSH, MAX_PULL_RECORDS, MAX_PUSH_BYTES, MAX_PUSH_CONTENT_BYTES, parseMutation, parsePushBody } from '../../src/sync/protocol'
import { create, deletion, edit, exercises, expectWhollyInOrAfter, filled, leftBy, paradiddle, pull, push, versionIn } from '../../src/test/sync.contract'
import * as sync from '../sync'
import { database } from '../test/database'
import { type Browser, newAddress, server, signIn } from '../test/server'
import { device } from '../test/syncServer'
import { terminal } from '../test/terminal'

// What only the Worker can show of the sync routes. What any sync server has to do is the contract suite
// (src/test/sync.contract.ts), which syncContract.test.ts runs against the Worker.

/** A pull as a browser sends it, with whatever query. */
const PULL = '/api/sync?account=whoever'

/** A push of one exercise that the account does not have, as a browser signed in to `account` sends it. */
const pushOfOne = (account: string) => ({ account, mutations: [create('exercise', 'paradiddle', paradiddle())] })

const NOTHING = { cursor: 0, changed: [], live: [] }

test.each<[string, (browser: Browser) => Promise<Response>]>([
  ['pull', (browser) => browser.get(PULL)],
  ['push', (browser) => browser.post('/api/sync', pushOfOne('whoever'))],
])('S6: a %s without a session is answered 401 not-signed-in', async (_, ask) => {
  const answer = await ask(server().browser())

  expect(answer.status).toBe(401)
  expect(await answer.json()).toEqual({ error: 'not-signed-in' })
})

test('S5: a push from another site’s page is refused with 403 bad-origin, and nothing is applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)

  const answer = await browser.postFrom('https://elsewhere.example', '/api/sync', pushOfOne(account.account))

  expect(answer.status).toBe(403)
  expect(await answer.json()).toEqual({ error: 'bad-origin' })
  expect(await pull(account)).toEqual(NOTHING)
})

test.each([
  ['text that is no JSON', '<html>Bad Gateway</html>'],
  ['JSON that is cut off', '{"account":"whoever","mutations":['],
  ['nothing', ''],
  ['JSON that is no push', '"whoever"'],
])('S13: a push whose body is %s is answered 400 bad-request', async (_, body) => {
  const browser = await signIn(server())

  const answer = await browser.postText('/api/sync', body)

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
})

test.each([
  ['names no account', ''],
  ['names an empty account', '?account='],
  ['has a since that is no number', '?account=whoever&since=yesterday'],
  ['has a since below 0', '?account=whoever&since=-1'],
  ['has a since that is no whole number', '?account=whoever&since=1.5'],
])('S14: a pull that %s is answered 400 bad-request', async (_, query) => {
  const browser = await signIn(server())

  const answer = await browser.get(`/api/sync${query}`)

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
})

test.each([
  ['another record of its kind', create('exercise', 'flam', paradiddle('Flam'))],
  ['the record of another kind that has the same id', create('routine', 'paradiddle', { name: 'Warm-up' })],
])('S7: a mutation whose id was applied to another record (%s) is rejected as invalid, and both records stay as they are', async (_, other) => {
  const account = await device(await signIn(server()))
  const made = create('exercise', 'paradiddle', paradiddle())
  const [version] = (await push(account, [made])).map(versionIn)

  const answers = await push(account, [{ ...other, mutationId: made.mutationId }])

  expect(answers).toEqual([{ status: 'rejected', reason: 'invalid' }])
  expect((await pull(account)).changed).toEqual([leftBy(made, version)])
})

/** A push of one exercise as the text of its body, with spaces after it until the body has so many bytes. */
const pushOfBytes = (account: string, bytes: number) => JSON.stringify(pushOfOne(account)).padEnd(bytes, ' ')

/** What a push of one exercise leaves in an account that was empty. */
const ONE_EXERCISE = { cursor: 1, changed: [expect.objectContaining({ id: 'paradiddle', version: 1 })], live: [['exercise', 'paradiddle']] }

test('S13: a push whose body is as large as a push may be is read and applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)

  const answer = await browser.postText('/api/sync', pushOfBytes(account.account, MAX_PUSH_BYTES))

  expect(answer.status).toBe(200)
  expect(await pull(account)).toEqual(ONE_EXERCISE)
})

test('S13: a push whose body is one byte larger than a push may be is answered 400 bad-request, and its mutations are not applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)

  const answer = await browser.postText('/api/sync', pushOfBytes(account.account, MAX_PUSH_BYTES + 1))

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
  expect(await pull(account)).toEqual(NOTHING)
})

test('S13: a push that does not say how large its body is and runs over is answered 400 bad-request, and its mutations are not applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)
  const body = pushOfBytes(account.account, MAX_PUSH_BYTES + 1)

  const answer = await browser.postStream('/api/sync', new Blob([body.slice(0, 1000), body.slice(1000)]).stream())

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
  expect(await pull(account)).toEqual(NOTHING)
})

test('S13: a push that does not say how large its body is and stays within the limit is read and applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)
  const body = pushOfBytes(account.account, MAX_PUSH_BYTES)

  const answer = await browser.postStream('/api/sync', new Blob([body.slice(0, 1000), body.slice(1000)]).stream())

  expect(answer.status).toBe(200)
  expect(await pull(account)).toEqual(ONE_EXERCISE)
})

test('S13: the most contents that a push may carry, 4 of 256 KB each, are applied, and a pull returns them all', async () => {
  const account = await device(await signIn(server()))
  const largest = 'x'.repeat(MAX_CONTENT_BYTES - 2)
  expect(contentSize(largest)).toBe(MAX_CONTENT_BYTES)
  const ids = exercises(MAX_PUSH_CONTENT_BYTES / MAX_CONTENT_BYTES)

  const answers = await push(account, ids.map((id) => create('exercise', id, largest)))

  expect(answers).toEqual(ids.map(() => ({ status: 'ok', version: 1 })))
  const { changed } = await pull(account)
  expect(changed.map(({ id }) => id)).toEqual(ids)
  expect(changed.every(({ doc }) => doc === largest)).toBe(true)
})

test.each([
  ['larger than a push may be is refused before any of it is read', MAX_PUSH_BYTES + 1, 0],
  ['as large as a push may be is read', MAX_PUSH_BYTES, 1],
])('S13: a push that says its body is %s', async (_, bytes, reads) => {
  const browser = await signIn(server())
  let read = 0
  // Hands out nothing until it is asked, and counts how often it is asked. Asked once, it ends.
  const body = new ReadableStream<Uint8Array>({ pull: (stream) => void ((read += 1), stream.close()) }, { highWaterMark: 0 })

  const answer = await browser.postStream('/api/sync', body, bytes)

  expect(answer.status).toBe(400)
  expect(read).toBe(reads)
})

test('S6: a push that is too large and comes without a session is answered 401: nobody who is not signed in has a body read', async () => {
  const answer = await server().browser().postText('/api/sync', pushOfBytes('whoever', MAX_PUSH_BYTES + 1))

  expect(answer.status).toBe(401)
})

/** Two devices that are signed in to one account. */
async function twoDevices() {
  const on = server()
  const email = newAddress()
  return [await device(await signIn(on, email)), await device(await signIn(on, email))] as const
}

test('S12: two devices push a save of one record made from the same version, really at once, 50 times over: each time one is applied', async () => {
  const [tablet, laptop] = await twoDevices()
  let base: number | null = null

  for (let round = 0; round < 50; round++) {
    const [mine, theirs] = ['Mine', 'Theirs'].map((title) => ({ ...create('exercise', 'paradiddle', paradiddle(title)), base }))

    const answers = (await Promise.all([push(tablet, [mine]), push(laptop, [theirs])])).flat()

    const applied = [mine, theirs].flatMap((sent, at) => (answers[at].status === 'ok' ? [leftBy(sent, answers[at].version)] : []))
    expect(applied, `round ${round}`).toHaveLength(1)
    const [{ version, doc, savedAt }] = applied
    expect(answers.filter((answer) => answer.status !== 'ok'), `round ${round}`).toEqual([{ status: 'conflict', current: { version, doc, savedAt } }])
    expect(version).toBeGreaterThan(base ?? 0)
    expect((await pull(tablet)).changed).toEqual(applied)
    base = version
  }
})

test('S13: two devices create a record each, really at once, in an account with room for one, 20 times over: each time one is rejected as account-full', async () => {
  const [tablet, laptop] = await twoDevices()
  await filled(tablet, MAX_LIVE_RECORDS - 1)

  for (let round = 0; round < 20; round++) {
    const [mine, theirs] = [create('exercise', `mine-${round}`, paradiddle('Mine')), create('exercise', `theirs-${round}`, paradiddle('Theirs'))]

    const answers = (await Promise.all([push(tablet, [mine]), push(laptop, [theirs])])).flat()

    const applied = [mine, theirs].flatMap((sent, at) => (answers[at].status === 'ok' ? [{ sent, version: answers[at].version }] : []))
    expect(applied, `round ${round}`).toHaveLength(1)
    expect(answers.filter((answer) => answer.status !== 'ok'), `round ${round}`).toEqual([{ status: 'rejected', reason: 'account-full' }])
    expect((await pull(tablet, applied[0].version)).live, `round ${round}`).toHaveLength(MAX_LIVE_RECORDS)
    // Makes room for the next round: the deletion mark it leaves is not counted.
    await push(tablet, [deletion('exercise', applied[0].sent.id, applied[0].version)])
  }
})

test('S14: one device pulls while another pushes two records, really at once, 50 times over: each pull has both or neither', async () => {
  const [tablet, laptop] = await twoDevices()

  for (let round = 0; round < 50; round++) {
    const both = [create('exercise', `flam-${round}`, paradiddle('Flam')), create('exercise', `paradiddle-${round}`, paradiddle())]

    // The pulls start before and after the push, so that one of them is on its way when the push lands.
    const [early, answers, late] = await Promise.all([pull(laptop), push(tablet, both), pull(laptop)])

    for (const snapshot of [early, late]) expectWhollyInOrAfter(snapshot, both, versionIn(answers[0]))
  }
})

test('S16: when a user’s row goes, every row the account has in the three sync tables goes with it, and no row of another account', async () => {
  const [account, another] = [await device(await signIn(server())), await device(await signIn(server()))]
  for (const one of [account, another]) {
    const [version] = (await push(one, [create('exercise', 'paradiddle', paradiddle()), create('exercise', 'flam', paradiddle('Flam'))])).map(versionIn)
    await push(one, [deletion('exercise', 'flam', version)])
  }
  /** How many rows a user has in the counters, the records and the applied mutations. */
  const rowsOf = async (user: string) => {
    const tables = ['account_sync', 'record', 'applied_mutation']
    const counted = await database().batch<{ rows: number }>(tables.map((table) => database().prepare(`SELECT count(*) AS rows FROM ${table} WHERE user_id = ?1`).bind(user)))
    return counted.map((result) => result.results[0].rows)
  }
  expect(await rowsOf(account.account)).toEqual([1, 2, 3])

  await database().prepare('DELETE FROM user WHERE id = ?1').bind(account.account).run()

  expect(await rowsOf(account.account)).toEqual([0, 0, 0])
  expect(await rowsOf(another.account)).toEqual([1, 2, 3])
})

test.each([
  ['in upper and lower case', 'Flam', 'flam'],
  ['in how an accented letter is written, as one character or as two', 'caf\u00e9', 'cafe\u0301'],
  ['in what follows a NUL character', 'flam\u0000a', 'flam\u0000b'],
  ['in a space at the end', 'flam', 'flam '],
])('S13: two ids that differ only %s are two records and two mutations to the database, as they are to the parser', async (_, one, other) => {
  const account = await device(await signIn(server()))
  const [first, second] = [one, other].map((id) => ({ ...create('exercise', id, paradiddle(id)), mutationId: id }))

  const answers = await push(account, [first, second])

  const version = versionIn(answers[0])
  expect(answers).toEqual([
    { status: 'ok', version },
    { status: 'ok', version },
  ])
  const now = await pull(account)
  expect(now.changed).toHaveLength(2)
  expect(now.changed).toEqual(expect.arrayContaining([leftBy(first, version), leftBy(second, version)]))
  // Each is its own mutation too: sent again, each is answered with its version, and nothing is written.
  expect(await push(account, [second, first])).toEqual(answers)
  expect((await pull(account, version)).changed).toEqual([])
})

test.each([
  ['two records of a kind', create('exercise', 'flam', paradiddle('Flam'))],
  ['the records of two kinds that share an id', create('routine', 'paradiddle', paradiddle())],
])('S13: the note of one mutation never lets another mutation write: of a delete and a create with one mutation id, for %s, should the two ever get past the parser, only the delete is applied and counted', async (_, other) => {
  const account = await device(await signIn(server()))
  const [version] = (await push(account, [create('exercise', 'paradiddle', paradiddle())])).map(versionIn)
  const deleted = deletion('exercise', 'paradiddle', version)
  const made = { ...other, mutationId: deleted.mutationId }
  expect(parsePushBody({ account: account.account, mutations: [deleted, made] })).toMatchObject({ ok: false })

  // Past the parser: the function the route hands a push to, with each mutation parsed on its own.
  const pushed = await sync.push(database(), account.account, [parseMutation(deleted), parseMutation(made)], Date.now())

  expect(pushed).toEqual({
    answers: [
      { status: 'ok', version: version + 1 },
      { status: 'rejected', reason: 'invalid' },
    ],
  })
  expect(await pull(account)).toEqual({ cursor: version + 1, changed: [leftBy(deleted, version + 1)], live: [] })
  expect(await totalsOf(account.account)).toEqual({ records: 0, marks: 1, bytes: 0 })
})

/** What the server counts for an account: its records, its deletion marks and the bytes of its contents. */
const totalsOf = (account: string) => database().prepare('SELECT records, deletion_marks AS marks, bytes FROM account_sync WHERE user_id = ?1').bind(account).first()

/** The same, added up from the records themselves. */
const heldBy = (account: string) =>
  database()
    .prepare('SELECT count(doc) AS records, count(deleted_at) AS marks, coalesce(sum(length(cast(doc AS BLOB))), 0) AS bytes FROM record WHERE user_id = ?1')
    .bind(account)
    .first()

test('S13: what the server counts for an account is what it holds, after pushes of every kind from two devices at once, a lost answer among them', async () => {
  const [tablet, laptop] = await twoDevices()
  const ids = exercises(12)
  const versions = new Map<string, number>()
  /** A save that grows or shrinks, or a delete, from what the devices know or from a version that never was. */
  const change = (round: number, id: string, at: number) => {
    const base = (round + at) % 7 === 0 ? 9999 : (versions.get(id) ?? null)
    return { ...create('exercise', id, 'ü'.repeat((round * 31 + at * 17) % 40)), base, ...((round + at) % 3 === 0 && { doc: null }) }
  }

  for (let round = 0; round < 25; round++) {
    const [mine, theirs] = [ids.map((id, at) => change(round, id, at)), ids.map((id, at) => change(round + 1, id, at))]
    await Promise.all([push(tablet, mine), push(laptop, theirs), push(tablet, mine)])
    for (const { id, version } of (await pull(tablet)).changed) versions.set(id, version)

    expect(await totalsOf(tablet.account), `round ${round}`).toEqual(await heldBy(tablet.account))
  }
  // Both kinds are there, so the counts above were not all of nothing.
  const { live, changed } = await pull(tablet)
  expect(live.length).toBeGreaterThan(0)
  expect(changed.length).toBeGreaterThan(live.length)
})

test('S13: a day of 5,000 mutations is a day by UTC: at midnight there is room again, also when a push from before midnight is judged after one from after it', async () => {
  const account = await device(await signIn(server()))
  const midnight = Date.UTC(2027, 2, 2)
  const applied = async (count: number, at: number) => {
    await database().prepare('UPDATE account_sync SET applied = ?2, day = ?3 WHERE user_id = ?1').bind(account.account, count, Math.floor(at / (24 * 60 * 60 * 1000))).run()
  }
  const pushAt = (at: number) => sync.push(database(), account.account, [parseMutation(create('exercise', `made-${at}`, paradiddle()))], at)
  await push(account, [create('exercise', 'paradiddle', paradiddle())])
  await applied(MAX_MUTATIONS_PER_DAY, midnight - 1)

  expect(await pushAt(midnight - 1)).toBe('too-many')
  expect(await pushAt(midnight)).toMatchObject({ answers: [{ status: 'ok' }] })

  await applied(MAX_MUTATIONS_PER_DAY, midnight)
  expect(await pushAt(midnight - 1)).toBe('too-many')
  expect(await pushAt(midnight)).toBe('too-many')
})

test('S13: an account that holds more than 10 MB from before there was a limit still has what makes it no larger applied, and is full for anything that does', async () => {
  const account = await device(await signIn(server()))
  const version = versionIn((await push(account, [create('exercise', 'paradiddle', 'four')]))[0])
  await database().prepare('UPDATE account_sync SET bytes = ?2 WHERE user_id = ?1').bind(account.account, MAX_ACCOUNT_BYTES + 1000).run()

  const [same] = await push(account, [{ ...create('exercise', 'paradiddle', 'five'), base: version }])
  const [smaller] = await push(account, [{ ...create('exercise', 'paradiddle', 'six'), base: versionIn(same) }])
  const [larger] = await push(account, [{ ...create('exercise', 'paradiddle', 'seven'), base: versionIn(smaller) }])

  expect([same.status, smaller.status]).toEqual(['ok', 'ok'])
  expect(larger).toEqual({ status: 'rejected', reason: 'account-full' })
})

test('S13: two devices push a mutation each, really at once, to an account that may have one more applied that day, 20 times over: each time one is applied and the other push is answered 429 too-many', async () => {
  const on = server()
  const email = newAddress()
  const [tablet, laptop] = [await signIn(on, email), await signIn(on, email)]
  const { account } = await device(tablet)
  await push(await device(tablet), [create('exercise', 'paradiddle', paradiddle())])

  for (let round = 0; round < 20; round++) {
    await database().prepare('UPDATE account_sync SET applied = ?2 WHERE user_id = ?1').bind(account, MAX_MUTATIONS_PER_DAY - 1).run()

    const answers = await Promise.all([tablet, laptop].map((browser, at) => browser.post('/api/sync', { account, mutations: [create('exercise', `made-${round}-${at}`, paradiddle())] })))

    expect(answers.map(({ status }) => status).toSorted(), `round ${round}`).toEqual([200, 429])
    expect(await answers.find(({ status }) => status === 429)?.json()).toEqual({ error: 'too-many' })
  }
})

test.each<[string, (browser: Browser, account: string) => Promise<Response>, string]>([
  ['a pull', (browser, account) => browser.get(`/api/sync?account=${account}`), 'GET /api/sync failed: Error'],
  [
    'a push that it is a conflict for',
    (browser, account) => browser.post('/api/sync', { account, mutations: [create('exercise', 'broken', paradiddle())] }),
    'POST /api/sync failed: Error',
  ],
])('S1: a record that the table holds in a shape no answer can carry makes %s an error inside the Worker, not an answer that the app could not read', async (_, ask, logged) => {
  const browser = await signIn(server())
  const account = (await browser.account())?.id ?? ''
  // Saved at no time at all: what only a change to the table from outside the Worker leaves.
  await database().prepare("INSERT INTO record (user_id, kind, id, version, doc, saved_at) VALUES (?1, 'exercise', 'broken', 1, '{}', 'last Tuesday')").bind(account).run()
  const written = terminal()

  const answer = await ask(browser, account)

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(written()).toEqual([logged])
})

test('S14: a version that holds more records than an answer does, which no push can write, makes the pull an error inside the Worker: it sends no part of a version and no part without a record', async () => {
  const browser = await signIn(server())
  const account = (await browser.account())?.id ?? ''
  const oneVersion = exercises(MAX_PULL_RECORDS + 1).map((id) => database().prepare("INSERT INTO record (user_id, kind, id, version, doc, saved_at) VALUES (?1, 'exercise', ?2, 1, '{}', 1)").bind(account, id))
  await database().batch([database().prepare('INSERT INTO account_sync (user_id, seq) VALUES (?1, 1)').bind(account), ...oneVersion])
  const written = terminal()

  const answer = await browser.get(`/api/sync?account=${account}`)

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(written()).toEqual(['GET /api/sync failed: Error'])
})

// What the spec does not say, pinned as this server reads it.

test('S13: a delete is never refused by an account that is full, also not one for a record the account never had', async () => {
  const account = await device(await signIn(server()))
  await filled(account, MAX_LIVE_RECORDS)
  const gone = { ...create('exercise', 'never-there', paradiddle()), doc: null }

  const answers = await push(account, [gone])

  expect(answers).toEqual([{ status: 'ok', version: MAX_LIVE_RECORDS / MAX_MUTATIONS_PER_PUSH + 1 }])
})

test('S9: a save made from the version of a deleted record brings the record back, and S13: not into an account that is full', async () => {
  const account = await device(await signIn(server()))
  const held = await filled(account, MAX_LIVE_RECORDS)
  const [first, second] = exercises(2).map((id) => ({ id, version: held.get(id)?.version ?? Number.NaN }))
  const deletionMarks = (await push(account, [deletion('exercise', first.id, first.version), deletion('exercise', second.id, second.version)])).map(versionIn)
  const back = edit('exercise', first.id, deletionMarks[0], paradiddle('Back again'))

  const answers = await push(account, [back, create('exercise', 'in-its-place', paradiddle()), edit('exercise', second.id, deletionMarks[1], paradiddle('Too late'))])

  const version = versionIn(answers[0])
  expect(answers).toEqual([{ status: 'ok', version }, { status: 'ok', version }, { status: 'rejected', reason: 'account-full' }])
  const now = await pull(account, version - 1)
  expect(now.changed).toContainEqual(leftBy(back, version))
  expect(now.live).toHaveLength(MAX_LIVE_RECORDS)
})

/** A limit that lets each account make `most` requests, and keeps the keys it was asked about. */
function limitOf(most: number) {
  const keys: string[] = []
  const limit: RateLimit = {
    limit: async ({ key }) => {
      keys.push(key)
      return { success: keys.filter((one) => one === key).length <= most }
    },
  }
  return { limit, keys }
}

test('S13: pulls and pushes count together for an account, whichever device sends them: over the limit both are answered 429 too-many, nothing is applied, and another account goes on', async () => {
  const { limit, keys } = limitOf(3)
  const on = server({ SYNC_LIMIT: limit })
  const email = newAddress()
  const browsers = [await signIn(on, email), await signIn(on, email)]
  const [tablet, laptop, other] = [await device(browsers[0]), await device(browsers[1]), await device(await signIn(on))]
  await pull(tablet)
  await push(laptop, [create('exercise', 'paradiddle', paradiddle())])
  await pull(laptop)

  const refused = [
    await browsers[0].get(`/api/sync?account=${tablet.account}`),
    await browsers[1].post('/api/sync', { account: laptop.account, mutations: [create('exercise', 'flam', paradiddle('Flam'))] }),
  ]

  for (const answer of refused) {
    expect(answer.status).toBe(429)
    expect(await answer.json()).toEqual({ error: 'too-many' })
  }
  expect(await totalsOf(tablet.account)).toMatchObject({ records: 1 })
  expect(await pull(other)).toMatchObject({ changed: [] })
  expect(new Set(keys)).toEqual(new Set([tablet.account, other.account]))
})

test('S13: a request of nobody who is signed in is answered 401 and not counted, and one over the limit is refused before its body is read', async () => {
  const { limit, keys } = limitOf(0)
  const on = server({ SYNC_LIMIT: limit })

  expect((await on.browser().get('/api/sync?account=whoever')).status).toBe(401)
  expect(keys).toEqual([])

  const browser = await signIn(on)
  expect((await browser.postText('/api/sync', 'no JSON')).status).toBe(429)
})

test('S13: the limit that wrangler.jsonc sets lets a device sync', async () => {
  const account = await device(await signIn(server({ SYNC_LIMIT: env.SYNC_LIMIT })))
  expect(env.SYNC_LIMIT).toBeDefined()
  expect(await pull(account)).toMatchObject({ changed: [] })
})
