import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { changePlaybackSettings, playbackSettings, usePlaybackSettings } from '../settings'

const KEY = 'stick-figures.playback'
afterEach(() => vi.restoreAllMocks())

test('a setting is stored on the device, and whoever shows it is told (rule P11)', () => {
  const { result } = renderHook(usePlaybackSettings)
  expect(result.current).toEqual({ soundSet: 'built-in' })
  expect(localStorage.getItem(KEY)).toBeNull()
  act(() => changePlaybackSettings({ soundSet: 'a' }))
  expect(result.current).toEqual({ soundSet: 'a' })
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ soundSet: 'a' })
})

test('what another tab changes shows here (rule P11)', () => {
  const { result } = renderHook(usePlaybackSettings)
  act(() => {
    localStorage.setItem(KEY, '{"soundSet":"b"}')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
  })
  expect(result.current).toEqual({ soundSet: 'b' })
})

test.each(['no JSON', 'null', '[]', '"a"', '{}', '{"soundSet":""}', '{"soundSet":7}'])('%s is read as the default (rule P11)', (text) => {
  localStorage.setItem(KEY, text)
  expect(playbackSettings()).toEqual({ soundSet: 'built-in' })
})

test('a setting that this version does not know stays stored, and is not handed out', () => {
  localStorage.setItem(KEY, '{"volume":0.5,"soundSet":"a"}')
  expect(playbackSettings()).toEqual({ soundSet: 'a' })
  changePlaybackSettings({ soundSet: 'b' })
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ volume: 0.5, soundSet: 'b' })
})

test('a browser that stores nothing keeps the setting while the app is open', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('No room', 'QuotaExceededError')
  })
  changePlaybackSettings({ soundSet: 'a' })
  expect(playbackSettings()).toEqual({ soundSet: 'a' })
  // The next one that can be stored is, and the browser's word counts again.
  vi.restoreAllMocks()
  changePlaybackSettings({ soundSet: 'b' })
  localStorage.clear()
  expect(playbackSettings()).toEqual({ soundSet: 'built-in' })
})
