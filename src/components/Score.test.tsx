import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import Score from './Score'

// A stand-in for alphaTab that draws when alphaTab does. Asked to draw before its fonts are checked,
// alphaTab draws at every later font report and never stops listening; asked afterwards, it draws at once.
const fake = vi.hoisted(() => {
  const emitter = () => {
    let handlers: (() => void)[] = []
    return {
      on(handler: () => void) {
        handlers.push(handler)
        return () => void (handlers = handlers.filter((h) => h !== handler))
      },
      trigger: () => handlers.forEach((handler) => handler()),
    }
  }
  const instances: AlphaTabApi[] = []
  class AlphaTabApi {
    drawings: string[] = []
    error = emitter()
    renderFinished = emitter()
    postRenderFinished = emitter()
    uiFacade = { canRender: false, canRenderChanged: emitter() }
    constructor() {
      instances.push(this)
    }
    tex(text: string) {
      if (text.includes('Broken')) throw new Error('no such drum')
      const draw = () => {
        this.drawings.push(text)
        this.renderFinished.trigger()
        this.postRenderFinished.trigger()
      }
      if (this.uiFacade.canRender) draw()
      else this.uiFacade.canRenderChanged.on(draw)
    }
    /** One of the fonts reports that it is loaded; from the first report on, alphaTab can draw. */
    fontReports() {
      this.uiFacade.canRender = true
      this.uiFacade.canRenderChanged.trigger()
    }
    destroy() {}
  }
  return { instances, AlphaTabApi }
})

vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, NotationElement: {} }))
vi.mock('./alphaTabSettings', () => ({ alphaTabSettings: () => ({}) }))
vi.mock('../exercise/toAlphaTex', () => ({ toAlphaTex: (exercise: Exercise) => `tex of ${exercise.title}` }))

const exercise = (title: string): Exercise => ({ id: 'test', title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] })
const alphaTab = () => fake.instances[fake.instances.length - 1]
const fontReports = () => act(() => alphaTab().fontReports())

beforeEach(() => {
  fake.instances.length = 0
})

describe('Score', () => {
  it('draws the notation once, however often a font reports afterwards', () => {
    render(<Score exercise={exercise('Paradiddle')} />)
    expect(alphaTab().drawings).toEqual([])
    // Its own text fonts are checked first, the music font it shares with every other score later.
    fontReports()
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle'])
    fontReports()
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle'])
  })

  it('draws again when the exercise changes, and only then', () => {
    const paradiddle = exercise('Paradiddle')
    const { rerender } = render(<Score exercise={paradiddle} />)
    fontReports()
    rerender(<Score exercise={paradiddle} />)
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle'])
    rerender(<Score exercise={exercise('Shuffle')} />)
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle', 'tex of Shuffle'])
  })

  it('says each time the notation has been drawn', () => {
    const onDrawn = vi.fn()
    const { rerender } = render(<Score exercise={exercise('Paradiddle')} onDrawn={onDrawn} />)
    expect(onDrawn).not.toHaveBeenCalled()
    fontReports()
    expect(onDrawn).toHaveBeenCalledTimes(1)
    rerender(<Score exercise={exercise('Shuffle')} onDrawn={onDrawn} />)
    expect(onDrawn).toHaveBeenCalledTimes(2)
  })

  it('says so as well when drawing failed, once the reason is shown', () => {
    const onDrawn = vi.fn(() => expect(screen.getByText('Could not render: no such drum')).toBeTruthy())
    render(<Score exercise={exercise('Broken')} onDrawn={onDrawn} />)
    fontReports()
    expect(onDrawn).toHaveBeenCalledTimes(1)
  })
})
