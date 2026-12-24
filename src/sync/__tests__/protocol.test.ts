import { describe, expect, it } from 'vitest'
import {
  type Content,
  contentSize,
  ERROR_STATUS,
  type ErrorCode,
  KINDS,
  MAX_ACCOUNT_BYTES,
  MAX_ACCOUNT_ROWS,
  MAX_CONTENT_BYTES,
  MAX_ID_LENGTH,
  MAX_LIVE_RECORDS,
  MAX_MUTATIONS_PER_DAY,
  MAX_MUTATIONS_PER_PUSH,
  MAX_PULL_RECORDS,
  MAX_PUSH_BYTES,
  MAX_PUSH_CONTENT_BYTES,
  parseAccountVersion,
  parseErrorAnswer,
  parseMutation,
  parsePullAnswer,
  parsePullQuery,
  parsePushAnswers,
  parsePushBody,
  REJECT_REASONS,
  sameContent,
} from '../protocol'

/** A copy of an object from outside without one of its fields. */
const without = (key: string, fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).filter(([name]) => name !== key))

/** What a parser gives for input it could read, and for input that does not have the shape. */
const good = (value: unknown) => ({ ok: true, value })
const failed = { ok: false }

/** A number too large for JSON's reader to hold: it reads `1e999` as Infinity. */
const infinite: unknown = JSON.parse('1e999')

describe('the shapes', () => {
  it('knows the four kinds of record that sync', () => {
    expect(KINDS).toEqual(['exercise', 'routine', 'settings', 'routine-prefs'])
  })

  it('S13: a mutation is rejected for one of three reasons', () => {
    expect(REJECT_REASONS).toEqual(['too-large', 'account-full', 'invalid'])
  })
})

describe('the limits', () => {
  it('S13: a content may have 256 KB, an account 2,000 records that are not deleted, a push 50 mutations and an id 128 characters', () => {
    expect(MAX_CONTENT_BYTES).toBe(262_144)
    expect(MAX_LIVE_RECORDS).toBe(2000)
    expect(MAX_MUTATIONS_PER_PUSH).toBe(50)
    expect(MAX_ID_LENGTH).toBe(128)
  })

  it('S13: an account may hold 10 MB of contents and 10,000 records and deletion marks, and have 5,000 mutations applied in a day', () => {
    expect(MAX_ACCOUNT_BYTES).toBe(10_485_760)
    expect(MAX_ACCOUNT_ROWS).toBe(10_000)
    expect(MAX_MUTATIONS_PER_DAY).toBe(5000)
  })

  it('S13: the body of a push may have 1 MB of contents, which any one content is well within, and 128 KB more', () => {
    expect(MAX_PUSH_CONTENT_BYTES).toBe(1_048_576)
    expect(MAX_PUSH_BYTES).toBe(1_048_576 + 131_072)
    expect(MAX_CONTENT_BYTES).toBeLessThan(MAX_PUSH_CONTENT_BYTES)
  })

  it('S13: the largest push that a device puts together is within that, and what it has beyond its contents is more than 64 KB', () => {
    // Everything as long as it gets: an id of 128 characters that JSON writes as six bytes each, the longest
    // kind, the largest whole number, the longest number there is, and contents of 1 MB in all.
    // The characters that take six bytes are the control characters that JSON has no shorter name for.
    const sixBytes = Array.from({ length: 0x20 }, (_, unit) => String.fromCharCode(unit)).filter((character) => JSON.stringify(character).length === 8)
    const longest = (n: number) => '\u0000'.repeat(MAX_ID_LENGTH - 2) + sixBytes[Math.floor(n / sixBytes.length)] + sixBytes[n % sixBytes.length]
    // A quote is two bytes in JSON. Were a content escaped again inside a push, it would take three there.
    const share = Math.floor(MAX_PUSH_CONTENT_BYTES / MAX_MUTATIONS_PER_PUSH)
    const contentOf = (bytes: number) => '"'.repeat(Math.floor((bytes - 2) / 2)) + 'x'.repeat(bytes % 2)
    const sizes = Array.from({ length: MAX_MUTATIONS_PER_PUSH }, (_, n) => (n === 0 ? MAX_PUSH_CONTENT_BYTES - share * (MAX_MUTATIONS_PER_PUSH - 1) : share))
    const largest = {
      account: 'a'.repeat(32),
      mutations: sizes.map((bytes, n) => ({
        mutationId: longest(n),
        kind: 'routine-prefs',
        id: longest(n),
        base: Number.MAX_SAFE_INTEGER,
        doc: contentOf(bytes),
        savedAt: -8_640_000_000_000_000,
      })),
    }
    const read = parsePushBody(JSON.parse(JSON.stringify(largest)))
    const contents = read.ok ? read.value.mutations.map((mutation) => (mutation.ok ? contentSize(mutation.value.doc ?? '') : Number.NaN)) : []
    expect(contents.reduce((sum, bytes) => sum + bytes, 0)).toBe(MAX_PUSH_CONTENT_BYTES)

    const bytes = new TextEncoder().encode(JSON.stringify(largest)).length

    expect(bytes).toBeLessThanOrEqual(MAX_PUSH_BYTES)
    expect(bytes - MAX_PUSH_CONTENT_BYTES).toBeGreaterThan(64 * 1024)
  })
})

describe('contentSize', () => {
  /** What the server stores for a content, measured by the platform and not by the module. */
  const storedBytes = (doc: NonNullable<unknown>) => new TextEncoder().encode(JSON.stringify(doc)).length

  it('S13: a content is as large as the UTF-8 bytes of its JSON', () => {
    // {"a":"x"} is nine characters of one byte each.
    expect(contentSize({ a: 'x' })).toBe(9)
    // ü takes two bytes, € three, and 😀, two code units in JavaScript, four.
    expect(contentSize({ a: 'ü' })).toBe(10)
    expect(contentSize({ a: '€' })).toBe(11)
    expect(contentSize({ a: '😀' })).toBe(12)
  })

  it.each([
    ['the last character of one byte', '\u007f'],
    ['the first of two bytes', '\u0080'],
    ['the last of two bytes', '\u07ff'],
    ['the first of three bytes', '\u0800'],
    ['the last before the surrogates', '\ud7ff'],
    ['the first after the surrogates', '\ue000'],
    ['the last of three bytes', '\uffff'],
    ['the first of four bytes', '\u{10000}'],
    ['the last character there is', '\u{10ffff}'],
    // JSON writes half a pair as an escape of six characters, so none is ever left to measure.
    ['a first half of a pair without its second', '\ud83d'],
    ['a second half of a pair without its first', '\ude00'],
  ])('S13: %s is measured as the server stores it', (_, text) => {
    expect(contentSize(text)).toBe(storedBytes(text))
    expect(contentSize({ title: `Shuffle ${text}`, bars: [text, 1, null, true] })).toBe(storedBytes({ title: `Shuffle ${text}`, bars: [text, 1, null, true] }))
  })

  it('S13: a content that is no object has a size too', () => {
    expect(contentSize('ü')).toBe(4)
    expect(contentSize(120)).toBe(3)
    expect(contentSize(false)).toBe(5)
    expect(contentSize([])).toBe(2)
  })
})

describe('the error codes', () => {
  it.each([
    ['S13', 'bad-request', 400],
    ['S6', 'not-signed-in', 401],
    ['S5', 'bad-origin', 403],
    ['S1', 'not-found', 404],
    ['S18', 'wrong-account', 409],
    ['S13', 'too-large', 413],
    ['S13', 'too-many', 429],
    ['S3', 'auth-not-configured', 503],
  ] as const)('%s: %s answers %i', (_, code, status) => {
    expect(ERROR_STATUS[code]).toBe(status)
  })

  it('server-error answers 500', () => {
    expect(ERROR_STATUS['server-error']).toBe(500)
  })

  it('has no other code', () => {
    expect(Object.keys(ERROR_STATUS)).toHaveLength(9)
  })
})

/**
 * A mutation as a device sends it: an edit of an exercise made from version 3. It parses, and every bad
 * mutation below is this one with exactly one field changed or left out.
 */
const mutation = (changes: Record<string, unknown> = {}) => ({
  mutationId: 'm-1',
  kind: 'exercise',
  id: 'paradiddle',
  base: 3,
  doc: { exercise: { title: 'Paradiddle' } },
  savedAt: 1_766_500_000_000,
  ...changes,
})

describe('parseErrorAnswer', () => {
  it.each(Object.entries(ERROR_STATUS) as Array<[ErrorCode, number]>)('Y13: reads the code %s from a body that carries it, under its status %i', (error, status) => {
    expect(parseErrorAnswer({ error }, status)).toEqual({ ok: true, value: error })
  })

  it.each<[string, unknown, number]>([
    ['a code under the status of another', { error: 'not-signed-in' }, 500],
    ['a code this version does not know', { error: 'teapot' }, 418],
    ['the name of something every object has', { error: 'constructor' }, 500],
    ['a list with a code in it', { error: ['not-signed-in'] }, 401],
    ['a body without a code', {}, 401],
    ['a body that is a text', 'not-signed-in', 401],
    ['no body', null, 401],
  ])('Y13: %s is no error answer of the server’s', (_, body, status) => {
    expect(parseErrorAnswer(body, status)).toEqual({ ok: false })
  })
})

describe('a parser\'s result', () => {
  it('cannot be changed for the next caller by the one who got it', () => {
    const first: { ok: boolean } = parseMutation(null)
    expect(() => {
      first.ok = true
    }).toThrow(TypeError)
    expect(parseMutation(null)).toEqual(failed)
  })
})

describe('parseMutation', () => {
  it('S13: a mutation with its six fields parses', () => {
    expect(parseMutation(mutation())).toEqual(good(mutation()))
  })

  it('keeps the six fields and nothing else that was sent', () => {
    expect(parseMutation(mutation({ user: 'another-account', version: 9 }))).toEqual(good(mutation()))
  })

  it.each([
    ['of an unknown kind', mutation({ kind: 'recording' })],
    ['whose kind is a name that every object has', mutation({ kind: 'constructor' })],
    ['without a kind', without('kind', mutation())],
    ['with an empty id', mutation({ id: '' })],
    ['with an id of 129 characters', mutation({ id: 'a'.repeat(129) })],
    ['whose id is no text', mutation({ id: 7 })],
    ['without an id', without('id', mutation())],
    ['whose base is a fraction', mutation({ base: 1.5 })],
    ['whose base is below 0', mutation({ base: -1 })],
    ['whose base is text', mutation({ base: '3' })],
    ['whose base is too large to be told from its neighbours', mutation({ base: 2 ** 53 })],
    ['whose base is infinite', mutation({ base: infinite })],
    ['without a base', without('base', mutation())],
    ['with an empty mutationId', mutation({ mutationId: '' })],
    ['with a mutationId of 129 characters', mutation({ mutationId: 'a'.repeat(129) })],
    ['whose mutationId is no text', mutation({ mutationId: 7 })],
    ['without a mutationId', without('mutationId', mutation())],
    ['whose savedAt is text', mutation({ savedAt: '1766500000000' })],
    ['whose savedAt is infinite', mutation({ savedAt: infinite })],
    ['whose savedAt is a millisecond past the last date there is', mutation({ savedAt: 8_640_000_000_000_001 })],
    ['whose savedAt is no number at all', mutation({ savedAt: Number.NaN })],
    ['without a savedAt', without('savedAt', mutation())],
    ['without a doc', without('doc', mutation())],
    ['whose id ends in the first half of a character', mutation({ id: 'flam\ud83e' })],
    ['whose id starts with the second half of a character', mutation({ id: '\udd41flam' })],
    ['whose id has the two halves of a character the wrong way round', mutation({ id: 'flam\udd41\ud83e' })],
    ['whose mutationId is the first half of a character', mutation({ mutationId: '\ud800' })],
    ['whose mutationId is the second half of a character', mutation({ mutationId: '\udc00' })],
  ])('S13: a mutation %s does not parse', (_, value) => {
    expect(parseMutation(value)).toEqual(failed)
  })

  it('S13: an id may hold a character of two halves, a record\'s and a mutation\'s', () => {
    const whole = mutation({ id: 'flam-\ud83e\udd41', mutationId: '\ud83e\udd41' })
    expect(parseMutation(whole)).toEqual(good(whole))
  })

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['text', 'exercise'],
    ['a number', 7],
    ['a list of mutations', [mutation()]],
  ])('S13: %s is no mutation', (_, value) => {
    expect(parseMutation(value)).toEqual(failed)
  })

  it('S13: an id of 128 characters is still good, a record\'s and a mutation\'s', () => {
    const longest = mutation({ id: 'a'.repeat(128), mutationId: 'b'.repeat(128) })
    expect(parseMutation(longest)).toEqual(good(longest))
  })

  it('S8: a base of null says that the account never had the record', () => {
    expect(parseMutation(mutation({ base: null }))).toEqual(good(mutation({ base: null })))
  })

  it('S13: a base of 0 is a whole number', () => {
    expect(parseMutation(mutation({ base: 0 }))).toEqual(good(mutation({ base: 0 })))
  })

  it('S9: a doc of null is a delete', () => {
    expect(parseMutation(mutation({ doc: null }))).toEqual(good(mutation({ doc: null })))
  })

  it.each([[0], [false], [''], ['text'], [[]], [{}], [{ exercise: { bars: [{ notes: null }] }, source: 7 }]])('S17: a doc of %j is taken as it is', (doc) => {
    expect(parseMutation(mutation({ doc }))).toEqual(good(mutation({ doc })))
  })

  it.each([[0], [-1], [0.5], [8_640_000_000_000_000]])('S13: a savedAt of %j is a time', (savedAt) => {
    expect(parseMutation(mutation({ savedAt }))).toEqual(good(mutation({ savedAt })))
  })
})

/** A push of one mutation as a device sends it. It parses; a bad one is this with one thing changed. */
const push = (changes: Record<string, unknown> = {}) => ({ account: 'account-1', mutations: [mutation()], ...changes })

/** So many mutations, each for an exercise of its own. */
const mutations = (count: number) => Array.from({ length: count }, (_, i) => mutation({ mutationId: `m-${i}`, id: `exercise-${i}` }))

describe('parsePushBody', () => {
  it('S13: a push names its account and holds its mutations in the order sent', () => {
    const [first, second, third] = mutations(3)
    expect(parsePushBody({ account: 'account-1', mutations: [third, first, second] })).toEqual(good({ account: 'account-1', mutations: [good(third), good(first), good(second)] }))
  })

  it('keeps the account and the mutations and nothing else that was sent', () => {
    expect(parsePushBody(push({ user: 'another-account' }))).toEqual(good({ account: 'account-1', mutations: [good(mutation())] }))
  })

  it('a push without a single mutation parses', () => {
    expect(parsePushBody(push({ mutations: [] }))).toEqual(good({ account: 'account-1', mutations: [] }))
  })

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['text', '<html>Bad Gateway</html>'],
    ['a number', 7],
    ['a list of pushes', [push()]],
  ])('S13: a push body that is %s is a bad request', (_, body) => {
    expect(parsePushBody(body)).toEqual(failed)
  })

  it.each([
    ['without an account', without('account', push())],
    ['with an empty account', push({ account: '' })],
    ['whose account is no text', push({ account: 7 })],
    ['whose account is null', push({ account: null })],
  ])('S18: a push %s is a bad request', (_, body) => {
    expect(parsePushBody(body)).toEqual(failed)
  })

  it.each([
    ['the first half of a character', 'account-1\ud83e'],
    ['the second half of a character', '\udd41account-1'],
  ])('S13: a push whose account holds %s with no other half is a bad request', (_, account) => {
    expect(parsePushBody(push({ account }))).toEqual(failed)
  })

  it.each([
    ['without mutations', without('mutations', push())],
    ['whose mutations are one mutation and no list', push({ mutations: mutation() })],
    ['whose mutations are text', push({ mutations: 'none' })],
    ['whose mutations are null', push({ mutations: null })],
  ])('S13: a push %s is a bad request', (_, body) => {
    expect(parsePushBody(body)).toEqual(failed)
  })

  it('S13: a push with 50 mutations parses', () => {
    expect(parsePushBody(push({ mutations: mutations(50) }))).toEqual(good({ account: 'account-1', mutations: mutations(50).map(good) }))
  })

  it('S13: a push with 51 mutations is a bad request', () => {
    expect(parsePushBody(push({ mutations: mutations(51) }))).toEqual(failed)
  })

  it('S13: a push with 51 entries is a bad request also when none of them is a mutation', () => {
    expect(parsePushBody(push({ mutations: Array.from({ length: 51 }, () => null) }))).toEqual(failed)
  })

  it('S13: a push with two mutations for one record is a bad request', () => {
    const again = mutation({ mutationId: 'm-2', base: 4, doc: null })
    expect(parsePushBody(push({ mutations: [mutation(), ...mutations(2), again] }))).toEqual(failed)
  })

  it('S13: a routine and its Keep running share an id and are two records', () => {
    const routine = mutation({ kind: 'routine', id: 'warm-up' })
    const keepRunning = mutation({ mutationId: 'm-2', kind: 'routine-prefs', id: 'warm-up' })
    expect(parsePushBody(push({ mutations: [routine, keepRunning] }))).toEqual(good({ account: 'account-1', mutations: [good(routine), good(keepRunning)] }))
  })

  it('S13: a mutation that does not parse keeps its place and leaves the others of its push as they are', () => {
    const [first, second] = mutations(2)
    expect(parsePushBody(push({ mutations: [first, mutation({ kind: 'recording' }), null, second] }))).toEqual(
      good({ account: 'account-1', mutations: [good(first), failed, failed, good(second)] }),
    )
  })

  it('S13: a mutation that does not parse is not a second one for its record', () => {
    const unreadable = mutation({ mutationId: 'm-2', base: 'three' })
    expect(parsePushBody(push({ mutations: [mutation(), unreadable, unreadable] }))).toEqual(good({ account: 'account-1', mutations: [good(mutation()), failed, failed] }))
  })

  it('S13: a push with two mutations with one mutation id is a bad request', () => {
    const [first, second, third] = mutations(3)
    expect(parsePushBody(push({ mutations: [first, second, { ...third, mutationId: first.mutationId }] }))).toEqual(failed)
  })

  it('S13: a mutation that does not parse is not a second one with its mutation id', () => {
    const unreadable = mutation({ id: 'flam', base: 'three' })
    expect(parsePushBody(push({ mutations: [mutation(), unreadable] }))).toEqual(good({ account: 'account-1', mutations: [good(mutation()), failed] }))
  })
})

describe('parsePullQuery', () => {
  it('S14: a pull without since asks for everything', () => {
    expect(parsePullQuery({ account: 'account-1' })).toStrictEqual(good({ account: 'account-1' }))
  })

  it.each([
    ['0', 0],
    ['12', 12],
    ['007', 7],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ])('S14: a since of %j asks for what changed after version %i', (since, version) => {
    expect(parsePullQuery({ account: 'account-1', since })).toEqual(good({ account: 'account-1', since: version }))
  })

  it.each([
    ['empty', ''],
    ['below 0', '-1'],
    ['a fraction', '1.5'],
    ['written with an exponent', '1e3'],
    ['written in hexadecimal', '0x10'],
    ['written with a space before it', ' 1'],
    ['written with a space after it', '1 '],
    ['written in words', 'twelve'],
    ['written in digits that are not 0 to 9', '١٢'],
    ['too large to be told from its neighbours', '9007199254740992'],
    ['a number and no text', 12],
    ['given twice', ['1', '2']],
    ['null', null],
  ])('S14: a pull whose since is %s is a bad request', (_, since) => {
    expect(parsePullQuery({ account: 'account-1', since })).toEqual(failed)
  })

  it.each([
    ['without an account', { since: '12' }],
    ['with an empty account', { account: '', since: '12' }],
    ['whose account is no text', { account: 7, since: '12' }],
  ])('S18: a pull %s is a bad request', (_, query) => {
    expect(parsePullQuery(query)).toEqual(failed)
  })

  it('S13: a pull whose account holds half a character is a bad request', () => {
    expect(parsePullQuery({ account: 'account-1\ud83e' })).toEqual(failed)
  })

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['text', 'account=account-1'],
    ['a number', 7],
  ])('S14: a pull query that is %s is a bad request', (_, query) => {
    expect(parsePullQuery(query)).toEqual(failed)
  })

  it('keeps the account and since and nothing else that was sent', () => {
    expect(parsePullQuery({ account: 'account-1', since: '12', user: 'another-account' })).toStrictEqual(good({ account: 'account-1', since: 12 }))
  })
})

/** An exercise as the account holds it, at version 7. It parses; a bad one is this with one field changed or left out. */
const accountVersion = (changes: Record<string, unknown> = {}) => ({ version: 7, doc: { exercise: { title: 'Paradiddle' } }, savedAt: 1_766_500_000_000, ...changes })

describe('parseAccountVersion', () => {
  it('S10: a record as the account holds it has its version, its content and when it was saved', () => {
    expect(parseAccountVersion(accountVersion())).toEqual(good(accountVersion()))
  })

  it('S9: a doc of null is a deleted record', () => {
    expect(parseAccountVersion(accountVersion({ doc: null }))).toEqual(good(accountVersion({ doc: null })))
  })

  it('S11: a version of 0 is a whole number', () => {
    expect(parseAccountVersion(accountVersion({ version: 0 }))).toEqual(good(accountVersion({ version: 0 })))
  })

  it('keeps the three fields and nothing else that was sent', () => {
    expect(parseAccountVersion(accountVersion({ kind: 'exercise', id: 'paradiddle' }))).toStrictEqual(good(accountVersion()))
  })

  it.each([
    ['without a version', without('version', accountVersion())],
    ['whose version is a fraction', accountVersion({ version: 7.5 })],
    ['whose version is below 0', accountVersion({ version: -1 })],
    ['whose version is text', accountVersion({ version: '7' })],
    ['whose version is null', accountVersion({ version: null })],
    // Read as null, a doc that was left out would delete the record on the device.
    ['without a doc', without('doc', accountVersion())],
    ['without a savedAt', without('savedAt', accountVersion())],
    ['whose savedAt is text', accountVersion({ savedAt: 'yesterday' })],
    ['whose savedAt is infinite', accountVersion({ savedAt: infinite })],
  ])('S10: a record of the account %s does not parse', (_, value) => {
    expect(parseAccountVersion(value)).toEqual(failed)
  })

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['text', '<html>Bad Gateway</html>'],
    ['a number', 7],
    ['a list of records', [accountVersion()]],
  ])('S10: %s is no record of the account', (_, value) => {
    expect(parseAccountVersion(value)).toEqual(failed)
  })
})

/** The body a push is answered with. */
const answers = (...list: unknown[]) => ({ answers: list })

/** The three answers, each as the server gives it. */
const ok = { status: 'ok', version: 8 }
const conflict = { status: 'conflict', current: accountVersion() }
const noTrace = { status: 'conflict', current: null }
const rejected = { status: 'rejected', reason: 'too-large' }

describe('parsePushAnswers', () => {
  it('Y5: an ok answer carries the version the mutation produced', () => {
    expect(parsePushAnswers(answers(ok), 1)).toEqual(good(answers(ok)))
  })

  it('S10: a conflict answer carries the record as the account holds it', () => {
    expect(parsePushAnswers(answers(conflict), 1)).toEqual(good(answers(conflict)))
  })

  it('S10: a conflict answer carries null when the account has no trace of the record', () => {
    expect(parsePushAnswers(answers(noTrace), 1)).toEqual(good(answers(noTrace)))
  })

  it.each([['too-large'], ['account-full'], ['invalid']])('S13: a rejected answer says %s', (reason) => {
    expect(parsePushAnswers(answers({ status: 'rejected', reason }), 1)).toEqual(good(answers({ status: 'rejected', reason })))
  })

  it('gives the answers in the order the server gave them, which is the order sent', () => {
    expect(parsePushAnswers(answers(rejected, ok, noTrace, conflict), 4)).toEqual(good(answers(rejected, ok, noTrace, conflict)))
  })

  it('a push of no mutations is answered with no answers', () => {
    expect(parsePushAnswers(answers(), 0)).toEqual(good(answers()))
  })

  it('fewer answers than mutations were sent do not parse', () => {
    expect(parsePushAnswers(answers(ok), 2)).toEqual(failed)
    expect(parsePushAnswers(answers(), 1)).toEqual(failed)
  })

  it('more answers than mutations were sent do not parse', () => {
    expect(parsePushAnswers(answers(ok, ok), 1)).toEqual(failed)
    expect(parsePushAnswers(answers(ok), 0)).toEqual(failed)
  })

  it('a rejected answer carries its reason and never a version, whatever was sent with it', () => {
    expect(parsePushAnswers(answers({ ...rejected, version: 8, current: accountVersion() }), 1)).toStrictEqual(good(answers(rejected)))
  })

  it('an ok answer carries its version and nothing else that was sent', () => {
    expect(parsePushAnswers(answers({ ...ok, current: accountVersion(), reason: 'invalid' }), 1)).toStrictEqual(good(answers(ok)))
  })

  it('a conflict answer carries the account\'s record and nothing else that was sent', () => {
    const more = { status: 'conflict', current: accountVersion({ kind: 'exercise' }), version: 8, reason: 'invalid' }
    expect(parsePushAnswers(answers(more), 1)).toStrictEqual(good(answers(conflict)))
    expect(parsePushAnswers(answers({ ...noTrace, version: 8 }), 1)).toStrictEqual(good(answers(noTrace)))
  })

  it.each([
    ['an ok answer without a version', { status: 'ok' }],
    ['an ok answer whose version is a fraction', { status: 'ok', version: 8.5 }],
    ['an ok answer whose version is below 0', { status: 'ok', version: -1 }],
    ['an ok answer whose version is text', { status: 'ok', version: '8' }],
    // Read as null, a current that was left out would say that the account has no trace of the record.
    ['a conflict answer without current', { status: 'conflict' }],
    // Read as null, a doc that was left out would say that the account deleted the record.
    ['a conflict answer whose current has no doc', { status: 'conflict', current: without('doc', accountVersion()) }],
    ['a conflict answer whose current has no version', { status: 'conflict', current: without('version', accountVersion()) }],
    ['a conflict answer whose current is text', { status: 'conflict', current: 'none' }],
    ['a rejected answer without a reason', { status: 'rejected' }],
    ['a rejected answer with a reason nobody knows', { status: 'rejected', reason: 'too-late' }],
    ['a rejected answer whose reason is a name that every list has', { status: 'rejected', reason: 'length' }],
    ['an answer of a status nobody knows', { status: 'done', version: 8 }],
    ['an answer without a status', { version: 8 }],
    ['an answer that is null', null],
    ['an answer that is text', 'ok'],
  ])('%s does not parse', (_, answer) => {
    expect(parsePushAnswers(answers(answer), 1)).toEqual(failed)
  })

  it('keeps the answers and nothing else that the body held', () => {
    expect(parsePushAnswers({ ...answers(ok), cursor: 9 }, 1)).toStrictEqual(good(answers(ok)))
  })

  it('one answer that does not parse fails them all', () => {
    expect(parsePushAnswers(answers(ok, { status: 'done' }, ok), 3)).toEqual(failed)
  })

  // Asked with a count of 0, so that a body without answers cannot pass for one with none.
  it.each([
    ['null', null],
    ['nothing', undefined],
    ['a proxy\'s error page', '<html>Bad Gateway</html>'],
    ['a number', 7],
    ['a list and no object', []],
    ['an object without answers', {}],
    ['an object whose answers are null', { answers: null }],
    ['an object whose answers are no list', { answers: {} }],
    ['an error answer', { error: 'not-signed-in' }],
  ])('a body that is %s is no answer to a push', (_, body) => {
    expect(parsePushAnswers(body, 0)).toEqual(failed)
  })
})

/** A changed record in a pull's answer: the exercise above. */
const changed = (changes: Record<string, unknown> = {}) => ({ kind: 'exercise', id: 'paradiddle', ...accountVersion(), ...changes })

/**
 * The last answer of a pull: one changed record, two live ones, and no more to come. It parses; a bad one is
 * this with one thing changed.
 */
const pull = (changes: Record<string, unknown> = {}) => ({
  cursor: 9,
  changed: [changed()],
  live: [
    ['exercise', 'paradiddle'],
    ['settings', 'user'],
  ],
  more: false,
  ...changes,
})

/**
 * A part of a pull's answer: two changed records, the cursor at the version of the last one, no live records,
 * and more to come. It parses; a bad one is this with one thing changed.
 */
const part = (changes: Record<string, unknown> = {}) => ({
  cursor: 8,
  changed: [changed(), changed({ id: 'flam', version: 8 })],
  live: [],
  more: true,
  ...changes,
})

/** So many changed records, each a different exercise, at versions that go up by one from 1. */
const changedRecords = (count: number) => Array.from({ length: count }, (_, at) => changed({ id: `exercise-${at}`, version: at + 1 }))

describe('parsePullAnswer', () => {
  it('S14: the last answer of a pull has the cursor, the changed records, the names of the live ones, and says that there is no more', () => {
    expect(parsePullAnswer(pull())).toEqual(good(pull()))
  })

  it('S14: an account without a record answers with a cursor of 0, two empty lists and no more', () => {
    const empty = { cursor: 0, changed: [], live: [], more: false }
    expect(parsePullAnswer(empty)).toEqual(good(empty))
  })

  it('S14: a part says that there is more, names no live records, and has the version of its last record as its cursor', () => {
    expect(parsePullAnswer(part())).toEqual(good(part()))
  })

  it('S14: an answer may hold 50 changed records, a part and the last one alike', () => {
    const fifty = changedRecords(MAX_PULL_RECORDS)
    expect(parsePullAnswer(pull({ cursor: 60, changed: fifty }))).toEqual(good(pull({ cursor: 60, changed: fifty })))
    expect(parsePullAnswer(part({ cursor: 50, changed: fifty }))).toEqual(good(part({ cursor: 50, changed: fifty })))
  })

  it('S14: an answer has room for everything that one push writes, so that a version never has to be split', () => {
    expect(MAX_PULL_RECORDS).toBe(50)
    expect(MAX_PULL_RECORDS).toBeGreaterThanOrEqual(MAX_MUTATIONS_PER_PUSH)
  })

  it('S14: the records that one push wrote share a version, and are in order with the ones before and after', () => {
    const answer = pull({ changed: [changed({ id: 'flam', version: 6 }), changed(), changed({ kind: 'routine', id: 'warm-up' }), changed({ id: 'drag', version: 8 })] })
    expect(parsePullAnswer(answer)).toEqual(good(answer))
  })

  it('S14: a changed record with a doc of null is a deleted one', () => {
    const deleted = pull({ changed: [changed({ doc: null })], live: [] })
    expect(parsePullAnswer(deleted)).toEqual(good(deleted))
  })

  it('S14: the changed records and the live ones keep their order', () => {
    const routine = changed({ kind: 'routine', id: 'warm-up', version: 8 })
    const answer = pull({ changed: [changed(), routine], live: [['routine', 'warm-up'], ['exercise', 'paradiddle'], ['routine-prefs', 'warm-up']] })
    expect(parsePullAnswer(answer)).toEqual(good(answer))
  })

  it('keeps what the shape names and nothing else that was sent', () => {
    const more = pull({ changed: [changed({ user: 'another-account' })], user: 'another-account' })
    expect(parsePullAnswer(more)).toStrictEqual(good(pull()))
  })

  it.each([
    ['without a cursor', without('cursor', pull())],
    ['whose cursor is a fraction', pull({ cursor: 9.5 })],
    ['whose cursor is below 0', pull({ cursor: -1 })],
    ['whose cursor is text', pull({ cursor: '9' })],
    ['whose cursor is null', pull({ cursor: null })],
    ['without changed', without('changed', pull())],
    ['whose changed is one record and no list', pull({ changed: changed() })],
    ['without live', without('live', pull())],
    ['whose live is one name and no list', pull({ live: 'exercise' })],
    ['with a changed record of a kind nobody knows', pull({ changed: [changed({ kind: 'recording' })] })],
    ['with a changed record without a kind', pull({ changed: [without('kind', changed())] })],
    ['with a changed record with an empty id', pull({ changed: [changed({ id: '' })] })],
    ['with a changed record with an id of 129 characters', pull({ changed: [changed({ id: 'a'.repeat(129) })] })],
    ['with a changed record without an id', pull({ changed: [without('id', changed())] })],
    ['with a changed record without a version', pull({ changed: [without('version', changed())] })],
    ['with a changed record whose version is a fraction', pull({ changed: [changed({ version: 7.5 })] })],
    // Read as null, a doc that was left out would delete the record on the device.
    ['with a changed record without a doc', pull({ changed: [without('doc', changed())] })],
    ['with a changed record without a savedAt', pull({ changed: [without('savedAt', changed())] })],
    ['with a changed record that is null', pull({ changed: [null] })],
    ['with a live record of a kind nobody knows', pull({ live: [['recording', 'take-1']] })],
    ['with a live record whose id is no text', pull({ live: [['exercise', 7]] })],
    ['with a live record with an empty id', pull({ live: [['exercise', '']] })],
    ['with a live record whose id ends in half a character', pull({ live: [['exercise', 'flam\ud83e']] })],
    ['with a live record named by its kind alone', pull({ live: [['exercise']] })],
    ['with a live record named by three things', pull({ live: [['exercise', 'paradiddle', 7]] })],
    ['with a live record named by an object', pull({ live: [{ kind: 'exercise', id: 'paradiddle' }] })],
    ['with a live record named by two letters', pull({ live: ['ex'] })],
    // Read as "no more", an answer out of an old cache would end a pull that has not got everything.
    ['that does not say whether there is more', without('more', pull())],
    ['whose more is text', pull({ more: 'false' })],
    ['whose more is a number', pull({ more: 0 })],
    ['whose more is null', pull({ more: null })],
    ['with 51 changed records', pull({ cursor: 60, changed: changedRecords(MAX_PULL_RECORDS + 1) })],
    ['whose changed records are not in the order of their versions', pull({ changed: [changed({ id: 'flam', version: 8 }), changed()] })],
    ['whose changed records fall back to a lower version at the end', pull({ changed: [changed(), changed({ id: 'flam', version: 8 }), changed({ id: 'drag', version: 7 })] })],
    // A device that took the live records of a part for all there are would delete the rest.
    ['that says there is more and names live records', part({ live: [['exercise', 'paradiddle']] })],
    ['that says there is more and has no list of live records', without('live', part())],
    ['that says there is more and whose records do not parse', part({ changed: [changed(), changed({ id: '', version: 8 })] })],
    // A part that holds nothing, or whose cursor is not where it ends, sends the device round in a circle
    // or past a record.
    ['that says there is more and holds no record', part({ changed: [] })],
    ['that says there is more and holds no record, with a cursor of 0', part({ cursor: 0, changed: [] })],
    ['that says there is more and whose cursor is before its last record', part({ cursor: 7 })],
    ['that says there is more and whose cursor is past its last record', part({ cursor: 9 })],
  ])('S14: a pull answer %s does not parse', (_, body) => {
    expect(parsePullAnswer(body)).toEqual(failed)
  })

  it('Y11: one record that does not parse fails the whole answer, so that no cursor gets past it', () => {
    expect(parsePullAnswer(pull({ changed: [changed(), changed({ id: 'shuffle', version: 'eight' })] }))).toEqual(failed)
    expect(parsePullAnswer(pull({ live: [['exercise', 'paradiddle'], ['exercise']] }))).toEqual(failed)
  })

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['a proxy\'s error page', '<html>Bad Gateway</html>'],
    ['a number', 7],
    ['a list of answers', [pull()]],
    ['an error answer', { error: 'not-signed-in' }],
  ])('a body that is %s is no answer to a pull', (_, body) => {
    expect(parsePullAnswer(body)).toEqual(failed)
  })
})

describe('sameContent', () => {
  it('Y6: two contents are the same when they are equal as JSON values, whatever the order of their keys', () => {
    const one = { exercise: { title: 'Paradiddle', tempo: { start: 80 }, measures: [[1, 2], { a: 1, b: [] }] }, source: 'own' }
    const other = { source: 'own', exercise: { measures: [[1, 2], { b: [], a: 1 }], tempo: { start: 80 }, title: 'Paradiddle' } }
    expect(sameContent(one, other)).toBe(true)
    expect(sameContent('a text', 'a text')).toBe(true)
    expect(sameContent(0, 0)).toBe(true)
  })

  it.each<[string, Content, Content]>([
    ['another value under a key', { a: 1, b: 2 }, { a: 1, b: 3 }],
    ['a key more', { a: 1 }, { a: 1, b: null }],
    ['another key', { a: 1 }, { b: 1 }],
    ['a list in another order', [1, 2], [2, 1]],
    ['a list that is longer', [1], [1, 1]],
    ['a list and an object with its numbers as keys', [1], { 0: 1 }],
    ['a number and its text', 1, '1'],
    ['a text and the object it is the JSON of', '{"a":1}', { a: 1 }],
    ['false and 0', false, 0],
    ['a value deep inside', { a: [{ b: { c: 1 } }] }, { a: [{ b: { c: 2 } }] }],
  ])('Y6: two contents differ when they have %s', (_, one, other) => {
    expect(sameContent(one, other)).toBe(false)
    expect(sameContent(other, one)).toBe(false)
  })

  it('Y6: a field that says nothing is no field, as on the way to the account and back', () => {
    expect(sameContent({ exercise: 1, source: undefined }, { exercise: 1 })).toBe(true)
    expect(sameContent({ exercise: 1, source: undefined }, JSON.parse(JSON.stringify({ exercise: 1, source: undefined })))).toBe(true)
  })

  it('Y6: no content is the same as no content, and as nothing else', () => {
    expect(sameContent(null, null)).toBe(true)
    expect(sameContent(null, 'null')).toBe(false)
    expect(sameContent({}, null)).toBe(false)
    expect(sameContent(null, 0)).toBe(false)
  })
})
