import { expect, test } from 'vitest'
import { ERROR_STATUS, type ErrorCode } from '../../src/sync/protocol'
import { errorAnswer } from '../errors'

test.each(Object.entries(ERROR_STATUS) as Array<[ErrorCode, number]>)(
  'S1: the error %s is answered as JSON that names it, with the status %i',
  async (code, status) => {
    const answer = errorAnswer(code)

    expect(answer.status).toBe(status)
    expect(answer.headers.get('content-type')).toMatch(/^application\/json/)
    expect(await answer.json()).toEqual({ error: code })
  },
)
