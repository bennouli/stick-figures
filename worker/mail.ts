import type { SignInCode } from './authOptions'

/** An address of the domain that is set up for sending in Cloudflare's Email Service. Nobody reads its mail. */
const SENDER = { name: 'Stick Figures', email: 'login@stickfigures.online' }

/**
 * Mails a sign-in code. The one place mail leaves the server from.
 *
 * A Worker without the mail binding logs the code instead, for the developer to read. A preview is one:
 * wrangler.jsonc gives previews no binding, so that a pull request's build mails nobody.
 */
export async function sendSignInCode(env: Pick<Cloudflare.Env, 'EMAIL'>, { email, code }: SignInCode): Promise<void> {
  if (!env.EMAIL) {
    console.info(`Sign-in code for ${email}: ${code} (not mailed: this Worker has no mail binding)`)
    return
  }
  // German first, as the app is; English for whoever does not read it. Text and HTML both, which mail
  // providers want from a sender they are to trust.
  await env.EMAIL.send({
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
  })
}
