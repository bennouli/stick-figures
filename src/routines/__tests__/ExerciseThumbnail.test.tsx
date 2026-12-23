import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { own } from '../../test/routines'
import { ExerciseThumbnail } from '../ExerciseThumbnail'

// alphaTab does not run in jsdom, so the notation is a line of text, and the test says how tall it is drawn.
vi.mock('../../components/LazyScore', async () => ({ LazyScore: (await import('../../test/notation')).NotationLine }))

/** The stand-in for the browser's ResizeObserver: the test reports the height of what is watched. */
let report: (height: number) => void
class Watcher implements ResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    report = (height) => callback([{ contentRect: { height } } as ResizeObserverEntry], this)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(() => vi.unstubAllGlobals())

describe('an exercise thumbnail', () => {
  it('is as tall as its notation by the time the report of that height returns: the browser paints right after', () => {
    vi.stubGlobal('ResizeObserver', Watcher)
    const { container } = render(<ExerciseThumbnail exercise={own('own-1', 'Fill').exercise} width={230} />)
    const paper = container.firstElementChild as HTMLElement
    // Not inside `act`, which would give React time to draw again: the browser gives none before it paints.
    report(200)
    // Drawn 200 high at a width of 460, and shown at half of that.
    expect(paper.style.height).toBe('100px')
  })
})
