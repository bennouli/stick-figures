import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askedFor, rememberCodeStep } from '../account/codeStep'
import { connectedNow, enterCode, field, sendCode, signInOnThePage, visiting } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { own, routine, store, storedOwn, storeOwn, whenStored } from '../test/routines'
import { enterCode as enterElsewhere } from '../test/signIn.contract'
import { standInServer } from '../test/standInServer'
import { create, pull, push } from '../test/sync.contract'
import { startAgain, storeAsItIs, storesNothing } from '../test/tabs'

// Signing in on the account page, against the stand-in server. alphaTab does not run in jsdom, so the
// notation and the editor are left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const ANNA = 'anna@example.com'
const NOT_RIGHT = 'That code is not right. Check it and try again.'
const NO_LONGER_VALID = 'That code is no longer valid. Ask for a new one.'
const TOO_MANY = 'Too many attempts. Try again later.'
const NEEDS_NETWORK = 'This needs a network connection.'
const NOT_AVAILABLE = 'Signing in is not available at the moment.'

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
/** What the page says went wrong, or nothing. */
const said = () => screen.queryByRole('alert')?.textContent ?? null
/** A code that is not the one the address was sent. */
const wrongCode = (right = '') => (right === '000000' ? '000001' : '000000')
/** The account page of a device that nobody has signed in on, after a code was sent to Anna. */
async function atTheCodeStep() {
  const { server, network } = visiting()
  const page = open('/account')
  await sendCode(ANNA)
  await field('Code')
  return { server, network, page, code: server.codeNow(ANNA) ?? '' }
}

describe('the way to the account page', () => {
  it('P1: the header’s Account button leads to it, and it survives a reload', async () => {
    visiting()
    const page = open('/exercises')
    expect(screen.getByRole('link', { name: 'Account', current: false })).toBeTruthy()
    await tap('Account', 'link')
    expect(page.path()).toBe('/account')
    expect(screen.getByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Account', current: 'page' })).toBeTruthy()

    await page.reload()
    expect(page.path()).toBe('/account')
    expect(screen.getByRole('heading', { name: 'Account' })).toBeTruthy()
  })

  it('P1: the page has a place in the history: Back leads to where the user came from', async () => {
    const page = open('/metronome')
    await tap('Account', 'link')
    await page.back()
    expect(page.path()).toBe('/metronome')
  })

  it('P1: the button is not there while practising, like the rest of the header', async () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }))
    open('/routines/r1/practise')
    expect(await screen.findByRole('button', { name: 'Stop practising' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Account' })).toBeNull()
  })
})

describe('the account page of a device that nobody has signed in on', () => {
  it('P2: says what an account is for, and has a field for the address and a button that sends the code', async () => {
    open('/account')
    expect(screen.getByText('An account keeps your exercises and routines in sync between your devices. It is free and optional.')).toBeTruthy()
    expect((await field('Email address')).autocomplete).toBe('email')
    // On a tablet the focus would open the keyboard over the page before anybody has asked for it.
    expect(document.activeElement).toBe(document.body)
    expect(button('Send code')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })

  it('S4: sends nothing by being opened, also not at the code step: only asking for a code and entering one do', async () => {
    const { network, page, code } = await atTheCodeStep()
    expect(network.requests).toEqual(['POST /api/auth/email-otp/send-verification-otp'])

    await page.reload()
    await field('Code')
    await network.atRest()
    expect(network.requests).toHaveLength(1)

    await enterCode(wrongCode(code))
    await network.atRest()
    expect(network.requests).toEqual(['POST /api/auth/email-otp/send-verification-otp', 'POST /api/auth/sign-in/email-otp'])
  })

  it('P2: the address is sent without the blanks around it, and an empty field asks for nothing', async () => {
    const { server, network } = visiting()
    open('/account')
    expect(button('Send code').disabled).toBe(true)
    await sendCode(`  ${ANNA} `)
    await field('Code')
    expect(server.codeNow(ANNA)).toBeTruthy()
    expect(network.requests).toHaveLength(1)
  })

  it('P9: an address that is none is said to be none, and can be corrected', async () => {
    visiting()
    open('/account')
    await sendCode('anna@example')
    expect((await screen.findByRole('alert')).textContent).toBe('That is not an email address. Check it and try again.')
    expect((await field('Email address')).getAttribute('aria-invalid')).toBe('true')

    await sendCode(ANNA)
    expect(await field('Code')).toBeTruthy()
  })
})

describe('the step after asking for a code', () => {
  it('P3: has a field for the six digits, a button that signs in, and two ways back, and says where the code went', async () => {
    await atTheCodeStep()
    const code = await field('Code')
    expect(code.autocomplete).toBe('one-time-code')
    expect(code.inputMode).toBe('numeric')
    expect(button('Sign in')).toBeTruthy()
    expect(button('Send a new code')).toBeTruthy()
    expect(button('Use a different address')).toBeTruthy()
    expect(screen.getByText(/We sent a six-digit code to anna@example\.com/)).toBeTruthy()
  })

  it('A1: looks the same for an address that has an account and for one that has none', async () => {
    const server = standInServer()
    server.signedIn(ANNA)
    const shown = async (address: string) => {
      visiting(server)
      open('/account')
      await sendCode(address)
      await field('Code')
      const text = screen.getByRole('main').textContent?.replace(address, 'ADDRESS')
      await tap('Use a different address')
      cleanup()
      return text
    }
    expect(await shown(ANNA)).toBe(await shown('nobody@example.com'))
  })

  it.each(['123 456', '123-456', ' 1 2-3 4–5 6 '])('P3: spaces and dashes in the code are ignored: %j', async (typed) => {
    const { server } = visiting()
    open('/account')
    await sendCode(ANNA)
    await field('Code')
    const code = server.codeNow(ANNA) ?? ''
    let at = 0
    await enterCode(typed.replace(/\d/g, () => code[at++]))
    expect(await screen.findByText(ANNA)).toBeTruthy()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
  })

  it('P3: what is not six digits is not sent: it would use up one of the three tries', async () => {
    const { network } = await atTheCodeStep()
    expect(button('Sign in').disabled).toBe(true)
    for (const typed of ['12345', '1234567', '12345a']) {
      await userEvent.clear(await field('Code'))
      await userEvent.type(await field('Code'), `${typed}{enter}`)
      expect(button('Sign in').disabled).toBe(true)
    }
    expect(network.requests).toHaveLength(1)
  })

  it('P3: survives a reload and the app being closed and opened again, with its address, for as long as the code is valid', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 1, 1, 12) })
    const { page, code } = await atTheCodeStep()

    vi.setSystemTime(Date.UTC(2027, 1, 1, 12, 4, 59))
    await page.reload()
    expect(screen.getByText(/We sent a six-digit code to anna@example\.com/)).toBeTruthy()

    await enterCode(code)
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('P3: once the code has expired the page asks for an address again, and the device has forgotten the one the code went to', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 1, 1, 12) })
    const { page } = await atTheCodeStep()

    vi.setSystemTime(Date.UTC(2027, 1, 1, 12, 5))
    await page.reload()
    expect((await field('Email address')).value).toBe('')
    expect(localStorage.getItem('stick-figures.account.code-step')).toBeNull()
  })

  it('P3: a new code can be asked for: it takes the place of the first, which signs in no longer', async () => {
    const { server, code } = await atTheCodeStep()
    await userEvent.type(await field('Code'), code)

    await tap('Send a new code')
    expect(await screen.findByText(/We sent a new code to anna@example\.com/)).toBeTruthy()
    expect((await field('Code')).value).toBe('')

    await enterCode(code)
    expect((await screen.findByRole('alert')).textContent).toBe(NOT_RIGHT)
    await enterCode(server.codeNow(ANNA) ?? '')
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('P3: after asking for a new code the field for it has the focus, also when none was sent', async () => {
    const { network } = await atTheCodeStep()
    await tap('Send a new code')
    await screen.findByText(/We sent a new code/)
    expect(document.activeElement).toBe(await field('Code'))

    network.cut()
    await tap('Send a new code')
    await screen.findByText(NEEDS_NETWORK)
    expect(document.activeElement).toBe(await field('Code'))
  })

  it('P3: a user who leaves the page before the new code is sent finds the code step when coming back', async () => {
    const { page: app, network } = await atTheCodeStep()
    network.whileNextIsOnItsWay(() => app.goTo('/exercises'))
    await tap('Send a new code')
    await network.atRest()
    expect(app.path()).toBe('/exercises')

    await app.goTo('/account')
    expect(await field('Code')).toBeTruthy()
  })

  it('P3: another address can be used: the page asks for one again, also after a reload', async () => {
    const { server, page } = await atTheCodeStep()
    await tap('Use a different address')
    expect(document.activeElement).toBe(await field('Email address'))
    expect(screen.queryByLabelText('Code')).toBeNull()

    await page.reload()
    await sendCode('ben@example.com')
    await field('Code')
    await enterCode(server.codeNow('ben@example.com') ?? '')
    expect(await screen.findByText('ben@example.com')).toBeTruthy()
  })

  it('P3: while a request is on its way its button is disabled', async () => {
    const { server, network } = visiting()
    /** Holds the next request, looks at the button, and lets the request go on. */
    const held = async (press: () => Promise<unknown>, name: string) => {
      let goOn = () => {}
      network.whileNextIsOnItsWay(() => new Promise<void>((resolve) => void (goOn = resolve)))
      await press()
      await waitFor(() => expect(button(name).disabled).toBe(true))
      goOn()
    }
    open('/account')
    await held(() => sendCode(ANNA), 'Send code')
    await field('Code')
    await held(() => tap('Send a new code'), 'Send a new code')
    await waitFor(() => expect(button('Send a new code').disabled).toBe(false))
    await held(() => enterCode(wrongCode(server.codeNow(ANNA))), 'Sign in')
    await waitFor(() => expect(button('Sign in').disabled).toBe(false))
  })
})

describe('a code that does not sign in', () => {
  it('A3: a wrong code says so and can be tried again', async () => {
    const { code } = await atTheCodeStep()
    await enterCode(wrongCode(code))
    expect((await screen.findByRole('alert')).textContent).toBe(NOT_RIGHT)
    expect((await field('Code')).getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('textbox', { name: 'Code', description: NOT_RIGHT })).toBeTruthy()
    expect(connectedNow()).toBeUndefined()

    await enterCode(code)
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('A3: after the third wrong try the page says at once that the code is void, also after a reload, and a new code helps', async () => {
    const { server, page, code } = await atTheCodeStep()
    for (let tries = 0; tries < 2; tries++) {
      await enterCode(wrongCode(code))
      await waitFor(() => expect(button('Sign in').disabled).toBe(false))
      expect(said()).toBe(NOT_RIGHT)
    }
    await enterCode(wrongCode(code))
    expect(await screen.findByText(NO_LONGER_VALID)).toBeTruthy()

    await page.reload()
    expect(await screen.findByText(NO_LONGER_VALID)).toBeTruthy()
    await userEvent.type(await field('Code'), code)
    expect(button('Sign in').disabled).toBe(true)

    await tap('Send a new code')
    await screen.findByText(/We sent a new code/)
    expect(said()).toBeNull()
    await enterCode(server.codeNow(ANNA) ?? '')
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('A3: a code that has run out while the page was open is void, and stays so', async () => {
    const { server, code } = await atTheCodeStep()
    await server.letMinutesPass(6)
    await enterCode(code)
    expect((await screen.findByRole('alert')).textContent).toBe(NO_LONGER_VALID)
    expect(button('Sign in').disabled).toBe(true)
  })

  it('A3: a code that was guessed wrong elsewhere until it was void is void here, too', async () => {
    const { server, code } = await atTheCodeStep()
    for (let tries = 0; tries < 3; tries++) await enterElsewhere(server.browser(), ANNA, wrongCode(code))
    await enterCode(code)
    expect((await screen.findByRole('alert')).textContent).toBe(NO_LONGER_VALID)
  })
})

describe('a request that is refused or gets no answer', () => {
  it('A4: too many requests for a code: the page says to try again later', async () => {
    const { network } = visiting()
    network.answerWith(429, { message: 'Too many requests. Please try again later.' })
    open('/account')
    await sendCode(ANNA)
    expect((await screen.findByRole('alert')).textContent).toBe(TOO_MANY)
  })

  it('A4: a new code that is one too many: the page says so, and the code sent before still signs in', async () => {
    const { network, code } = await atTheCodeStep()
    network.answerWith(429, { message: 'Too many requests. Please try again later.' })
    await tap('Send a new code')
    expect((await screen.findByRole('alert')).textContent).toBe(TOO_MANY)

    network.mend()
    await enterCode(code)
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it.each<[rule: string, what: string, breaks: (network: ReturnType<typeof visiting>['network']) => void, text: string]>([
    ['P6', 'without a network', (network) => network.cut(), NEEDS_NETWORK],
    ['P6', 'with an answer of something on the way', (network) => network.answerWith(200, '<h1>Hotel network</h1>'), NEEDS_NETWORK],
    ['C1', 'on a server whose sign-in is not set up', (network) => network.answerWith(503, { error: 'auth-not-configured' }), NOT_AVAILABLE],
  ])('%s: %s each request of the page says so and blames neither the address nor the code, which can be tried again', async (_rule, _what, breaks, text) => {
    const { server, network } = visiting()
    open('/account')
    breaks(network)
    await sendCode(ANNA)
    expect((await screen.findByRole('alert')).textContent).toBe(text)
    expect((await field('Email address')).getAttribute('aria-invalid')).not.toBe('true')

    network.mend()
    await tap('Send code')
    await field('Code')
    breaks(network)
    await enterCode(server.codeNow(ANNA) ?? '')
    expect((await screen.findByRole('alert')).textContent).toBe(text)
    expect((await field('Code')).getAttribute('aria-invalid')).not.toBe('true')
    await tap('Send a new code')
    await waitFor(() => expect(button('Send a new code').disabled).toBe(false))
    expect(said()).toBe(text)

    network.mend()
    await tap('Sign in')
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('C1: on a server whose sign-in is not set up the rest of the app is unaffected', async () => {
    visiting(standInServer({ setUp: false }))
    open('/account')
    await sendCode(ANNA)
    expect((await screen.findByRole('alert')).textContent).toBe(NOT_AVAILABLE)

    await tap('Routines', 'link')
    await tap('New routine')
    await tap('Save')
    await whenStored()
    await aMoment()
    expect(screen.getByRole('heading', { name: 'New routine' })).toBeTruthy()
    expect(notices()).toEqual([])
  })
})

describe('signing in', () => {
  it('A2: the right code signs the device in: the page shows the account, and the code step is gone', async () => {
    const { page, code } = await atTheCodeStep()
    await enterCode(code)

    expect(await screen.findByText(ANNA)).toBeTruthy()
    expect(screen.queryByLabelText('Code')).toBeNull()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })

    await page.reload()
    expect(screen.getByText(ANNA)).toBeTruthy()
  })

  it('A11: the first sync adds what was made on the device to the account, beside what the account has, and a notice says how much', async () => {
    const { server, network } = visiting()
    const { account } = server.signedIn(ANNA)
    const elsewhere = server.deviceOf(account.id)
    await push(elsewhere, [create('exercise', 'own-9', own('own-9', 'From the account'))])
    storeOwn(own('own-1', 'My fill'), own('own-2', 'My other fill'))
    store({ ...routine('r1', 'Warm-up'), keepRunning: false })
    open('/account')

    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('2 exercises and 1 routine added to your account')).toBeTruthy()
    await network.atRest()
    expect(notices()).toHaveLength(1)
    expect((await pull(elsewhere)).live).toEqual([['exercise', 'own-1'], ['exercise', 'own-2'], ['exercise', 'own-9'], ['routine-prefs', 'r1'], ['routine', 'r1']].toSorted(([one], [other]) => one.localeCompare(other)))
    expect(storedOwn().map(({ exercise }) => exercise.title)).toEqual(['My fill', 'My other fill', 'From the account'])
  })

  it('A11: nothing is said when nothing was added', async () => {
    const { server, network } = visiting()
    open('/account')
    await signInOnThePage(server, ANNA)
    await network.atRest()
    await aMoment()
    expect(notices()).toEqual([])
  })

  it('A11: only what the account took is counted, and a change that was made after signing in is not', async () => {
    const { server, network } = visiting()
    storeOwn(own('own-1', 'My fill'), own('own-2', 'x'.repeat(300_000)))
    open('/account')
    await signInOnThePage(server, ANNA)
    expect(await screen.findByText('1 exercise added to your account')).toBeTruthy()

    storeOwn(own('own-1', 'My fill, again'))
    await network.atRest()
    await aMoment()
    expect(notices()).toHaveLength(1)
  })

})

describe('a device that cannot take an account', () => {
  it('D8: in a browser that stores nothing signing in is not available, and nothing is asked for: neither an address nor a code', async () => {
    rememberCodeStep(askedFor(ANNA, Date.now()))
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await startAgain()
    const { network } = visiting()
    open('/account')

    expect(screen.getByRole('alert').textContent).toBe(NOT_AVAILABLE)
    expect(within(screen.getByRole('main')).queryByRole('textbox')).toBeNull()
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull()
    await network.atRest()
    expect(network.requests).toEqual([])
  })

  /** The device names no account and yet holds a record of one, which no step of the app leaves. */
  const holdsWhatNoStepLeaves = async () => {
    await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 1, state: 'synced', doc: own('own-1', 'My fill'), savedAt: 1, base: 3 })
    await startAgain()
  }

  it('D8: on a device whose store fails at the code step the code is not sent, and the page says that signing in is not available', async () => {
    const { network, code } = await atTheCodeStep()
    storesNothing()
    await enterCode(code)

    expect(await screen.findByText(NOT_AVAILABLE)).toBeTruthy()
    expect(network.requests).toEqual(['POST /api/auth/email-otp/send-verification-otp'])
  })

  it.each([
    ['whose store fails while the account is stored', () => {}, storesNothing],
    ['that holds what no step leaves', holdsWhatNoStepLeaves, () => {}],
  ])('A2: a device %s is not signed in: the new session is ended again, and the page says that signing in is not available', async (_, before, meanwhile) => {
    await before()
    const { network, code } = await atTheCodeStep()
    network.whileNextIsOnItsWay(meanwhile)
    await enterCode(code)

    expect(await screen.findByText(NOT_AVAILABLE)).toBeTruthy()
    expect(connectedNow()).toBeUndefined()
    expect(await (await fetch('/api/auth/get-session')).json()).toBeNull()
  })

  it.each([
    ['whose store fails while the account is stored', () => {}, storesNothing],
    ['that holds what no step leaves', holdsWhatNoStepLeaves, () => {}],
  ])('A2: when the new session cannot be ended again on a device %s, the page says so', async (_, before, meanwhile) => {
    await before()
    const { network, code } = await atTheCodeStep()
    // The code arrives, and nothing after it.
    network.whileNextIsOnItsWay(() => {
      meanwhile()
      network.cut()
    })
    await enterCode(code)

    expect(await screen.findByText('Signing in is not available at the moment, and this browser could not be signed out again.')).toBeTruthy()
    expect(connectedNow()).toBeUndefined()
  })
})
