import { ERROR_STATUS, type ErrorCode } from '../src/sync/protocol'

/**
 * What the Worker answers when it cannot do what was asked: JSON that names the error by its code, with the
 * status that belongs to the code. Every error answer of the Worker's own is made here, so a code and its
 * status cannot disagree, and a code that the app does not know cannot be written.
 */
export function errorAnswer(code: ErrorCode): Response {
  return Response.json({ error: code }, { status: ERROR_STATUS[code] })
}
