import { describe, expect, it } from 'vitest'
import { ACCOUNT_DELETED_NOTICE, addedNotice, confirmWithCode, deletingAccount, keptNotice, NOT_DELETED_SESSION_ENDED, notAnswered, notDeleted, notRemoved, notSentYet, notSignedOut, otherAccountQuestion, REJECTED, removeWarning, signOutWarning, swapsLine, WHY } from '../texts'

// The texts the user reads on the account page and in its notices, as rule P9 writes them. The table
// gives each for one number; for 1 the same sentence is said of one thing.

describe('the texts for what a request brought', () => {
  it('P9: each reason has the text of the table, and none blames the address or the code for a missing answer', () => {
    expect(WHY).toEqual({
      'wrong-code': 'That code is not right. Check it and try again.',
      'void-code': 'That code is no longer valid. Ask for a new one.',
      'too-many': 'Too many attempts. Try again later.',
      'no-answer': 'This needs a network connection.',
      'not-available': 'Signing in is not available at the moment.',
      'invalid-address': 'That is not an email address. Check it and try again.',
      'not-signed-out': 'Signing in is not available at the moment, and this browser could not be signed out again.',
    })
  })

  it('A12: a session that was not ended for want of an answer needs a network connection; a refusal has the text it has everywhere', () => {
    expect(notSignedOut('no-answer')).toBe('Signing out needs a network connection.')
    expect(notSignedOut('not-available')).toBe('Signing in is not available at the moment.')
    expect(notSignedOut('too-many')).toBe('Too many attempts. Try again later.')
  })

  it('A14: a removal that could not be stored says so, and when signing out also whether the user is signed out', () => {
    expect(notRemoved('not-removed')).toBe('Your exercises and routines could not be removed from this device. Open the app again and remove them here.')
    expect(notSignedOut('not-stored')).toBe('You were not signed out: your exercises and routines could not be removed from this device. Open the app again and sign out then.')
    expect(notSignedOut('not-removed')).toBe('You are signed out, but your exercises and routines could not be removed from this device. Open the app again and remove them here.')
  })

  it('A10: an answer to the question about another account that came to nothing says why, and nothing of signing out: the user was signing in', () => {
    expect(notAnswered('no-answer')).toBe('This needs a network connection.')
    expect(notAnswered('not-available')).toBe('Signing in is not available at the moment.')
    expect(notAnswered('not-removed')).toBe('Your exercises and routines could not be removed from this device. Open the app again and remove them here.')
    expect(notAnswered('more')).toBeUndefined()
  })

  it('A19: an account that turned out to be deleted when signing out, which could not be stored, says so', () => {
    expect(notSignedOut('not-forgotten')).toBe('Your account was deleted, but this device could not store that. Open the app again.')
  })

  it('A13: that more would be lost has no text of its own: the user is asked again, or the page says that the session has ended', () => {
    expect([notRemoved('more'), notSignedOut('more')]).toEqual([undefined, undefined])
  })
})

describe('the sync status', () => {
  it('Y14: counts the changes that are not sent yet', () => {
    expect(notSentYet(3)).toBe('3 changes not sent yet')
    expect(notSentYet(1)).toBe('1 change not sent yet')
  })

  it('Y14: counts the swaps in a line of their own', () => {
    expect(swapsLine(2)).toBe('2 have a version on this device that was never sent')
    expect(swapsLine(1)).toBe('1 has a version on this device that was never sent')
  })

  it('Y8: names a rejected change with its reason', () => {
    expect(REJECTED['too-large']('Paradiddle')).toBe('‘Paradiddle’ is too large to sync.')
    expect(REJECTED['account-full']('Paradiddle')).toBe('Your account is full. Delete something to sync ‘Paradiddle’.')
    expect(REJECTED.invalid('Paradiddle')).toBe('‘Paradiddle’ could not be synced.')
  })
})

describe('the warnings', () => {
  it('A13: the warning before signing out says how many changes are lost', () => {
    expect(signOutWarning(3)).toBe('3 changes on this device were never sent to your account. If you sign out now, they are lost.')
    expect(signOutWarning(1)).toBe('1 change on this device was never sent to your account. If you sign out now, it is lost.')
  })

  it('P5: the warning before removing from the device says how many changes are lost', () => {
    expect(removeWarning(3)).toBe('3 changes on this device were never sent to your account. If you remove them now, they are lost.')
    expect(removeWarning(1)).toBe('1 change on this device was never sent to your account. If you remove it now, it is lost.')
  })

  it('A15: what deleting the account does, and how many swaps are discarded only when there are some', () => {
    const does = 'This deletes your account and the exercises, routines and settings stored for it on the server. They stay on this device. This cannot be undone.'
    expect(deletingAccount(0)).toEqual([does])
    expect(deletingAccount(2)).toEqual([does, '2 versions that were never sent will be discarded.'])
    expect(deletingAccount(1)).toEqual([does, '1 version that was never sent will be discarded.'])
  })

  it('A16: the code before deleting says what it is for and where it went, and a new one that it is new', () => {
    expect(confirmWithCode('anna@example.com', false)).toBe('To delete your account, confirm that it is you. We sent a code to anna@example.com.')
    expect(confirmWithCode('anna@example.com', true)).toBe('To delete your account, confirm that it is you. We sent a new code to anna@example.com.')
  })

  it('A19: an account that was not deleted is said not to be, a missing answer needs a network connection, and too many attempts have the text they have everywhere', () => {
    expect(notDeleted('not-available')).toBe('Your account was not deleted. Try again.')
    expect(notDeleted('no-answer')).toBe('This needs a network connection.')
    expect(notDeleted('too-many')).toBe('Too many attempts. Try again later.')
  })

  it('A19: an account that was not deleted for want of a session says so and what to do', () => {
    expect(NOT_DELETED_SESSION_ENDED).toBe('Your account was not deleted: your session has ended. Sign in again, then delete it.')
  })

  it('A17: the notice after deleting says that the account is gone and what is still there', () => {
    expect(ACCOUNT_DELETED_NOTICE).toBe('Your account was deleted. Your exercises and routines are still on this device.')
  })

  it('A10: the question names both addresses, and the changes that were never sent only when there are some', () => {
    const question = 'This device still holds the exercises and routines of anna@example.com. Signing in as ben@example.com removes them from this device.'
    expect(otherAccountQuestion('anna@example.com', 'ben@example.com', 0)).toEqual([question])
    expect(otherAccountQuestion('anna@example.com', 'ben@example.com', 3)).toEqual([question, '3 changes were never sent and will be lost.'])
    expect(otherAccountQuestion('anna@example.com', 'ben@example.com', 1)).toEqual([question, '1 change was never sent and will be lost.'])
  })
})

describe('the notices', () => {
  it('A11: says how many exercises and routines were added, and nothing when there were none', () => {
    expect(addedNotice({ exercises: 6, routines: 2 })).toBe('6 exercises and 2 routines added to your account')
    expect(addedNotice({ exercises: 1, routines: 1 })).toBe('1 exercise and 1 routine added to your account')
    expect(addedNotice({ exercises: 2, routines: 0 })).toBe('2 exercises added to your account')
    expect(addedNotice({ exercises: 0, routines: 1 })).toBe('1 routine added to your account')
    expect(addedNotice({ exercises: 0, routines: 0 })).toBeUndefined()
  })

  it('Y6: names the exercise or routine whose delete was dropped', () => {
    expect(keptNotice('Paradiddle')).toBe('‘Paradiddle’ was changed on another device, so it was not deleted')
  })
})
