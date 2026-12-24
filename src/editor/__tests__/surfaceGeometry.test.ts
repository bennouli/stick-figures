import { describe, expect, it } from 'vitest'
import type { Beat, Duration, Exercise, Instrument } from '../../exercise/model'
import { barMarks, infoLine, isTap, minSheetHeight, nearestBeat, pickVoice, scrollTarget } from '../surfaceGeometry'

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const exercise = (...bars: Beat[][][]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((voices) => ({ voices: voices as [Beat[]] })),
})

describe('tap, not scroll', () => {
  it('a press that stays within 10 px is a tap', () => {
    expect(isTap({ x: 0, y: 0 }, { x: 6, y: 8 })).toBe(true)
  })

  it('a press that travels further is not', () => {
    expect(isTap({ x: 0, y: 0 }, { x: 6, y: 9 })).toBe(false)
  })

  it('a click without a press (keyboard, synthetic) counts as a tap', () => {
    expect(isTap(null, { x: 100, y: 100 })).toBe(true)
  })
})

describe('picking the voice', () => {
  const staff = { x: 0, y: 100, w: 300, h: 100 }

  it('taps in the lower 38% of a two-voice bar pick the feet', () => {
    expect(pickVoice(163, staff, true)).toBe(1)
    expect(pickVoice(162, staff, true)).toBe(0)
  })

  it('a one-voice bar always picks the hands', () => {
    expect(pickVoice(199, staff, false)).toBe(0)
  })
})

describe('nearest beat', () => {
  const beats = [
    { x: 10, y: 0, w: 10, h: 10 },
    { x: 50, y: 0, w: 10, h: 10 },
    { x: 90, y: 0, w: 20, h: 10 },
  ]

  it('is the beat whose centre is closest by x', () => {
    expect(nearestBeat(0, beats)).toBe(0)
    expect(nearestBeat(54, beats)).toBe(1)
    expect(nearestBeat(80, beats)).toBe(2)
    expect(nearestBeat(500, beats)).toBe(2)
    expect(nearestBeat(35, beats)).toBe(0)
  })

  it('skips beats without bounds and falls back to the first', () => {
    expect(nearestBeat(54, [beats[0], undefined, beats[2]])).toBe(0)
    expect(nearestBeat(54, [])).toBe(0)
  })
})

describe('bar marks', () => {
  it('marks a bar that is too long in red with how much', () => {
    const ex = exercise([[hit(1, 'snare'), hit(4, 'snare')]])
    expect(barMarks(ex)).toEqual([{ measure: 0, voice: 0, kind: 'over', label: '1 quarter too long' }])
  })

  it('marks a short bar in yellow with what is missing', () => {
    const ex = exercise([[hit(4, 'snare')]], [[hit(2, 'snare'), rest(8)]])
    expect(barMarks(ex)).toEqual([
      { measure: 0, voice: 0, kind: 'under', label: '3 quarters missing' },
      { measure: 1, voice: 0, kind: 'under', label: '1.50 quarters missing' },
    ])
  })

  it('checks a feet voice too, but not an empty one', () => {
    const ex = exercise([[hit(1, 'snare')], [hit(2, 'kick')]], [[hit(1, 'snare')], []])
    expect(barMarks(ex)).toEqual([{ measure: 0, voice: 1, kind: 'under', label: '2 quarters missing' }])
  })

  it('leaves full bars unmarked', () => {
    expect(barMarks(exercise([[hit(1, 'snare')]]))).toEqual([])
  })
})

describe('info line', () => {
  it('shows the bar of the cursor', () => {
    expect(infoLine(exercise([[hit(1, 'snare')]], [[hit(1, 'snare')]]), 1)).toEqual({ bar: 'Bar 2/2', problem: null })
  })

  it('counts bars with the wrong length once each', () => {
    const ex = exercise([[hit(4, 'snare')], [hit(4, 'kick')]], [[hit(4, 'snare')]], [[hit(1, 'snare')]])
    expect(infoLine(ex, 0).problem).toBe('2 bars with wrong length')
    expect(infoLine(exercise([[hit(4, 'snare')]]), 0).problem).toBe('1 bar with wrong length')
  })
})

describe('keeping the cursor in view', () => {
  const view = { scrollTop: 100, clientHeight: 300 }

  it('scrolls up when the beat is above the view', () => {
    expect(scrollTarget({ y: 90, h: 50 }, view)).toBe(66)
  })

  it('scrolls down to clear the info line when the beat is below', () => {
    expect(scrollTarget({ y: 350, h: 60 }, view)).toBe(350 + 60 + 24 + 36 - 300)
  })

  it('stays put when the beat is visible, and never scrolls above the top', () => {
    expect(scrollTarget({ y: 150, h: 60 }, view)).toBeNull()
    expect(scrollTarget({ y: 124, h: 216 }, view)).toBeNull()
    expect(scrollTarget({ y: 10, h: 50 }, view)).toBe(0)
  })
})

describe('sheet minimum height', () => {
  it('is the bottom of the second system plus the chrome', () => {
    expect(minSheetHeight([{ y: 20, h: 100 }, { y: 140, h: 100 }])).toBe(240 + 48)
  })

  it('estimates the second system from the first when there is only one', () => {
    expect(minSheetHeight([{ y: 20, h: 100 }])).toBe(20 + 200 + 20 + 48)
  })

  it('is unknown before anything rendered', () => {
    expect(minSheetHeight([])).toBeUndefined()
  })
})
