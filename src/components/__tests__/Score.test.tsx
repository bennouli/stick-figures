import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../../exercise/model'
import Score from '../Score'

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
  /** Whether a new instance finds its fonts checked already, as one could that is made after the fonts are loaded. */
  const fonts = { checked: false }
  class AlphaTabApi {
    drawings: string[] = []
    /** What was asked of it after it was destroyed. */
    askedWhenDestroyed: string[] = []
    destroyed = false
    error = emitter()
    renderFinished = emitter()
    postRenderFinished = emitter()
    uiFacade = { canRender: fonts.checked, canRenderChanged: emitter() }
    /** The settings it was made with. */
    settings: { core: { enableLazyLoading: boolean } }
    constructor(_host: HTMLElement, settings: AlphaTabApi['settings']) {
      this.settings = settings
      instances.push(this)
    }
    tex(text: string) {
      if (this.destroyed) return void this.askedWhenDestroyed.push(text)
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
    destroy() {
      this.destroyed = true
    }
  }
  return { instances, fonts, AlphaTabApi }
})

vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, NotationElement: {} }))
// As the app's settings are: alphaTab paints all of a score at once.
vi.mock('../alphaTabSettings', () => ({ alphaTabSettings: () => ({ core: { enableLazyLoading: false } }), SCORE_HIDDEN: [] }))
vi.mock('../../exercise/toAlphaTex', () => ({ toAlphaTex: (exercise: Exercise) => `tex of ${exercise.title}` }))

const exercise = (title: string): Exercise => ({ id: 'test', title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] })
const alphaTab = () => fake.instances[fake.instances.length - 1]
const fontReports = () => act(() => alphaTab().fontReports())

beforeEach(() => {
  fake.instances.length = 0
  fake.fonts.checked = false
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

  it('has alphaTab paint all of the notation at once, in view or not', () => {
    render(<Score exercise={exercise('Paradiddle')} />)
    expect(alphaTab().settings.core.enableLazyLoading).toBe(false)
  })

  it('has alphaTab paint only what is in view where it is asked to, as for a list of many small scores', () => {
    render(<Score exercise={exercise('Paradiddle')} paintInView />)
    expect(alphaTab().settings.core.enableLazyLoading).toBe(true)
  })

  it('draws the notation once where alphaTab can draw from the start', () => {
    fake.fonts.checked = true
    render(<Score exercise={exercise('Paradiddle')} />)
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle'])
  })

  it('gives its notation a least width before it is handed to alphaTab, and lets it reach out of its card', () => {
    const { container } = render(<Score exercise={exercise('Paradiddle')} leastWidth={640} />)
    const host = container.querySelector<HTMLElement>('[style]')!
    // There before alphaTab can draw: its first drawing is laid out for it.
    expect(alphaTab().drawings).toEqual([])
    expect(host.style.minWidth).toBe('640px')
    expect(container.firstElementChild!.className).not.toContain('overflow-x-auto')
    fontReports()
    expect(alphaTab().drawings).toEqual(['tex of Paradiddle'])
  })

  it('without a least width takes the room it is given, and scrolls in its card where alphaTab makes it wider', () => {
    const { container } = render(<Score exercise={exercise('Paradiddle')} />)
    expect(container.querySelector('[style]')).toBeNull()
    expect(container.firstElementChild!.className).toContain('overflow-x-auto')
  })

  it('at another scale draws once on a new alphaTab, and asks nothing more of the one it destroyed', () => {
    const { rerender } = render(<Score exercise={exercise('Paradiddle')} scale={1} />)
    fontReports()
    const [first] = fake.instances
    // The scale and the exercise change in one go.
    fake.fonts.checked = true
    rerender(<Score exercise={exercise('Shuffle')} scale={2} />)
    expect(fake.instances).toHaveLength(2)
    expect(first.destroyed).toBe(true)
    expect(first.askedWhenDestroyed).toEqual([])
    expect(first.drawings).toEqual(['tex of Paradiddle'])
    expect(alphaTab().drawings).toEqual(['tex of Shuffle'])
  })
})
