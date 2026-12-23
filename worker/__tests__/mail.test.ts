import { afterEach, expect, test, vi } from 'vitest'
import { sendSignInCode } from '../mail'

afterEach(() => vi.restoreAllMocks())

test('a sign-in code goes to its address through the mail service, as text and as HTML', async () => {
  const sent: unknown[] = []
  const EMAIL: SendEmail = {
    async send(message) {
      sent.push(message)
      return { messageId: 'sent' }
    },
  }

  await sendSignInCode({ EMAIL }, { email: 'drummer@example.com', code: '123456' })

  expect(sent).toEqual([
    {
      to: 'drummer@example.com',
      from: { name: 'Stick Figures', email: 'login@stickfigures.online' },
      subject: expect.stringContaining('123456'),
      text: expect.stringContaining('123456'),
      html: expect.stringContaining('123456'),
    },
  ])
})

test('a Worker without the mail binding logs the code instead, for the developer to read', async () => {
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})

  await sendSignInCode({}, { email: 'drummer@example.com', code: '123456' })

  expect(log).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/drummer@example\.com.*123456/))
})
