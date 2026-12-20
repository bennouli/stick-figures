import { clsx } from 'clsx'
import { type Dispatch, type ReactNode, useEffect, useRef } from 'react'
import { type Instrument, KIT, type Sticking } from '../exercise/model'
import { Button } from '../ui/Button'
import { Toggle } from '../ui/Toggle'
import { accepts, type Action, canSwitchVoice, cursorBeat, type EditorState, hasHands } from './editorState'
import { DrumIcon } from './DrumIcon'

/** Note button groups in dock order; the kick stands alone without a title. */
const NOTE_GROUPS: { name: string; drums: Instrument[] }[] = [
  { name: '', drums: ['kick'] },
  { name: 'Snare', drums: ['snare', 'snareRim', 'snareCrossStick'] },
  { name: 'Hats', drums: ['hihat', 'hihatHalf', 'hihatOpen', 'hihatPedal'] },
  { name: 'Cymbals', drums: ['ride', 'rideBell', 'crash', 'crash2', 'splash', 'china'] },
  { name: 'Toms', drums: ['tomHigh', 'tomMid', 'tomFloor'] },
]

/** Short labels under the icons (the group name already says "hats", "toms" …). */
const SHORT: Partial<Record<Instrument, string>> = {
  hihat: 'Closed',
  hihatHalf: 'Half open',
  hihatOpen: 'Open',
  hihatPedal: 'Pedal',
  tomHigh: 'High',
  tomMid: 'Mid',
  tomFloor: 'Floor',
  snareRim: 'Rimshot',
  snareCrossStick: 'Cross-stick',
}

const STICKINGS: Sticking[] = ['R', 'L', 'B']
const GRACES = [
  { grace: 1, name: 'Flam' },
  { grace: 2, name: 'Drag' },
  { grace: 3, name: 'Ruff' },
] as const

const tool = 'min-h-11.5 px-3.5 py-2.5'

interface Props {
  state: EditorState
  dispatch: Dispatch<Action>
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="min-w-18 text-sm tracking-wide text-fg-muted uppercase">{label}</span>
      {children}
    </div>
  )
}

/**
 * Note buttons act on press, not click. A press while another note button is still held (two fingers)
 * or with Shift builds a chord. Enter/Space arrive as a click with detail 0 and act like a tap.
 */
function NoteButtons({ state, dispatch }: Props) {
  const held = useRef(new Set<number>())
  useEffect(() => {
    const release = (e: PointerEvent) => held.current.delete(e.pointerId)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])
  const beat = cursorBeat(state)

  return (
    <div className="flex flex-wrap gap-x-4.5 gap-y-2.5">
      {NOTE_GROUPS.map((g) => (
        <div key={g.name || 'kick'} role="group" aria-label={g.name || 'Kick'} className="flex flex-col gap-1">
          {/* The blank title keeps the kick's button in line with the others. */}
          <span aria-hidden className="text-2xs font-semibold tracking-wider text-fg-muted uppercase">
            {g.name || ' '}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {g.drums.map((drum) => (
              <Toggle
                key={drum}
                pressed={!!beat?.notes.some((n) => n.instrument === drum)}
                disabled={!accepts(state, drum)}
                aria-label={KIT[drum].label}
                title={KIT[drum].label}
                className="flex min-w-17 touch-none flex-col items-center gap-0.5 px-1.5 pt-1.5 pb-2"
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  const chord = e.shiftKey || held.current.size > 0
                  held.current.add(e.pointerId)
                  dispatch({ type: 'enter', drum, chord })
                }}
                onClick={(e) => e.detail === 0 && dispatch({ type: 'enter', drum, chord: e.shiftKey })}
              >
                <DrumIcon instrument={drum} />
                <span className="text-2xs leading-tight whitespace-nowrap">{SHORT[drum] ?? KIT[drum].label}</span>
              </Toggle>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function BeatTools({ state, dispatch }: Props) {
  const beat = cursorBeat(state)
  const hands = hasHands(state)
  return (
    <Row label="Beat">
      {STICKINGS.map((sticking) => (
        <Toggle key={sticking} className={tool} disabled={!hands} pressed={beat?.sticking === sticking} onClick={() => dispatch({ type: 'sticking', sticking })}>
          {sticking}
        </Toggle>
      ))}
      {GRACES.map(({ grace, name }) => (
        <Toggle key={grace} className={tool} disabled={!hands} pressed={beat?.grace === grace} onClick={() => dispatch({ type: 'grace', grace })}>
          {name}
        </Toggle>
      ))}
      <Toggle className={tool} disabled={!hands} pressed={!!beat?.tremolo} onClick={() => dispatch({ type: 'buzz' })}>
        Buzz
      </Toggle>
    </Row>
  )
}

function MoveTools({ state, dispatch }: Props) {
  return (
    <Row label="Move">
      <Button className={clsx(tool, 'min-w-16 text-lg')} aria-label="Previous beat" title="Previous beat" onClick={() => dispatch({ type: 'prev' })}>
        ◀
      </Button>
      <Button variant="primary" className={clsx(tool, 'min-w-16 text-lg font-semibold')} onClick={() => dispatch({ type: 'next' })}>
        Next ▶
      </Button>
      <Button className={tool} onClick={() => dispatch({ type: 'insertBefore' })}>
        Insert before
      </Button>
      <Button variant="danger" className={tool} disabled={!cursorBeat(state)} onClick={() => dispatch({ type: 'delete' })}>
        Delete beat
      </Button>
      {canSwitchVoice(state) && (
        <Button className={tool} onClick={() => dispatch({ type: 'switchVoice' })}>
          Switch to {state.cursor.voice === 0 ? 'feet voice' : 'hands voice'}
        </Button>
      )}
    </Row>
  )
}

function BarTools({ state, dispatch }: Props) {
  const bar = state.ex.measures[state.cursor.measure]
  return (
    <Row label={`Bar ${state.cursor.measure + 1}`}>
      <Button className={tool} onClick={() => dispatch({ type: 'duplicateBar' })}>
        Duplicate
      </Button>
      <Button className={tool} onClick={() => dispatch({ type: 'emptyBar' })}>
        + Empty bar
      </Button>
      <Toggle className={tool} pressed={!!bar.repeatStart} onClick={() => dispatch({ type: 'repeatStart' })}>
        |: Repeat start
      </Toggle>
      <Toggle className={tool} pressed={!!bar.repeatEnd} onClick={() => dispatch({ type: 'repeatEnd' })}>
        :| Repeat end
      </Toggle>
      <Button className={tool} onClick={() => dispatch({ type: 'clearBar' })}>
        Clear bar
      </Button>
      <Button variant="danger" className={tool} onClick={() => dispatch({ type: 'deleteBar' })}>
        Delete bar
      </Button>
    </Row>
  )
}

/** The hideable controls below the sheet. Grows to its content and scrolls when the sheet is at its minimum. */
export function Dock(props: Props) {
  return (
    <div className="flex min-h-0 shrink flex-col overflow-y-auto overscroll-contain page-pb">
      <div className="flex flex-col gap-2">
        <NoteButtons {...props} />
        <BeatTools {...props} />
        <MoveTools {...props} />
        <BarTools {...props} />
      </div>
    </div>
  )
}
