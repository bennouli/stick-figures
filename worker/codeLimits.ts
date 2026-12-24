const MINUTE = 60

/**
 * How long a sign-in code is good for, how many there are to be had, and how often one may be guessed
 * (rules A3 and A4). The Worker keeps to the numbers here, and the app's code step counts with the same ones
 * (`src/account/codeStep.ts`), so this imports nothing. The privacy policy names the minutes in words
 * (`src/components/Legal.tsx`), and its test holds it to them.
 *
 * A network address is an IPv4 address, or all IPv6 addresses that share their first 48 bits (worker/authOptions.ts).
 */
export const CODE_LIMITS = {
  /** A code is void this long after it was sent. The mail says so, and so does the account page. */
  validMinutes: 5,
  /** One network address may ask this often, whatever addresses it asks for. `window` is in seconds. */
  perNetworkAddress: { max: 5, window: 10 * MINUTE },
  /**
   * One email address is sent this many, whoever asks and from wherever. This is what stops someone with many
   * network addresses from guessing an account's codes without end.
   */
  perEmailAddress: { anHour: 5, aDay: 20 },
  /**
   * How many codes are sent in a day beside that: for one network address, whatever email addresses it asks for,
   * and overall, to every address together.
   */
  codesADay: { perNetworkAddress: 20, overall: 100 },
  /** A code is void after this many wrong guesses. */
  wrongGuesses: 3,
} as const
