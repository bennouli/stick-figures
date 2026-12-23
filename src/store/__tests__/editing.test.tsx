import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { deviceStore } from '../deviceStore'
import { saveEdited, UNOPENED, useOpened } from '../editing'
import { heldAt, saving } from '../held'
import type { DeviceRecord } from '../record'

// What an editor or an edit state remembers of the record it edits (rule Y12).

const key = { kind: 'exercise', id: 'a' } as const
const own = (title: string) => ({ exercise: { id: 'a', title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
/** Puts a record into the store as a sync run would. */
const arrives = (record: DeviceRecord) => act(() => deviceStore().change(() => [[key, record]]))
const synced = (title: string, arrival: number): DeviceRecord => ({ ...key, arrival, state: 'synced', doc: own(title), savedAt: 1000, base: arrival })

describe('what an editor remembers of the record it edits', () => {
  it('Y12: when it opens: the record’s arrival, or that there was no record', () => {
    expect(renderHook(() => useOpened('exercise', 'a')).result.current[0]).toBeNull()
    arrives(synced('Theirs', 4))
    expect(renderHook(() => useOpened('exercise', 'a')).result.current[0]).toEqual({ arrival: 4 })
  })

  it('Y12: what arrives while it is open changes nothing of what it remembers', () => {
    arrives(synced('Theirs', 4))
    const { result, rerender } = renderHook(() => useOpened('exercise', 'a'))

    arrives(synced('Changed elsewhere', 9))
    rerender()

    expect(result.current[0]).toEqual({ arrival: 4 })
  })

  it('Y12: after each of its own saves it remembers the record anew', () => {
    const { result } = renderHook(() => useOpened('exercise', 'a'))
    arrives(synced('Arrived while the editor was open', 9))

    // The editor had opened no record and there is one now: its save is a swap, and what it remembers from then on is that record.
    act(() => result.current[1](saveEdited(key, result.current[0], saving(key, own('Mine'), result.current[0], 2000))))

    expect(heldAt(deviceStore().records(), key)?.state).toBe('swapped')
    expect(result.current[0]).toEqual({ arrival: 9 })
  })

  it('Y12: a save gives what the record is from then on, also when the save made it', () => {
    expect(saveEdited(key, null, saving(key, own('Mine'), null, 2000))).toEqual({ arrival: 0 })
    expect(heldAt(deviceStore().records(), key)).toMatchObject({ state: 'unsent', doc: own('Mine') })
  })

  it('Y17: a save that stored nothing is no save of the editor’s: it remembers what it remembered, not the record that has arrived since', () => {
    arrives(synced('Theirs', 4))
    const opened = { arrival: 4 }
    arrives(synced('Changed elsewhere', 9))

    expect(saveEdited(key, opened, saving(key, own('Theirs'), opened, 2000, false))).toBe(opened)

    // A save that stores does remember anew, also when what it stored is a swap.
    expect(saveEdited(key, opened, saving(key, own('Mine'), opened, 3000))).toEqual({ arrival: 9 })
    expect(heldAt(deviceStore().records(), key)?.state).toBe('swapped')
  })

  it('Y12: a save that made a swap no question can be asked about leaves it remembering what it remembered: the next save does not end that swap', () => {
    const fromANewerApp = { exercise: { id: 'a', title: 'From a newer version', bars: [] } }
    const opened = { arrival: 4 }
    arrives({ ...key, arrival: 9, state: 'synced', doc: fromANewerApp, savedAt: 1000, base: 9 })

    const after = saveEdited(key, opened, saving(key, own('Mine'), opened, 2000))
    expect(after).toBe(opened)

    expect(saveEdited(key, after, saving(key, own('Mine, again'), after, 3000))).toBe(opened)
    expect(heldAt(deviceStore().records(), key)).toMatchObject({ state: 'swapped', account: { doc: fromANewerApp }, swap: { doc: own('Mine, again') } })
  })

  it('D9: a save asks the browser to keep the app’s data, as every save does', () => {
    const saved = vi.spyOn(deviceStore(), 'saved')
    saveEdited(key, null, saving(key, own('Mine'), null, 2000))
    expect(saved).toHaveBeenCalledOnce()
  })

  it('Y12: whoever saves without having opened a record says so, and has something to save', () => {
    expect(UNOPENED).toEqual({ opened: null, changed: true })
  })
})
