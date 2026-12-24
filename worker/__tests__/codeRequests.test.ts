import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { forgettingCodeRequests } from '../codeRequests'
import { database } from '../test/database'
import { type Browser, newAddress, type Server, server, signIn } from '../test/server'
import { terminal } from '../test/terminal'

const SEND_CODE = '/api/auth/email-otp/send-verification-otp'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const start = new Date('2027-03-01T08:00:00Z').getTime()

// The clock stands still unless a test moves it, so "within an hour" is the test's to say.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: start }))
afterEach(() => void vi.useRealTimers())

/** Asks for a code for one address, each time from a network address of its own. Gives the answers' statuses. */
async function ask(on: Server, email: string, times: number): Promise<number[]> {
  const statuses: number[] = []
  for (let asked = 0; asked < times; asked++) statuses.push((await on.browser().askForCode(email)).status)
  return statuses
}

const through = (times: number): number[] => Array<number>(times).fill(200)

/**
 * How many mails an address has had. Mail leaves after the response, so this first signs someone else in:
 * by the time that code has arrived, every mail asked for before it has left as well.
 */
async function mailsTo(on: Server, email: string): Promise<number> {
  await signIn(on)
  return on.mailbox.filter((mail) => mail.to === email).length
}

const wrongFor = (code: string): string => (code === '000000' ? '000001' : '000000')

async function guess(browser: Browser, email: string, code: string): Promise<unknown> {
  const entered = await browser.enterCode(email, code)
  return { status: entered.status, ...(await entered.json<{ code?: string }>()) }
}

test.each([
  ['that has no account', false],
  ['that has an account', true],
])(
  'A4: the sixth code within an hour for an address %s is refused and not mailed, whatever network address asks',
  async (_, hasAccount) => {
    const on = server()
    const email = newAddress()
    // Signing in took a first code.
    if (hasAccount) await signIn(on, email)

    expect(await ask(on, email, hasAccount ? 4 : 5)).toEqual(through(hasAccount ? 4 : 5))
    expect(await ask(on, email, 1)).toEqual([429])

    expect(await mailsTo(on, email)).toBe(5)
  },
)

test('A4: another address still gets its codes', async () => {
  const on = server()
  await ask(on, newAddress(), 6)

  expect(await ask(on, newAddress(), 1)).toEqual([200])
})

test('A4: a refused request leaves the code that was sent before valid', async () => {
  const on = server()
  const email = newAddress()
  await ask(on, email, 5)
  const code = await on.codeFor(email)

  expect(await ask(on, email, 1)).toEqual([429])

  const browser = on.browser()
  expect(await guess(browser, email, code)).toMatchObject({ status: 200 })
  expect(await browser.account()).toMatchObject({ email })
})

test('A4: a refused request does not give back the wrong guesses already used', async () => {
  const on = server()
  const email = newAddress()
  await ask(on, email, 5)
  const code = await on.codeFor(email)
  const browser = on.browser()
  await guess(browser, email, wrongFor(code))
  await guess(browser, email, wrongFor(code))

  expect(await ask(on, email, 1)).toEqual([429])

  expect(await guess(browser, email, wrongFor(code))).toMatchObject({ status: 400, code: 'INVALID_OTP' })
  expect(await guess(browser, email, code)).toMatchObject({ status: 403, code: 'TOO_MANY_ATTEMPTS' })
})

test('A4: an hour after its fifth code an address is sent one again, not sooner', async () => {
  const on = server()
  const email = newAddress()
  await ask(on, email, 5)

  vi.setSystemTime(start + 59 * MINUTE)
  expect(await ask(on, email, 1)).toEqual([429])

  vi.setSystemTime(start + HOUR + 1)
  expect(await ask(on, email, 1)).toEqual([200])
})

test('A4: the twenty-first code within a day is refused, and a day after the first there is one again', async () => {
  const on = server()
  const email = newAddress()
  for (const hours of [0, 1, 2, 3]) {
    vi.setSystemTime(start + hours * (HOUR + 1))
    expect(await ask(on, email, 5)).toEqual(through(5))
  }

  vi.setSystemTime(start + 5 * HOUR)
  expect(await ask(on, email, 1)).toEqual([429])
  vi.setSystemTime(start + 23 * HOUR)
  expect(await ask(on, email, 1)).toEqual([429])

  vi.setSystemTime(start + DAY + 1)
  expect(await ask(on, email, 1)).toEqual([200])
})

test('A4: upper and lower case in an address make no difference', async () => {
  const on = server()
  const email = newAddress()
  const shouted = email.toUpperCase()

  expect([...(await ask(on, email, 3)), ...(await ask(on, shouted, 2))]).toEqual(through(5))

  expect([...(await ask(on, shouted, 1)), ...(await ask(on, email, 1))]).toEqual([429, 429])
})

test.each<[string, (browser: Browser, email: string) => Promise<Response>]>([
  ['an address with a space before it', (browser, email) => browser.askForCode(` ${email}`)],
  ['an address that is no text', (browser) => browser.askForCode(42)],
  ['nothing in it', (browser) => browser.post(SEND_CODE)],
])('A4: a request with %s is refused as malformed and uses up no code', async (_, askBadly) => {
  const on = server()
  const email = newAddress()

  for (let asked = 0; asked < 5; asked++) expect((await askBadly(on.browser(), email)).status).toBe(400)

  expect(await ask(on, email, 5)).toEqual(through(5))
})

/** How many codes the database has noted as sent, and how many it keeps to be entered, for all addresses together. */
async function codesInTheDatabase() {
  const [sent, kept] = await database().batch<{ codes: number }>(['codeRequest', 'verification'].map((table) => database().prepare(`SELECT count(*) AS codes FROM ${table}`)))
  return { sent: sent.results[0].codes, kept: kept.results[0].codes }
}

/** An address of so many characters that is right in every other way. */
const addressOf = (characters: number) => '@example.com'.padStart(characters, 'a')

test.each([
  ['nothing', ''],
  ['a word', 'nonsense'],
  ['an address without a domain', 'anna@'],
  ['an address whose domain is one name', 'anna@localhost'],
  ['an address with a space after it', 'anna@example.com '],
  ['two addresses', 'anna@example.com,ben@example.com'],
  ['three thousand letters', 'a'.repeat(3000)],
  ['an address of 255 characters', addressOf(255)],
])('A4: a code for %s is refused with 400 INVALID_EMAIL as often as it is asked for, and nothing of it is stored', async (_, text) => {
  const on = server()
  const before = await codesInTheDatabase()

  const refused: Response[] = []
  for (let asked = 0; asked < 6; asked++) refused.push(await on.browser().askForCode(text))

  for (const answer of refused) expect([answer.status, await answer.json()]).toEqual([400, { code: 'INVALID_EMAIL', message: 'Invalid email' }])
  expect(await codesInTheDatabase()).toEqual(before)
})

test('A4: an address of 254 characters, which is as long as one can be, is sent its codes', async () => {
  const on = server()

  expect(await ask(on, addressOf(254), 6)).toEqual([...through(5), 429])

  expect(await mailsTo(on, addressOf(254))).toBe(5)
})

/** What a request for a code is refused with when it does not say that the code is for signing in. */
const NOT_FOR_SIGNING_IN = { code: 'VALIDATION_ERROR', message: '[body.type] Invalid option: expected "sign-in"' }

/** The rows of Better Auth's table of codes that hold an address, in whatever column. */
async function codesKeptFor(email: string) {
  const kept = await database().prepare('SELECT * FROM verification').all()
  return kept.results.filter((row) => Object.values(row).some((held) => String(held).includes(email)))
}

test.each([
  ['to verify an address', { type: 'email-verification' }],
  ['to reset a password', { type: 'forget-password' }],
  ['to change the address', { type: 'change-email' }],
  ['for a purpose that there is none of', { type: 'whatever' }],
  ['for no purpose that it names', {}],
])('A20: a request for a code %s is refused before anything is written: no code is kept, mailed or logged, and none of the address’s is used up', async (_, purpose) => {
  const written = terminal()
  const on = server()
  const email = newAddress()
  // An address with an account: only for one did the plugin keep the code it made for another purpose.
  await signIn(on, email)

  const refused: Response[] = []
  for (let asked = 0; asked < 5; asked++) refused.push(await on.browser().post(SEND_CODE, { email, ...purpose }))

  expect(refused.map((answer) => answer.status)).toEqual(Array(5).fill(400))
  for (const answer of refused) expect(await answer.json()).toEqual(NOT_FOR_SIGNING_IN)
  expect(await codesKeptFor(email)).toEqual([])
  // Signing in took one of the hour's five codes and the refused requests took none: four are left, no more.
  expect(await ask(on, email, 5)).toEqual([...through(4), 429])
  expect(await mailsTo(on, email)).toBe(5)
  expect(written()).toEqual([])
})

test('A4: six requests at once for one address get five codes between them', async () => {
  const on = server()
  const email = newAddress()

  const answers = await Promise.all(Array.from({ length: 6 }, () => on.browser().askForCode(email)))

  expect(answers.map((answer) => answer.status).sort()).toEqual([...through(5), 429])
  expect(await mailsTo(on, email)).toBe(5)
})

test('A4: four requests at once for the last code of the day, from four network addresses for four email addresses, get one between them', async () => {
  const on = server()
  const sent = database().prepare("INSERT INTO codeRequest (email, sentAt, network) VALUES (?1, ?2, ?1)")
  await database().batch(Array.from({ length: 99 }, (_, at) => sent.bind(`earlier-${at}`, start)))

  const answers = await Promise.all(Array.from({ length: 4 }, () => on.browser().askForCode(newAddress())))

  expect(answers.map((answer) => answer.status).sort()).toEqual([200, 429, 429, 429])
  await vi.waitFor(() => expect(on.mailbox).toHaveLength(1))
})

test('A4: the record of a sent code tells apart which network address asked, and does not hold the address', async () => {
  const on = server()
  const [one, other] = [on.browser(), on.browser()]
  const emails = [newAddress(), newAddress(), newAddress()]
  await one.askForCode(emails[0])
  await one.askForCode(emails[1])
  await other.askForCode(emails[2])

  const { results } = await database().prepare('SELECT * FROM codeRequest ORDER BY rowid').all<{ email: string; network: string }>()

  expect(results.map(({ email }) => email)).toEqual(emails)
  const [first, second, third] = results.map(({ network }) => network)
  expect(second).toBe(first)
  expect(third).not.toBe(first)
  for (const row of results) {
    expect(row.network).toMatch(/^[0-9a-f]{64}$/)
    // The tests' browsers are at 198.18.0.0/15.
    expect(JSON.stringify(row)).not.toContain('198.1')
  }
})

describe.each([
  ['two IPv6 addresses in one /48, in different /64', '2001:db8:1:1::1', '2001:db8:1:ffff::2', true],
  ['two IPv6 addresses in different /48', '2001:db8:1:1::1', '2001:db8:2:1::1', false],
  ['an IPv4 address and the same one written as IPv6', '203.0.113.7', '::ffff:203.0.113.7', true],
  ['two IPv4 addresses side by side', '203.0.113.7', '203.0.113.8', false],
])('A4: %s', (_, first, second, same) => {
  const count = same ? 'count as one' : 'count apart'

  /** Asks for codes from one network address, each for a new email address. Gives the answers' statuses. */
  const askFrom = async (on: Server, address: string, times: number) => {
    const statuses: number[] = []
    for (let asked = 0; asked < times; asked++) statuses.push((await on.browser(undefined, { address }).askForCode(newAddress())).status)
    return statuses
  }

  beforeEach(async () => void (await database().prepare('DELETE FROM rateLimit').run()))

  test(`A4: ${count} for the five requests in 10 minutes`, async () => {
    const on = server()
    expect(await askFrom(on, first, 5)).toEqual([200, 200, 200, 200, 200])

    expect(await askFrom(on, second, 1)).toEqual([same ? 429 : 200])
  })

  test(`A4: ${count} for the twenty codes in a day`, async () => {
    const on = server()
    for (let part = 0; part < 4; part++) {
      expect(await askFrom(on, first, 5)).toEqual([200, 200, 200, 200, 200])
      vi.setSystemTime(Date.now() + 11 * MINUTE)
    }

    expect(await askFrom(on, second, 1)).toEqual([same ? 429 : 200])
  })
})

test('A4: asking again forgets what the address was sent more than a day ago', async () => {
  const on = server()
  const email = newAddress()
  await ask(on, email, 2)

  vi.setSystemTime(start + DAY + HOUR)
  await ask(on, email, 1)

  const kept = await env.DB?.prepare('SELECT count(*) AS requests FROM codeRequest WHERE email = ?').bind(email).first()
  expect(kept).toEqual({ requests: 1 })
})

test('A3: a code is void 5 minutes after it was sent, not sooner', async () => {
  const on = server()
  const [early, late] = [newAddress(), newAddress()]
  const browser = on.browser()
  await browser.askForCode(early)
  await browser.askForCode(late)
  const codes = { early: await on.codeFor(early), late: await on.codeFor(late) }

  vi.setSystemTime(start + 4.5 * MINUTE)
  expect(await guess(on.browser(), early, codes.early)).toMatchObject({ status: 200 })

  vi.setSystemTime(start + 5 * MINUTE + 1000)
  expect(await guess(on.browser(), late, codes.late)).toMatchObject({ status: 400, code: 'OTP_EXPIRED' })
})

test('A4: a code is void after 3 wrong guesses', async () => {
  const on = server()
  const email = newAddress()
  const browser = on.browser()
  await browser.askForCode(email)
  const code = await on.codeFor(email)

  for (let guessed = 0; guessed < 3; guessed++) {
    expect(await guess(browser, email, wrongFor(code))).toMatchObject({ status: 400, code: 'INVALID_OTP' })
  }

  expect(await guess(browser, email, code)).toMatchObject({ status: 403, code: 'TOO_MANY_ATTEMPTS' })
  expect(await browser.account()).toBeNull()
})

test('A4: after 2 wrong guesses the right code still signs in', async () => {
  const on = server()
  const email = newAddress()
  const browser = on.browser()
  await browser.askForCode(email)
  const code = await on.codeFor(email)
  await guess(browser, email, wrongFor(code))
  await guess(browser, email, wrongFor(code))

  expect(await guess(browser, email, code)).toMatchObject({ status: 200 })
})

test('A4: the sixth request for a code within 10 minutes from one network address is refused', async () => {
  const on = server()
  const browser = on.browser()
  const askFrom = async (from: Browser) => (await from.askForCode(newAddress())).status

  const answers = [
    await askFrom(browser),
    await askFrom(browser),
    await askFrom(browser),
    await askFrom(browser),
    await askFrom(browser),
    await askFrom(browser),
  ]

  expect(answers).toEqual([...through(5), 429])
  expect(await askFrom(on.browser())).toBe(200)

  vi.setSystemTime(start + 9 * MINUTE)
  expect(await askFrom(browser)).toBe(429)
  vi.setSystemTime(start + 10 * MINUTE)
  expect(await askFrom(browser)).toBe(200)
})

test('A4: the requests of a network address are counted in the database, where every instance of the Worker sees them', async () => {
  const counted = async () => (await env.DB?.prepare('SELECT count(*) AS addresses FROM rateLimit').first('addresses')) as number

  const before = await counted()
  await server().browser().askForCode(newAddress())

  expect(await counted()).toBe(before + 1)
})

test('A4: a request that its network address is refused for uses up none of the email address’s codes', async () => {
  const on = server()
  const email = newAddress()
  const busy = on.browser()
  for (let asked = 0; asked < 5; asked++) await busy.askForCode(newAddress())
  await ask(on, email, 4)

  expect((await busy.askForCode(email)).status).toBe(429)

  expect(await ask(on, email, 2)).toEqual([200, 429])
})

test('S16: forgetting the codes an address was sent leaves no record of them, however the address is written, and no other address is touched', async () => {
  const on = server()
  const [email, another] = [newAddress(), newAddress()]
  await ask(on, email, 5)
  await ask(on, another, 5)
  const sentTo = (address: string) => database().prepare('SELECT count(*) AS codes FROM codeRequest WHERE email = ?1').bind(address).first<number>('codes')

  await forgettingCodeRequests(database(), email.toUpperCase()).run()

  expect([await sentTo(email), await sentTo(another)]).toEqual([0, 5])
  // Asked again there is nothing left to forget, and that is no failure.
  await forgettingCodeRequests(database(), email).run()
  expect([await sentTo(email), await sentTo(another)]).toEqual([0, 5])
  expect(await ask(on, another, 1)).toEqual([429])
  expect(await ask(on, email, 1)).toEqual([200])
})
