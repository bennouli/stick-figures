const MINUTE = 60

/**
 * How many sign-in codes there are to be had, and how often one may be guessed (rule A4). The numbers are
 * here and nowhere else.
 */
export const CODE_LIMITS = {
  /** One network address may ask this often, whatever addresses it asks for. `window` is in seconds. */
  perNetworkAddress: { max: 5, window: 10 * MINUTE },
  /**
   * One email address is sent this many, whoever asks and from wherever. This is what stops someone with many
   * network addresses from guessing an account's codes without end.
   */
  perEmailAddress: { anHour: 5, aDay: 20 },
  /** A code is void after this many wrong guesses. */
  wrongGuesses: 3,
} as const
