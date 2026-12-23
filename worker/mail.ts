import type { SignInCode } from './authOptions'
import { CODE_LIMITS } from './codeLimits'

/** An address of the domain that is set up for sending in Cloudflare's Email Service. Nobody reads its mail. */
const SENDER = { name: 'Stick Figures', email: 'login@stickfigures.online' }

/**
 * Where a sign-in code goes (rule A5): into a mail, or on a developer's machine to the terminal. There is no
 * third way. A deployed Worker that cannot send mail has no sign-in at all; worker/auth.ts decides that.
 */
export type CodeDelivery = { to: 'mailbox'; through: SendEmail } | { to: 'terminal' }

/**
 * Gets a sign-in code to its address. The one place mail leaves the server from, and the one place a code is
 * ever written to a log: on a developer's machine, where no mail is sent.
 *
 * A mail that cannot be sent is not an error to whoever called: the request has been answered by then. It is
 * logged here, and only as far as is safe.
 */
export async function sendSignInCode(delivery: CodeDelivery, { email, code }: SignInCode): Promise<void> {
  if (delivery.to === 'terminal') {
    console.info(`Sign-in code for ${email}: ${code}`)
    return
  }
  try {
    await delivery.through.send(mailWith(email, code))
  } catch (failure) {
    console.error(`Sending a sign-in code failed${nameOf(failure)}`)
  }
}

/**
 * The mail service's name for what went wrong, such as E_DAILY_LIMIT_EXCEEDED, if the failure has one. The
 * rest of a failure is not logged: what a service says may name the address, and the mail holds the code.
 */
function nameOf(failure: unknown): string {
  const name: unknown = (failure as { code?: unknown } | null)?.code
  return typeof name === 'string' && /^E_[A-Z_]+$/.test(name) ? `: ${name}` : ''
}

/** Plain text, in English like the app (rule A5). The subject carries the code, so a notification shows it. */
function mailWith(email: string, code: string): EmailMessageBuilder {
  return {
    to: email,
    from: SENDER,
    subject: `Your sign-in code for Stick Figures: ${code}`,
    text: [
      `Your sign-in code for Stick Figures is ${code}.`,
      `It is valid for ${CODE_LIMITS.validMinutes} minutes. If you did not ask for it, you can ignore this mail.`,
    ].join('\n\n'),
  }
}
