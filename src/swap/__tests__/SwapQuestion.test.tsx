import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Swap } from '../../store/held'
import { SwapQuestion } from '../SwapQuestion'

const IN_ACCOUNT = Date.UTC(2026, 11, 22, 9, 30)
const ON_DEVICE = Date.UTC(2026, 11, 21, 18, 4)
const device = { content: 'mine', savedAt: ON_DEVICE }
const both: Swap<unknown> = { device, account: { content: 'theirs', savedAt: IN_ACCOUNT } }
const deleted: Swap<unknown> = { device, account: null, deletedAt: IN_ACCOUNT }
const noTrace: Swap<unknown> = { device, account: null, deletedAt: null }

/** A time as the browser writes a date and a time of its own accord. */
const written = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function ask(swap: Swap<unknown>) {
  const answers = { onOpenAccounts: vi.fn(), onOpenDevices: vi.fn(), onDiscard: vi.fn(), onClose: vi.fn() }
  render(<SwapQuestion name="Paradiddle" swap={swap} {...answers} />)
  return answers
}
const buttons = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('button')
    .map((button) => button.textContent)
    .filter((text) => text !== 'Close')
const rows = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('term')
    .map((term) => [term.textContent, term.nextElementSibling?.textContent])

describe('the swap question', () => {
  it('W4: says which exercise or routine has a version that was never sent, and offers the three choices', () => {
    ask(both)
    const dialog = screen.getByRole('dialog', { name: '‘Paradiddle’ has a version on this device that was never sent' })
    expect(buttons(dialog)).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
  })

  it('W16: shows when each version was saved, in the browser’s own date and time format, and that this device’s was not sent', () => {
    ask(both)
    const dialog = screen.getByRole('dialog')
    expect(rows(dialog)).toEqual([
      ['In your account', written(IN_ACCOUNT)],
      ['On this device', `${written(ON_DEVICE)} not sent`],
    ])
    expect(written(IN_ACCOUNT)).not.toBe(written(ON_DEVICE))
    expect([...dialog.querySelectorAll('time')].map((time) => time.dateTime)).toEqual(['2026-12-22T09:30:00.000Z', '2026-12-21T18:04:00.000Z'])
  })

  it('W9: with no account’s version it says that it was deleted on another device, with the time of that, and offers two choices', () => {
    ask(deleted)
    const dialog = screen.getByRole('dialog', { name: '‘Paradiddle’ was deleted on another device. This device has a version that was never sent.' })
    expect(buttons(dialog)).toEqual(['Open this device’s', 'Discard this device’s'])
    expect(rows(dialog)).toEqual([
      ['Deleted', written(IN_ACCOUNT)],
      ['On this device', `${written(ON_DEVICE)} not sent`],
    ])
  })

  it('W9: when the account has no trace of the delete left, it says no time for it', () => {
    ask(noTrace)
    const dialog = screen.getByRole('dialog', { name: '‘Paradiddle’ was deleted on another device. This device has a version that was never sent.' })
    expect(rows(dialog)).toEqual([['On this device', `${written(ON_DEVICE)} not sent`]])
  })

  it.each([
    ['Open the account’s', 'onOpenAccounts'],
    ['Open this device’s', 'onOpenDevices'],
    ['Discard this device’s', 'onDiscard'],
  ] as const)('W4: “%s” gives that answer and no other', async (name, answer) => {
    const answers = ask(both)
    await userEvent.click(screen.getByRole('button', { name }))
    expect(Object.entries(answers).flatMap(([name, given]) => (given.mock.calls.length > 0 ? [name] : []))).toEqual([answer])
  })

  it('W10: Escape closes the question without choosing', async () => {
    const answers = ask(both)
    await userEvent.keyboard('{Escape}')
    expect(Object.entries(answers).flatMap(([name, given]) => (given.mock.calls.length > 0 ? [name] : []))).toEqual(['onClose'])
  })
})
