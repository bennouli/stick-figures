import type { SignInCode } from './authOptions'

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

function mailWith(email: string, code: string): EmailMessageBuilder {
  // German first, as the app is; English for whoever does not read it. Text and HTML both, which mail
  // providers want from a sender they are to trust.
  return {
    to: email,
    from: SENDER,
    subject: `${code} ist dein Anmeldecode für Stick Figures`,
    text: [
      `Dein Anmeldecode für Stick Figures: ${code}`,
      'Wenn du dich nicht anmelden wolltest, kannst du diese Mail ignorieren.',
      `Your sign-in code for Stick Figures: ${code}`,
      'If you did not try to sign in, you can ignore this mail.',
    ].join('\n\n'),
    html: [
      `<p>Dein Anmeldecode für Stick Figures: <strong>${code}</strong></p>`,
      '<p>Wenn du dich nicht anmelden wolltest, kannst du diese Mail ignorieren.</p>',
      `<p lang="en">Your sign-in code for Stick Figures: <strong>${code}</strong></p>`,
      '<p lang="en">If you did not try to sign in, you can ignore this mail.</p>',
    ].join('\n'),
  }
}
