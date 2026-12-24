import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { changePlaybackSettings, playbackSettings, usePlaybackSettings } from '../settings'

const KEY = 'stick-figures.playback'
const DEFAULTS = { soundSet: 'built-in', countIn: true, loop: true, muted: [], volume: 0.8 }
afterEach(() => vi.restoreAllMocks())

test('a setting is stored on the device, and whoever shows it is told (rule P11)', () => {
  const { result } = renderHook(usePlaybackSettings)
  expect(result.current).toEqual(DEFAULTS)
  expect(localStorage.getItem(KEY)).toBeNull()
  act(() => changePlaybackSettings({ soundSet: 'a' }))
  expect(result.current).toEqual({ ...DEFAULTS, soundSet: 'a' })
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ soundSet: 'a' })
})

test('what another tab changes shows here (rule P11)', () => {
  const { result } = renderHook(usePlaybackSettings)
  act(() => {
    localStorage.setItem(KEY, '{"soundSet":"b"}')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
  })
  expect(result.current).toEqual({ ...DEFAULTS, soundSet: 'b' })
})

test.each(['no JSON', 'null', '[]', '"a"', '{}', '{"soundSet":""}', '{"soundSet":7}', '{"countIn":1,"loop":"no","muted":"kick"}', '{"muted":[7,"gong",null]}', '{"volume":2}', '{"volume":-0.1}', '{"volume":"1"}'])('%s is read as the default (rule P11)', (text) => {
  localStorage.setItem(KEY, text)
  expect(playbackSettings()).toEqual(DEFAULTS)
})

test('each setting is read as it was stored (rule P11)', () => {
  const stored = { soundSet: 'a', countIn: false, loop: false, muted: ['snare', 'ride'], volume: 0 }
  localStorage.setItem(KEY, JSON.stringify(stored))
  expect(playbackSettings()).toEqual(stored)
})

test('a muted drum that this version does not know is left out, and the others stay muted (rule P11)', () => {
  localStorage.setItem(KEY, '{"muted":["snare","gong","snareRim"]}')
  expect(playbackSettings().muted).toEqual(['snare'])
  // The same one each time, or whoever shows the settings would be drawn again and again.
  expect(playbackSettings()).toBe(playbackSettings())
})

test('a setting that this version does not know stays stored, and is not handed out', () => {
  localStorage.setItem(KEY, '{"later":0.5,"soundSet":"a"}')
  expect(playbackSettings()).toEqual({ ...DEFAULTS, soundSet: 'a' })
  changePlaybackSettings({ soundSet: 'b' })
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ later: 0.5, soundSet: 'b' })
})

test('a browser that stores nothing keeps the setting while the app is open', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('No room', 'QuotaExceededError')
  })
  changePlaybackSettings({ soundSet: 'a' })
  expect(playbackSettings()).toEqual({ ...DEFAULTS, soundSet: 'a' })
  // The next one that can be stored is, and the browser's word counts again.
  vi.restoreAllMocks()
  changePlaybackSettings({ soundSet: 'b' })
  localStorage.clear()
  expect(playbackSettings()).toEqual(DEFAULTS)
})
