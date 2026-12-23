import { expect, test, vi } from 'vitest'
import { DEV_SERVER, LOCAL, newAddress, PRODUCTION, server, signIn } from '../test/server'
import { terminal } from '../test/terminal'

/** What a mail service might say when it refuses a mail: all it was given, the address and the code included. */
const complaintAbout = (mail: EmailMessageBuilder) => new Error(`cannot deliver to ${mail.to}: ${mail.text}`)

/** A mail service that refuses every mail by throwing what `failure` makes of it. */
function failingWith(failure: (mail: EmailMessageBuilder) => unknown) {
  const refused: EmailMessageBuilder[] = []
  const EMAIL: SendEmail = {
    async send(mail) {
      if (!('subject' in mail)) throw new Error('not a mail the server builds')
      refused.push(mail)
      throw failure(mail)
    },
  }
  return { EMAIL, refused }
}

test('A5: the mail is plain text in English: the code, that it is valid for 5 minutes, that it can be ignored', async () => {
  const on = server()
  const email = newAddress()

  await on.browser().askForCode(email)
  const code = await on.codeFor(email)

  expect(on.mailbox).toEqual([
    {
      to: email,
      from: { name: 'Stick Figures', email: 'login@stickfigures.online' },
      subject: `Your sign-in code for Stick Figures: ${code}`,
      text: [
        `Your sign-in code for Stick Figures is ${code}.`,
        'It is valid for 5 minutes. If you did not ask for it, you can ignore this mail.',
      ].join('\n\n'),
    },
  ])
})

test('A5: on a developer’s machine the code is written to the terminal and no mail is sent', async () => {
  const on = server(LOCAL)
  const email = newAddress()
  const browser = on.browser(DEV_SERVER)

  await browser.askForCode(email)
  const code = await on.codeFor(email)

  expect((await browser.enterCode(email, code)).status).toBe(200)
  expect(on.mailbox).toEqual([])
})

test('A5: signing in on a deployed Worker writes nothing to the log', async () => {
  const written = terminal()

  await signIn(server())

  expect(written()).toEqual([])
})

const FAILED = 'Sending a sign-in code failed'

test.each<[string, (mail: EmailMessageBuilder) => unknown, string]>([
  [
    'the service’s name for what went wrong',
    (mail) => Object.assign(complaintAbout(mail), { code: 'E_DAILY_LIMIT_EXCEEDED' }),
    `${FAILED}: E_DAILY_LIMIT_EXCEEDED`,
  ],
  ['nothing more, when the failure has no such name', complaintAbout, FAILED],
  ['nothing more, when the address stands where the name would', (mail) => Object.assign(complaintAbout(mail), { code: mail.to }), FAILED],
  ['nothing more, when the failure is nothing at all', () => null, FAILED],
])('A5: a mail that cannot be sent is logged without the address and without the code, with %s', async (_, failure, line) => {
  const { EMAIL, refused } = failingWith(failure)
  const written = terminal()

  const asked = await server({ EMAIL }).browser().askForCode(newAddress())

  expect(asked.status).toBe(200)
  await vi.waitFor(() => expect(written()).toEqual([line]))
  expect(refused).toHaveLength(1)
})

test('A5: a deployed Worker marked local by mistake, with a developer’s hosts, hands out no code and logs none', async () => {
  const written = terminal()
  const email = newAddress()

  const asked = await server(LOCAL).browser(PRODUCTION).askForCode(email)

  expect(asked.ok).toBe(false)
  expect(written().filter((line) => line.includes(email))).toEqual([])
})

test('A5: a deployed Worker marked local by mistake hands no code to a program either, which names no page', async () => {
  const written = terminal()
  const on = server(LOCAL)
  const email = newAddress()

  const asked = await on.browser(PRODUCTION).postFrom(null, '/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' })
  // A code is written after the answer has left. One that is written, for another address on the dev server's
  // host, shows that the time for it has passed.
  await signIn(on, newAddress(), DEV_SERVER)

  expect(asked.status).toBe(500)
  expect(on.mailbox).toEqual([])
  expect(written().filter((line) => line.includes(email))).toEqual([])
})
