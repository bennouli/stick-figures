import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../../exercise/model'

// alphaTab does not run in jsdom: what stands in for the score says which exercise it shows, and counts
// how often it was put on the page.
const standIn = vi.hoisted(() => ({
  mounts: 0,
  async module() {
    const { useEffect } = await import('react')
    function Score({ exercise }: { exercise: Exercise }) {
      useEffect(() => void standIn.mounts++, [])
      return <span>{`[score of ${exercise.title}]`}</span>
    }
    return { default: Score }
  },
}))
vi.mock('../Score', () => standIn.module())

const exercise = (title: string): Exercise => ({ id: 'test', title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] })

/** The modules as the app has them when it starts: the score's code is not loaded yet. */
async function fresh() {
  vi.resetModules()
  return { ...(await import('../LazyScore')), ...(await import('../scoreCode')) }
}

beforeEach(() => {
  standIn.mounts = 0
})

describe('LazyScore', () => {
  it('shows the loading line until the score\'s code is loaded, where nothing loaded it ahead', async () => {
    const { LazyScore } = await fresh()
    render(<LazyScore exercise={exercise('Paradiddle')} />)
    expect(screen.getByText('Loading notation…')).toBeTruthy()
    expect(await screen.findByText('[score of Paradiddle]')).toBeTruthy()
    expect(screen.queryByText('Loading notation…')).toBeNull()
  })

  it('shows the score at once, with no loading line, where its code was loaded ahead', async () => {
    const { LazyScore, loadScore } = await fresh()
    await loadScore()
    render(<LazyScore exercise={exercise('Paradiddle')} />)
    expect(screen.queryByText('Loading notation…')).toBeNull()
    expect(screen.getByText('[score of Paradiddle]')).toBeTruthy()
  })

  it('shows the score all the same where loading its code ahead failed: the score loads it again', async () => {
    const { LazyScore, loadScore } = await fresh()
    vi.doMock('../Score', () => {
      throw new Error('offline')
    })
    await expect(loadScore()).rejects.toThrow()
    vi.doMock('../Score', () => standIn.module())
    render(<LazyScore exercise={exercise('Paradiddle')} />)
    expect(await screen.findByText('[score of Paradiddle]')).toBeTruthy()
  })

  it('keeps a score on the page that was shown before the code was loaded ahead: it is not put there anew', async () => {
    const { LazyScore, loadScore } = await fresh()
    const { rerender } = render(<LazyScore exercise={exercise('Paradiddle')} />)
    await screen.findByText('[score of Paradiddle]')
    await loadScore()
    rerender(<LazyScore exercise={exercise('Shuffle')} />)
    expect(screen.getByText('[score of Shuffle]')).toBeTruthy()
    expect(standIn.mounts).toBe(1)
  })
})
