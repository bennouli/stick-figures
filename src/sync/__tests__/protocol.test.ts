import { describe, expect, it } from 'vitest'
import { contentSize, ERROR_STATUS, KINDS, MAX_CONTENT_BYTES, MAX_ID_LENGTH, MAX_LIVE_RECORDS, MAX_MUTATIONS_PER_PUSH, REJECT_REASONS } from '../protocol'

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
