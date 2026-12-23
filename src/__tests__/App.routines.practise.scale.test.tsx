import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { open } from '../test/app'
import { resizeTo, watchSizes } from '../test/room'
import { store, warmUpOfThree as warmUp } from '../test/routines'

// The size of the notation while practising, inside the app. alphaTab does not run in jsdom, so the
// notation is a line that says at which scale it was asked for.
vi.mock('../components/LazyScore', () => ({
  LazyScore: ({ scale }: { scale: number }) => <span>{`[notation at scale ${scale}]`}</span>,
}))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(() => {
  localStorage.clear()
  watchSizes()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const practise = async (width: number) => {
  store(warmUp())
  resizeTo(width)
  open('/routines/r1/practise')
  return (await screen.findByText(/\[notation at scale/)).textContent
}

describe('the notation while practising', () => {
  it('is drawn at its full scale where the paper is wide enough', async () => {
    expect(await practise(1132)).toBe('[notation at scale 1.5]')
  })

  it('is drawn smaller on a phone, where a bar would not fit at the full scale', async () => {
    expect(await practise(300)).toBe('[notation at scale 0.75]')
  })

  it('follows the paper when its width changes, as on turning the phone', async () => {
    await practise(300)
    resizeTo(700)
    expect(screen.getByText(/\[notation at scale/).textContent).toBe('[notation at scale 1.5]')
    resizeTo(400)
    expect(screen.getByText(/\[notation at scale/).textContent).toBe('[notation at scale 1]')
  })
})
