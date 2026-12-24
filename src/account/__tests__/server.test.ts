import { describe, expect, it } from 'vitest'
import { standInServer } from '../../test/standInServer'
import { accountOverTheNetwork } from '../server'

// The account routes as the app asks them: what each answer of the server is read as, against the stand-in
// server, which answers as the Worker does (`signIn.contract.ts`), and then for the answers that only a
// broken line or another server on the way can give.

const ANNA = 'anna@example.com'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
/** The account routes when every request is answered with this. */
const answeredWith = (answer: () => Response | Promise<Response>) => accountOverTheNetwork(async () => answer())
/** A server with sign-in, and the account routes of one browser on it. */
function aBrowser(server = standInServer()) {
  const browser = server.browser()
  return { server, browser, routes: accountOverTheNetwork(browser.fetch) }
}
/** The same, with a code sent to Anna's address. */
async function withACode() {
  const asked = aBrowser()
  await asked.routes.askForCode(ANNA)
  return { ...asked, code: await asked.server.codeFor(ANNA) }
}
const another = (code: string) => (code === '000000' ? '000001' : '000000')

describe('asking for a code', () => {
  it('A1: sends the address to the server, which sends it a code', async () => {
    const { server, routes } = aBrowser()

    expect(await routes.askForCode(ANNA)).toEqual({ ok: true })

    expect(await server.codeFor(ANNA)).toMatch(/^\d{6}$/)
  })

  it('P9: an address that the server does not take for one is told apart from every other refusal', async () => {
    const { routes } = aBrowser()
    expect(await routes.askForCode('anna@nowhere')).toEqual({ ok: false, why: 'invalid-address' })
  })

  it('A4: over the limit says so', async () => {
    const { routes } = aBrowser()
    for (let asked = 0; asked < 5; asked++) await routes.askForCode(`player-${asked}@example.com`)
    expect(await routes.askForCode(ANNA)).toEqual({ ok: false, why: 'too-many' })
  })
})

describe('entering a code', () => {
  it('A2: the right code gives the account that the browser is signed in to, with its id and its address', async () => {
    const { routes, code } = await withACode()

    const entered = await routes.enterCode(ANNA, code)

    expect(entered).toEqual({ ok: true, account: { id: 'account-1', email: ANNA } })
    expect(await routes.session()).toEqual({ account: { id: 'account-1', email: ANNA } })
  })

  it('A3: a wrong code says so', async () => {
    const { routes, code } = await withACode()
    expect(await routes.enterCode(ANNA, another(code))).toEqual({ ok: false, why: 'wrong-code' })
  })

  it('A3: a code that was guessed wrong three times is void, and the server says so at the next try', async () => {
    const { routes, code } = await withACode()
    for (let tries = 0; tries < 3; tries++) await routes.enterCode(ANNA, another(code))
    expect(await routes.enterCode(ANNA, code)).toEqual({ ok: false, why: 'void-code' })
  })

  it('A3: a code that has run out is void', async () => {
    const { server, routes, code } = await withACode()
    await server.letMinutesPass(6)
    expect(await routes.enterCode(ANNA, code)).toEqual({ ok: false, why: 'void-code' })
  })

  it('A4: over the limit says so', async () => {
    const { routes } = aBrowser()
    for (let entered = 0; entered < 5; entered++) await routes.enterCode(ANNA, '123456')
    expect(await routes.enterCode(ANNA, '123456')).toEqual({ ok: false, why: 'too-many' })
  })

  it('A2: an answer that names no account is no answer to go on with', async () => {
    for (const body of [{ token: 't' }, { user: { id: 'a' } }, { user: { id: '', email: ANNA } }, { user: { id: 'a', email: 7 } }, null, 'ok']) {
      expect(await answeredWith(() => json(body)).enterCode(ANNA, '123456')).toEqual({ ok: false, why: 'no-answer' })
    }
  })
})

describe('the session', () => {
  it('A8: a server that says that nobody is signed in says that there is no session', async () => {
    const { routes } = aBrowser()
    expect(await routes.session()).toBe('no-session')
  })

  it('A14: the browser is told to keep no copy of the answer, which names the account', async () => {
    const asked: Array<RequestInit | undefined> = []
    await accountOverTheNetwork(async (_, request) => {
      asked.push(request)
      return json(null)
    }).session()
    expect(asked).toEqual([{ cache: 'no-store' }])
  })

  it('A8: a session route that answers anything but who is signed in, or that nobody is, has given no answer', async () => {
    const unreadable = [() => json({ error: 'auth-not-configured' }, 503), () => json({ error: 'server-error' }, 500), () => json({ message: 'Too many requests' }, 429), () => json({ user: { id: 'a' } }), () => json({}), () => json(null, 401), () => new Response('<html>Sign in to the hotel’s network</html>')]
    for (const answer of unreadable) expect(await answeredWith(answer).session()).toBe('no-answer')
  })
})

describe('signing out', () => {
  it('A12: a server that could not end the session says so with a 500, and nobody is taken as signed out', async () => {
    const refusals = [() => json({ error: 'server-error' }, 500), () => json({ code: 'FAILED_TO_DELETE_SESSION', message: 'Failed' }, 500), () => json({ success: true }, 500), () => new Response(null, { status: 500 })]
    for (const answer of refusals) expect(await answeredWith(answer).signOut()).toMatchObject({ ok: false })
  })

  it('A12: ends the session at the server', async () => {
    const { routes, code } = await withACode()
    await routes.enterCode(ANNA, code)

    expect(await routes.signOut()).toEqual({ ok: true })

    expect(await routes.session()).toBe('no-session')
  })
})

describe('deleting the account', () => {
  /** A browser that is signed in to Anna's account, with its account routes. */
  function signedIn() {
    const server = standInServer()
    const { browser } = server.signedIn(ANNA)
    return { server, routes: accountOverTheNetwork(browser.fetch) }
  }

  it('A15: deletes it at the server, which knows nobody on this browser afterwards', async () => {
    const { server, routes } = signedIn()

    expect(await routes.deleteAccount()).toEqual({ ok: true })

    expect(await routes.session()).toBe('no-session')
    expect(server.signedIn(ANNA).account.id).toBe('account-2')
  })

  it('A16: a sign-in that is 24 hours old is told apart from every other refusal', async () => {
    const { server, routes } = signedIn()
    await server.letMinutesPass(24 * 60)
    expect(await routes.deleteAccount()).toEqual({ ok: false, why: 'old-session' })
  })

  it('A19: that there is no session is told apart from no answer: the account may be gone already', async () => {
    const { routes } = signedIn()
    await routes.deleteAccount()
    expect(await routes.deleteAccount()).toEqual({ ok: false, why: 'no-session' })
  })

  it('A19: a failure inside the server is no answer: whether the account is gone, it does not say', async () => {
    expect(await answeredWith(() => json({ error: 'server-error' }, 500)).deleteAccount()).toEqual({ ok: false, why: 'no-answer' })
  })

  it('A19: an answer is read by its code and not by its status: 401, 400 or 200 from something on the way say nothing of the account', async () => {
    for (const answer of [() => json({ message: 'Unauthorized' }, 401), () => json({ message: 'Session expired' }, 400), () => json({}), () => new Response('<html>Sign in to the hotel’s network</html>', { status: 401 })])
      expect(await answeredWith(answer).deleteAccount()).toEqual({ ok: false, why: 'no-answer' })
  })

  it.each([
    ['another site’s origin', { error: 'bad-origin' }, 403],
    ['a request it cannot read', { code: 'VALIDATION_ERROR', message: '[body] Invalid input' }, 400],
  ])('A15: a refusal for %s is one: the account was not deleted', async (_, body, status) => {
    expect(await answeredWith(() => json(body, status)).deleteAccount()).toEqual({ ok: false, why: 'not-available' })
  })
})

describe('a request that brought nothing to go on with', () => {
  /** Each request of the account page, by its name. */
  const requests = {
    'asking for a code': (routes: ReturnType<typeof accountOverTheNetwork>) => routes.askForCode(ANNA),
    'entering a code': (routes: ReturnType<typeof accountOverTheNetwork>) => routes.enterCode(ANNA, '123456'),
    'signing out': (routes: ReturnType<typeof accountOverTheNetwork>) => routes.signOut(),
    'deleting the account': (routes: ReturnType<typeof accountOverTheNetwork>) => routes.deleteAccount(),
  }
  const each = Object.entries(requests)

  it.each(each)('C1: %s on a server whose sign-in is not set up says that it is not available', async (_, request) => {
    const { routes } = aBrowser(standInServer({ setUp: false }))
    expect(await request(routes)).toEqual({ ok: false, why: 'not-available' })
  })

  it.each(each)('P6: %s without a network got no answer', async (_, request) => {
    const offline = accountOverTheNetwork(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await request(offline)).toEqual({ ok: false, why: 'no-answer' })
  })

  it.each(each)('P6: %s that is answered by something on the way, whatever its status, got no answer', async (_, request) => {
    const onTheWay = [() => new Response('<html>Sign in to the hotel’s network</html>'), () => new Response('Bad gateway', { status: 502 }), () => json('Service unavailable', 503), () => json(null, 500), () => json([], 400), () => json({ message: 'Bad gateway' }, 502)]
    for (const answer of onTheWay) expect(await request(answeredWith(answer))).toEqual({ ok: false, why: 'no-answer' })
  })

  it.each(each)('P9: %s that the server refuses with a code the page has no words for is not available: neither the address nor the code is blamed', async (_, request) => {
    const refusals = [() => json({ error: 'bad-origin' }, 403), () => json({ code: 'VALIDATION_ERROR', message: '[body.type] Invalid option' }, 400), () => json({ code: 'SOMETHING_NEW' }, 418)]
    for (const answer of refusals) expect(await request(answeredWith(answer))).toEqual({ ok: false, why: 'not-available' })
  })

  it.each(each.filter(([what]) => what !== 'deleting the account'))('P9: %s on a server that fails is not available', async (_, request) => {
    expect(await request(answeredWith(() => json({ error: 'server-error' }, 500)))).toEqual({ ok: false, why: 'not-available' })
  })

  it.each(each)('A4: %s that is answered 429 was one too many, whatever the answer’s words', async (_, request) => {
    expect(await request(answeredWith(() => json({ message: 'Zu viele Anfragen.' }, 429)))).toEqual({ ok: false, why: 'too-many' })
    expect(await request(answeredWith(() => json({ error: 'too-many' }, 429)))).toEqual({ ok: false, why: 'too-many' })
  })

  it('P9: a refusal is told by the code of the route it answers and by nothing else: a code of entering says nothing to asking, and the words say nothing at all', async () => {
    const worded = (code: string) => answeredWith(() => json({ code, message: 'Invalid OTP' }, 400))
    expect(await worded('INVALID_OTP').askForCode(ANNA)).toEqual({ ok: false, why: 'not-available' })
    expect(await worded('INVALID_EMAIL').enterCode(ANNA, '123456')).toEqual({ ok: false, why: 'not-available' })
    expect(await worded('INVALID_OTP').signOut()).toEqual({ ok: false, why: 'not-available' })
    expect(await worded('NOT_KNOWN').enterCode(ANNA, '123456')).toEqual({ ok: false, why: 'not-available' })
  })

  it('P9: the Worker’s own refusal counts only with the status that belongs to its code', async () => {
    expect(await answeredWith(() => json({ error: 'auth-not-configured' }, 500)).signOut()).toEqual({ ok: false, why: 'no-answer' })
    expect(await answeredWith(() => json({ error: 'not-a-code-of-ours' }, 503)).signOut()).toEqual({ ok: false, why: 'no-answer' })
  })

  it('P6: a 200 that does not say that the server did it is no answer: nothing is taken as sent, and nobody as signed out', async () => {
    for (const body of [{ error: 'auth-not-configured' }, { success: false }, {}, null, 'ok']) {
      expect(await answeredWith(() => json(body)).askForCode(ANNA)).toEqual({ ok: false, why: 'no-answer' })
      expect(await answeredWith(() => json(body)).signOut()).toEqual({ ok: false, why: 'no-answer' })
    }
  })
})

describe('what is sent', () => {
  it('A20: a request for a code says that it is for signing in, and every request is JSON to the app’s own origin', async () => {
    const sent: Array<[unknown, RequestInit | undefined]> = []
    const routes = accountOverTheNetwork(async (path, request) => {
      sent.push([path, request])
      return json({ success: true })
    })

    await routes.askForCode(ANNA)
    await routes.enterCode(ANNA, '123456')
    await routes.signOut()
    await routes.deleteAccount()
    await routes.session()

    expect(sent.map(([path, request]) => [path, request?.method, request?.body && JSON.parse(String(request.body))])).toEqual([
      ['/api/auth/email-otp/send-verification-otp', 'POST', { email: ANNA, type: 'sign-in' }],
      ['/api/auth/sign-in/email-otp', 'POST', { email: ANNA, otp: '123456' }],
      ['/api/auth/sign-out', 'POST', {}],
      ['/api/auth/delete-user', 'POST', {}],
      ['/api/auth/get-session', undefined, undefined],
    ])
    for (const [, request] of sent.slice(0, 4)) expect(new Headers(request?.headers).get('content-type')).toBe('application/json')
  })
})
