import { describe, expect, it } from 'vitest'
import { type AccountVersion, type ChangedRecord, type Content, type Kind, KINDS, MAX_CONTENT_BYTES, type Mutation, type PushAnswer, type RejectReason } from '@/sync/protocol'
import { answer, type DeviceRecord, notInLive, receive, save, send } from '../record'

// What a sync run makes of one record: sending it, the answer to what was sent, a version that arrives
// from the account, and the account no longer naming it. Every number here is a different one, so a test
// that expects one of them cannot pass with another.
const KEY = { kind: 'exercise', id: 'ex' } as const
const ARRIVAL = 4
/** The arrival number that is handed in: above every number a record has. */
const NEXT = 5

const DEVICE = { title: 'device' }
const SENT = { title: 'sent' }
const ACCOUNT = { title: 'account' }

const synced: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'synced', doc: { title: 'synced' }, savedAt: 1000, base: 7 }
/** An edit of a record the account has at version 7, with nothing on its way. */
const edited: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'unsent', doc: DEVICE, savedAt: 2000, base: 7 }
/** A record the account never had. */
const made: DeviceRecord = { ...edited, base: null }
/** A delete that waits to be sent. */
const deleted: DeviceRecord = { ...edited, doc: null }
const swapped: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'swapped', account: { version: 8, doc: ACCOUNT, savedAt: 3000 }, swap: { doc: { title: 'swap' }, savedAt: 2500 } }
const swappedWithDeleted: DeviceRecord = { ...swapped, account: { version: 8, doc: null, savedAt: 3000 } }
const swappedWithNoTrace: DeviceRecord = { ...swapped, account: null }

/** The mutation that is on its way: an edit made from version 7. */
const edit: Mutation = { mutationId: 'm1', ...KEY, base: 7, doc: SENT, savedAt: 1500 }
const creation: Mutation = { ...edit, base: null }
const deletion: Mutation = { ...edit, doc: null }

type Unsent = Extract<DeviceRecord, { state: 'unsent' }>

/** A record whose mutation `sent` is on its way, and that holds what the mutation carries. */
const sending = (sent: Mutation): Unsent => ({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: sent.doc, savedAt: sent.savedAt, base: sent.base, sent })
/** The same, saved again since: it holds the device's latest content. */
const savedAgain = (sent: Mutation): Unsent => ({ ...sending(sent), doc: DEVICE, savedAt: 2000 })
/** The same, deleted since. */
const deletedSince = (sent: Mutation): Unsent => ({ ...sending(sent), doc: null, savedAt: 2000 })

/** The record of another kind: the kind is all that differs. */
const ofKind = (kind: Kind, record: DeviceRecord): DeviceRecord => ({ ...record, kind, ...(record.state === 'unsent' && record.sent && { sent: { ...record.sent, kind } }) })

const ok = (version: number): PushAnswer => ({ status: 'ok', version })
const conflict = (current: AccountVersion | null): PushAnswer => ({ status: 'conflict', current })
const rejected = (reason: RejectReason): PushAnswer => ({ status: 'rejected', reason })
/** The account's version of the record: edited by somebody else, at version 9. */
const theirs: AccountVersion = { version: 9, doc: ACCOUNT, savedAt: 3000 }
/** The account's version when the account deleted the record, and the deletion mark is still there. */
const theirDelete: AccountVersion = { version: 9, doc: null, savedAt: 3000 }

/** What an answer makes of a record when nothing has to be told. */
const quietly = (record: DeviceRecord | undefined) => ({ record, kept: false })

const SWAPPING: Kind[] = ['exercise', 'routine']
const TAKING: Kind[] = ['settings', 'routine-prefs']

describe('sending', () => {
  it.each<[string, DeviceRecord]>([
    ['an edit', edited],
    ['a record the account never had', made],
    ['a delete', deleted],
  ])('Y4: %s with nothing on its way gets its mutation, made from its content, its base and the id handed in', (_, record) => {
    const { doc, savedAt, base } = record as Unsent
    expect(send(record, 'fresh')).toEqual({ ...record, sent: { mutationId: 'fresh', ...KEY, base, doc, savedAt } })
  })

  it('Y4: a record with a mutation on its way keeps it unchanged, also when it was saved again since', () => {
    for (const record of [sending(edit), savedAgain(edit), deletedSince(creation)]) expect(send(record, 'fresh')).toBe(record)
  })

  it('Y4: a record with no change of this device has nothing to send', () => {
    for (const record of [synced, swapped, swappedWithDeleted, swappedWithNoTrace]) expect(send(record, 'fresh')).toBe(record)
  })

  it.each<RejectReason>(['too-large', 'invalid'])('Y8: a record that was rejected as %s is not sent again', (reason) => {
    const refused: DeviceRecord = { ...edited, rejected: reason }
    expect(send(refused, 'fresh')).toBe(refused)
  })

  it.each<RejectReason>(['too-large', 'invalid'])('Y8: a record that was rejected as %s is sent again once it has been saved again', (reason) => {
    const again = save({ ...edited, rejected: reason }, KEY, SENT, { arrival: ARRIVAL }, 2600)
    expect(send(again, 'fresh')).toEqual({ ...edited, doc: SENT, savedAt: 2600, sent: { mutationId: 'fresh', ...KEY, base: 7, doc: SENT, savedAt: 2600 } })
  })

  it('Y8: a record that was rejected because the account is full is sent again, and says so until it is answered', () => {
    const refused: DeviceRecord = { ...made, rejected: 'account-full' }
    expect(send(refused, 'fresh')).toEqual({ ...refused, sent: { mutationId: 'fresh', ...KEY, base: null, doc: DEVICE, savedAt: 2000 } })
  })

  it.each<[string, string]>([
    ['longer than 128 characters', 'x'.repeat(129)],
    ['half a character', 'ex\ud83e'],
  ])('Y8: a record whose id is %s is never sent, because no server takes it: the record is marked as invalid instead', (_, id) => {
    const record: DeviceRecord = { ...made, id }
    expect(send(record, 'fresh')).toEqual({ ...record, rejected: 'invalid' })
  })

  it('Y8: a record whose id is as long as an id may be is sent', () => {
    const record: DeviceRecord = { ...made, id: 'x'.repeat(128) }
    expect(send(record, 'fresh')).toMatchObject({ sent: { mutationId: 'fresh', id: 'x'.repeat(128) } })
  })

  it('Y8: a content over the limit is never sent: the record is marked as too large instead', () => {
    // A text of so many characters is that many bytes and two quotes.
    const [largest, larger] = ['x'.repeat(MAX_CONTENT_BYTES - 2), 'x'.repeat(MAX_CONTENT_BYTES - 1)]
    expect(send({ ...made, doc: larger }, 'fresh')).toEqual({ ...made, doc: larger, rejected: 'too-large' })
    expect(send({ ...made, doc: largest }, 'fresh')).toEqual({ ...made, doc: largest, sent: { ...creation, mutationId: 'fresh', doc: largest, savedAt: 2000 } })
  })
})

describe('an answer for a mutation that is not on its way', () => {
  const answers: Array<[string, PushAnswer]> = [
    ['ok', ok(9)],
    ['conflict', conflict(theirs)],
    ['rejected', rejected('invalid')],
  ]
  const notWaiting: Array<[string, DeviceRecord | undefined]> = [
    ['no record', undefined],
    ['a synced record', synced],
    ['a swapped record', swapped],
    ['an unsent record with nothing on its way', edited],
    ['a record with another mutation on its way', sending({ ...edit, mutationId: 'another' })],
  ]

  it.each(answers.flatMap(([status, given]) => notWaiting.map(([holding, record]) => [status, holding, given, record] as const)))('Y15: %s is dropped when the device holds %s', (_status, _holding, given, record) => {
    const made = answer(record, 'm1', given, NEXT)
    expect(made).toEqual(quietly(record))
    expect(made.record).toBe(record)
  })
})

describe('the answer ok', () => {
  it.each(KINDS)('Y5: a %s is synced at that version, with what the mutation carried, and keeps its arrival', (kind) => {
    for (const sent of [edit, creation]) {
      expect(answer(ofKind(kind, sending(sent)), 'm1', ok(9), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc: SENT, savedAt: 1500, base: 9 }))
    }
  })

  it('Y5: a record that was saved again in the meantime stays unsent, now made from that version, with nothing on its way', () => {
    for (const sent of [edit, creation]) expect(answer(savedAgain(sent), 'm1', ok(9), NEXT)).toEqual(quietly({ ...edited, base: 9 }))
  })

  it('Y5: a record that was deleted in the meantime stays a delete that waits, now made from that version', () => {
    for (const sent of [edit, creation]) expect(answer(deletedSince(sent), 'm1', ok(9), NEXT)).toEqual(quietly({ ...deleted, base: 9 }))
  })

  it('Y5: when the mutation was a delete, the record is removed', () => {
    expect(answer(sending(deletion), 'm1', ok(9), NEXT)).toEqual(quietly(undefined))
  })

  it('Y5: a delete that was saved over in the meantime leaves the save as a record the account never had', () => {
    expect(answer(savedAgain(deletion), 'm1', ok(9), NEXT)).toEqual(quietly(made))
  })

  it('Y5: a record that was saved again with the content that was sent is synced, at the time the mutation was saved', () => {
    const sameAgain: DeviceRecord = { ...sending(edit), doc: { ...SENT }, savedAt: 2000 }
    expect(answer(sameAgain, 'm1', ok(9), NEXT)).toEqual(quietly({ ...KEY, arrival: ARRIVAL, state: 'synced', doc: SENT, savedAt: 1500, base: 9 }))
  })

  it('Y8: a record that the full account takes after all no longer says that it was rejected', () => {
    const tried: DeviceRecord = { ...sending(creation), rejected: 'account-full' }
    expect(answer(tried, 'm1', ok(9), NEXT)).toEqual(quietly({ ...KEY, arrival: ARRIVAL, state: 'synced', doc: SENT, savedAt: 1500, base: 9 }))
    expect(answer({ ...tried, doc: DEVICE, savedAt: 2000 }, 'm1', ok(9), NEXT)).toEqual(quietly({ ...edited, base: 9 }))
  })
})

describe('the answer conflict for an exercise or a routine', () => {
  /** The record swapped: the account's side as given, this device's content set aside, under a new arrival. */
  const swappedFor = (kind: Kind, account: AccountVersion | null, swap: { doc: Content; savedAt: number }) => quietly({ kind, id: 'ex', arrival: NEXT, state: 'swapped', account, swap })

  describe.each(SWAPPING)('%s', (kind) => {
    const of = (record: DeviceRecord) => ofKind(kind, record)

    it('Y6: an edit against an edit makes a swap: the account’s version is shown, this device’s content is set aside, and the record gets a new arrival', () => {
      expect(answer(of(sending(edit)), 'm1', conflict(theirs), NEXT)).toEqual(swappedFor(kind, theirs, { doc: SENT, savedAt: 1500 }))
    })

    it('Y6: an edit that was saved again in the meantime is set aside with its latest content, not with what the mutation carried', () => {
      expect(answer(of(savedAgain(edit)), 'm1', conflict(theirs), NEXT)).toEqual(swappedFor(kind, theirs, { doc: DEVICE, savedAt: 2000 }))
    })

    it('Y6: a record the account never had, against one the account has by now, makes a swap', () => {
      expect(answer(of(sending(creation)), 'm1', conflict(theirs), NEXT)).toEqual(swappedFor(kind, theirs, { doc: SENT, savedAt: 1500 }))
    })

    it('Y6: an edit against a delete makes a swap with no account’s version, which keeps the record’s deletion mark', () => {
      expect(answer(of(sending(edit)), 'm1', conflict(theirDelete), NEXT)).toEqual(swappedFor(kind, theirDelete, { doc: SENT, savedAt: 1500 }))
      expect(answer(of(savedAgain(edit)), 'm1', conflict(theirDelete), NEXT)).toEqual(swappedFor(kind, theirDelete, { doc: DEVICE, savedAt: 2000 }))
    })

    it('Y6: an edit against an account that has no trace of the record makes a swap with no account’s version', () => {
      expect(answer(of(sending(edit)), 'm1', conflict(null), NEXT)).toEqual(swappedFor(kind, null, { doc: SENT, savedAt: 1500 }))
      expect(answer(of(savedAgain(edit)), 'm1', conflict(null), NEXT)).toEqual(swappedFor(kind, null, { doc: DEVICE, savedAt: 2000 }))
    })

    it('Y6: an edit whose latest content is what the account has makes no swap: the record is synced at the account’s version and keeps its arrival', () => {
      const sameAsTheirs: DeviceRecord = { ...sending(edit), doc: { ...ACCOUNT }, savedAt: 2000 }
      expect(answer(of(sameAsTheirs), 'm1', conflict(theirs), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc: ACCOUNT, savedAt: 3000, base: 9 }))
    })

    it('Y6: a delete against an edit is dropped: the account’s version is shown under a new arrival, and the user is told that it was kept', () => {
      expect(answer(of(sending(deletion)), 'm1', conflict(theirs), NEXT)).toEqual({ record: { kind, id: 'ex', arrival: NEXT, state: 'synced', doc: ACCOUNT, savedAt: 3000, base: 9 }, kept: true })
    })

    it('Y6: a delete that was made after the mutation went out is dropped as well, when the account has an edit', () => {
      for (const sent of [edit, creation]) {
        expect(answer(of(deletedSince(sent)), 'm1', conflict(theirs), NEXT)).toEqual({ record: { kind, id: 'ex', arrival: NEXT, state: 'synced', doc: ACCOUNT, savedAt: 3000, base: 9 }, kept: true })
      }
    })

    it('Y6: a delete against a delete, or against an account with no trace of the record, removes the record', () => {
      expect(answer(of(deletedSince(edit)), 'm1', conflict(theirDelete), NEXT)).toEqual(quietly(undefined))
      expect(answer(of(deletedSince(edit)), 'm1', conflict(null), NEXT)).toEqual(quietly(undefined))
    })

    it('Y6: an account that has what the mutation itself sent is no conflict: the record is synced at the account’s version, and keeps its arrival', () => {
      const applied: AccountVersion = { version: 9, doc: { ...SENT }, savedAt: 1500 }
      for (const sent of [edit, creation]) expect(answer(of(sending(sent)), 'm1', conflict(applied), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc: SENT, savedAt: 1500, base: 9 }))
    })

    it('Y6: an account that has what the mutation sent, with its keys in another order and saved at another time, is no conflict either', () => {
      const sent: Mutation = { ...edit, doc: { title: 'sent', tempo: 80 } }
      const applied: AccountVersion = { version: 9, doc: { tempo: 80, title: 'sent' }, savedAt: 1700 }
      expect(answer(of(sending(sent)), 'm1', conflict(applied), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc: { tempo: 80, title: 'sent' }, savedAt: 1700, base: 9 }))
    })

    it.each<Content>([0, '', false])('Y6: a content that counts as false is a content like any other: an account that has %j as it was sent is no conflict', (doc) => {
      const applied: AccountVersion = { version: 9, doc, savedAt: 1500 }
      expect(answer(of(sending({ ...edit, doc })), 'm1', conflict(applied), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc, savedAt: 1500, base: 9 }))
      expect(answer(of(savedAgain({ ...edit, doc })), 'm1', conflict(applied), NEXT)).toEqual(quietly(of({ ...edited, base: 9 })))
    })

    it('Y6: when the account has what the mutation sent and the record was saved again in the meantime, the record stays unsent, made from the account’s version', () => {
      const applied: AccountVersion = { version: 9, doc: { ...SENT }, savedAt: 1500 }
      expect(answer(of(savedAgain(edit)), 'm1', conflict(applied), NEXT)).toEqual(quietly(of({ ...edited, base: 9 })))
      expect(answer(of(deletedSince(edit)), 'm1', conflict(applied), NEXT)).toEqual(quietly(of({ ...deleted, base: 9 })))
    })

    it('Y6: a delete against an account that has deleted the record, or has no trace of it, is no conflict: the record is removed', () => {
      expect(answer(of(sending(deletion)), 'm1', conflict(theirDelete), NEXT)).toEqual(quietly(undefined))
      expect(answer(of(sending(deletion)), 'm1', conflict(null), NEXT)).toEqual(quietly(undefined))
    })

    it('Y6: a delete that the account has carried out and that was saved over in the meantime leaves the save as a record the account never had', () => {
      expect(answer(of(savedAgain(deletion)), 'm1', conflict(theirDelete), NEXT)).toEqual(quietly(of(made)))
      expect(answer(of(savedAgain(deletion)), 'm1', conflict(null), NEXT)).toEqual(quietly(of(made)))
    })
  })
})

describe('the answer conflict for the settings or for Keep running', () => {
  describe.each(TAKING)('%s', (kind) => {
    const of = (record: DeviceRecord) => ofKind(kind, record)
    const taken = quietly({ kind, id: 'ex', arrival: NEXT, state: 'synced', doc: ACCOUNT, savedAt: 3000, base: 9 })

    it('Y7: the account’s version is taken, silently, and never set aside as a swap', () => {
      for (const sent of [edit, creation]) expect(answer(of(sending(sent)), 'm1', conflict(theirs), NEXT)).toEqual(taken)
    })

    it('Y7: the account’s version is taken also when the record was saved again or deleted in the meantime, and nothing is told', () => {
      expect(answer(of(savedAgain(edit)), 'm1', conflict(theirs), NEXT)).toEqual(taken)
      expect(answer(of(deletedSince(edit)), 'm1', conflict(theirs), NEXT)).toEqual(taken)
      expect(answer(of(sending(deletion)), 'm1', conflict(theirs), NEXT)).toEqual(taken)
    })

    it('Y7: when the account’s version is a deleted one, or the account has no trace of the record, the record is removed', () => {
      expect(answer(of(sending(edit)), 'm1', conflict(theirDelete), NEXT)).toEqual(quietly(undefined))
      expect(answer(of(savedAgain(edit)), 'm1', conflict(null), NEXT)).toEqual(quietly(undefined))
    })

    it('Y6: an account that has what the mutation itself sent is no conflict for this kind either: what was saved since stays unsent', () => {
      const applied: AccountVersion = { version: 9, doc: { ...SENT }, savedAt: 1500 }
      expect(answer(of(sending(edit)), 'm1', conflict(applied), NEXT)).toEqual(quietly({ kind, id: 'ex', arrival: ARRIVAL, state: 'synced', doc: SENT, savedAt: 1500, base: 9 }))
      expect(answer(of(savedAgain(edit)), 'm1', conflict(applied), NEXT)).toEqual(quietly(of({ ...edited, base: 9 })))
    })
  })
})

describe('the answer rejected', () => {
  it.each<RejectReason>(['too-large', 'account-full', 'invalid'])('Y8: a record that is rejected as %s stays unsent and says why, with nothing on its way', (reason) => {
    for (const sent of [edit, creation]) {
      expect(answer(sending(sent), 'm1', rejected(reason), NEXT)).toEqual(quietly({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: SENT, savedAt: 1500, base: sent.base, rejected: reason }))
    }
  })

  it.each<RejectReason>(['too-large', 'account-full', 'invalid'])('Y8: a record that was saved again before it was rejected as %s is not marked: what it holds now was not refused', (reason) => {
    expect(answer(savedAgain(edit), 'm1', rejected(reason), NEXT)).toEqual(quietly(edited))
    expect(answer(deletedSince(edit), 'm1', rejected(reason), NEXT)).toEqual(quietly(deleted))
  })

  it('Y8: a record the account never took, and that was deleted in the meantime, is removed', () => {
    expect(answer(deletedSince(creation), 'm1', rejected('account-full'), NEXT)).toEqual(quietly(undefined))
  })

  it('Y8: a record that is rejected again says the newer reason', () => {
    const tried: DeviceRecord = { ...sending(creation), rejected: 'account-full' }
    expect(answer(tried, 'm1', rejected('invalid'), NEXT)).toEqual(quietly({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: SENT, savedAt: 1500, base: null, rejected: 'invalid' }))
  })
})

describe('receiving a version from the account', () => {
  const arriving = (version: number, doc: Content | null = ACCOUNT): ChangedRecord => ({ ...KEY, version, doc, savedAt: 3000 })
  const added: DeviceRecord = { ...KEY, arrival: NEXT, state: 'synced', doc: ACCOUNT, savedAt: 3000, base: 9 }

  it('Y9: a record the device does not hold is added as synced, under a new arrival', () => {
    expect(receive(undefined, arriving(9), NEXT)).toEqual(added)
  })

  it('Y9: a deleted record the device does not hold is ignored', () => {
    expect(receive(undefined, arriving(9, null), NEXT)).toBeUndefined()
  })

  it('Y9: a synced record is replaced by the account’s newer version, under a new arrival', () => {
    expect(receive(synced, arriving(8), NEXT)).toEqual({ ...added, base: 8 })
  })

  it('Y9: a synced record is removed by a newer version that is a deleted one', () => {
    expect(receive(synced, arriving(8, null), NEXT)).toBeUndefined()
  })

  it.each([7, 6, 0])('Y9: a version that is not above the one a synced record has is ignored: %i against 7', (version) => {
    expect(receive(synced, arriving(version), NEXT)).toBe(synced)
    expect(receive(synced, arriving(version, null), NEXT)).toBe(synced)
  })

  it.each<[string, DeviceRecord]>([
    ['an edit', edited],
    ['a record the account never had', made],
    ['a delete that waits', deleted],
    ['a record with a mutation on its way', savedAgain(edit)],
    ['a rejected record', { ...edited, rejected: 'invalid' }],
  ])('Y9: an unsent record is left as it is, whatever arrives: %s', (_, record) => {
    expect(receive(record, arriving(99), NEXT)).toBe(record)
    expect(receive(record, arriving(99, null), NEXT)).toBe(record)
  })

  it('Y9: a swapped record gets the newer version as its account’s side, under a new arrival, and keeps its swap', () => {
    expect(receive(swapped, arriving(9, { title: 'newer' }), NEXT)).toEqual({ ...swapped, arrival: NEXT, account: { version: 9, doc: { title: 'newer' }, savedAt: 3000 } })
  })

  it('Y9: a swapped record whose account’s version is deleted by a newer one becomes a swap with no account’s version', () => {
    expect(receive(swapped, arriving(9, null), NEXT)).toEqual({ ...swapped, arrival: NEXT, account: { version: 9, doc: null, savedAt: 3000 } })
  })

  it('Y9: a swap ends when the account’s newer content is the same as the swap: the record is synced, under a new arrival', () => {
    expect(receive(swapped, arriving(9, { title: 'swap' }), NEXT)).toEqual({ ...added, doc: { title: 'swap' } })
  })

  it.each([8, 7])('Y9: a version that is not above the account’s side of a swapped record is ignored: %i against 8', (version) => {
    expect(receive(swapped, arriving(version, { title: 'swap' }), NEXT)).toBe(swapped)
    expect(receive(swappedWithDeleted, arriving(version), NEXT)).toBe(swappedWithDeleted)
  })

  it('Y9: a swap with no trace of an account’s version takes any version that arrives as its account’s side', () => {
    expect(receive(swappedWithNoTrace, arriving(1), NEXT)).toEqual({ ...swapped, arrival: NEXT, account: { version: 1, doc: ACCOUNT, savedAt: 3000 } })
    expect(receive(swappedWithDeleted, arriving(9), NEXT)).toEqual({ ...swapped, arrival: NEXT, account: { version: 9, doc: ACCOUNT, savedAt: 3000 } })
  })
})

describe('a record that the account no longer names among its live ones', () => {
  it('Y10: a synced record is removed', () => {
    expect(notInLive(synced)).toBeUndefined()
  })

  it('Y10: a swapped record loses its account’s version and stays, as a swap with none, under the arrival it had', () => {
    expect(notInLive(swapped)).toEqual({ ...swapped, account: null })
  })

  it('Y10: a swapped record whose account’s version is a deleted one, or that has none, stays as it is', () => {
    expect(notInLive(swappedWithDeleted)).toBe(swappedWithDeleted)
    expect(notInLive(swappedWithNoTrace)).toBe(swappedWithNoTrace)
  })

  it('Y10: an unsent record stays as it is: the next send decides', () => {
    for (const record of [edited, made, deleted, savedAgain(edit)]) expect(notInLive(record)).toBe(record)
  })
})
