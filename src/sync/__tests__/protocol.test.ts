import { describe, expect, it } from 'vitest'
import {
  contentSize,
  ERROR_STATUS,
  KINDS,
  MAX_CONTENT_BYTES,
  MAX_ID_LENGTH,
  MAX_LIVE_RECORDS,
  MAX_MUTATIONS_PER_PUSH,
  parseMutation,
  parsePullQuery,
  parsePushBody,
  REJECT_REASONS,
} from '../protocol'

/** A copy of an object from outside without one of its fields. */
const without = (key: string, fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).filter(([name]) => name !== key))

/** What a parser gives for input that does not have the shape. */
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
    ['S3', 'auth-not-configured', 503],
  ] as const)('%s: %s answers %i', (_, code, status) => {
    expect(ERROR_STATUS[code]).toBe(status)
  })

  it('server-error answers 500', () => {
    expect(ERROR_STATUS['server-error']).toBe(500)
  })

  it('has no other code', () => {
    expect(Object.keys(ERROR_STATUS)).toHaveLength(7)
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

describe('parseMutation', () => {
  it('S13: a mutation with its six fields parses', () => {
    expect(parseMutation(mutation())).toEqual({ ok: true, value: mutation() })
  })

  it('keeps the six fields and nothing else that was sent', () => {
    expect(parseMutation(mutation({ user: 'another-account', version: 9 }))).toEqual({ ok: true, value: mutation() })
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
    ['whose savedAt is no number at all', mutation({ savedAt: Number.NaN })],
    ['without a savedAt', without('savedAt', mutation())],
    ['without a doc', without('doc', mutation())],
  ])('S13: a mutation %s does not parse', (_, value) => {
    expect(parseMutation(value)).toEqual(failed)
  })

  it.each([[null], [undefined], ['exercise'], [7], [true], [[mutation()]]])('S13: %j is no mutation', (value) => {
    expect(parseMutation(value)).toEqual(failed)
  })

  it('S13: an id of 128 characters is still good, a record\'s and a mutation\'s', () => {
    const longest = mutation({ id: 'a'.repeat(128), mutationId: 'b'.repeat(128) })
    expect(parseMutation(longest)).toEqual({ ok: true, value: longest })
  })

  it('S8: a base of null says that the account never had the record', () => {
    expect(parseMutation(mutation({ base: null }))).toEqual({ ok: true, value: mutation({ base: null }) })
  })

  it('S13: a base of 0 is a whole number', () => {
    expect(parseMutation(mutation({ base: 0 }))).toEqual({ ok: true, value: mutation({ base: 0 }) })
  })

  it('S9: a doc of null is a delete', () => {
    expect(parseMutation(mutation({ doc: null }))).toEqual({ ok: true, value: mutation({ doc: null }) })
  })

  it.each([[0], [false], [''], ['text'], [[]], [{}], [{ exercise: { bars: [{ notes: null }] }, source: 7 }]])('S17: a doc of %j is taken as it is', (doc) => {
    expect(parseMutation(mutation({ doc }))).toEqual({ ok: true, value: mutation({ doc }) })
  })

  it.each([[0], [-1], [0.5]])('S13: a savedAt of %j is a finite number', (savedAt) => {
    expect(parseMutation(mutation({ savedAt }))).toEqual({ ok: true, value: mutation({ savedAt }) })
  })
})

/** A push of one mutation as a device sends it. It parses; a bad one is this with one thing changed. */
const push = (changes: Record<string, unknown> = {}) => ({ account: 'account-1', mutations: [mutation()], ...changes })

/** So many mutations, each for an exercise of its own. */
const mutations = (count: number) => Array.from({ length: count }, (_, i) => mutation({ mutationId: `m-${i}`, id: `exercise-${i}` }))

/** A mutation that parsed, as a push holds it. */
const good = (value: unknown) => ({ ok: true, value })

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

  it.each([[null], [undefined], ['<html>'], [7], [true], [[push()]]])('S13: a push body of %j is a bad request', (body) => {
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
})

describe('parsePullQuery', () => {
  it('S14: a pull without since asks for everything', () => {
    expect(parsePullQuery({ account: 'account-1' })).toStrictEqual({ ok: true, value: { account: 'account-1' } })
  })

  it.each([
    ['0', 0],
    ['12', 12],
    ['007', 7],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ])('S14: a since of %j asks for what changed after version %i', (since, version) => {
    expect(parsePullQuery({ account: 'account-1', since })).toEqual({ ok: true, value: { account: 'account-1', since: version } })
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
    ['a number, which no query carries', 12],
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

  it.each([[null], [undefined], ['account=account-1'], [7]])('S14: a pull query of %j is a bad request', (query) => {
    expect(parsePullQuery(query)).toEqual(failed)
  })

  it('keeps the account and since and nothing else that was sent', () => {
    expect(parsePullQuery({ account: 'account-1', since: '12', user: 'another-account' })).toStrictEqual({ ok: true, value: { account: 'account-1', since: 12 } })
  })
})
