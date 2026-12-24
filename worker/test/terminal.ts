import { vi } from 'vitest'

const METHODS = ['debug', 'log', 'info', 'warn', 'error'] as const

/**
 * Catches what is written to the log from here to the end of the test, and keeps it out of the test run's
 * output. Gives a function that reads the lines caught so far. Asking twice in one test is fine.
 */
export function terminal(): () => string[] {
  const written = METHODS.map((method) => vi.spyOn(console, method).mockImplementation(() => {}))
  return () => written.flatMap((spy) => spy.mock.calls.map((parts) => parts.map(asText).join(' ')))
}

/** A logged value with everything in it that a reader of the log could see. */
function asText(part: unknown): string {
  if (typeof part === 'string') return part
  if (part instanceof Error) return `${part.name}: ${part.message} ${JSON.stringify(part)} ${String(part.cause ?? '')}`
  return JSON.stringify(part) ?? String(part)
}
