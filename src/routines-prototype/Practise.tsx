// PROTOTYPE for the wayfinder ticket "Practising a routine". Throwaway: lives on branch prototype/practising-a-routine only.
// Layouts of practising, switchable via ?variant= (D from round two, a mix of B and C; A, B, C from round one) on /routines?routine=<id>&practise=1, plus two behaviours
// to try in the floating bar: what the metronome does on a move (&move=run|stop) and when a changed tempo is kept
// (&keep=now|move|end). The item being practised is &item=<n>, so leaving the tab and coming back resumes.
import { clsx } from 'clsx'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useMetronomeContext } from '../audio/MetronomeContext'
import { clampBpm } from '../audio/metronome'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import type { Api, Item, Routine } from './shared'
import { ItemScore, PAGE_W, RoutineSheet } from './Sheet'

const VARIANTS = { D: 'One exercise, list that closes', A: 'Whole sheet, current marked', B: 'One exercise at a time', C: 'Exercise beside the list' }
const MOVE = { run: 'keeps running', stop: 'stops' }
const KEEP = { now: 'saved at once', move: 'asked when moving on', end: 'asked at the end' }
type Variant = keyof typeof VARIANTS
type Keep = keyof typeof KEEP

/** Tempos changed while practising and not yet kept or dropped. Outside React so they survive leaving the tab. */
let pending: { routine: string; tempos: Record<string, number> } = { routine: '', tempos: {} }

interface Props {
  api: Api
  all: Exercise[]
  routine: Routine
  onDone: () => void
}

/** What every layout gets: where we are, how to move, and the tempo being practised at. */
interface View {
  routine: Routine
  /** The routine with the tempos being practised at, for drawing. */
  shown: Routine
  all: Exercise[]
  index: number
  item: Item
  exercise?: Exercise
  tempo: number
  /** The item tempo as stored, when it differs from the one being practised at. */
  was?: number
  go: (index: number) => void
  nudge: (delta: number) => void
  done: () => void
}

export function Practise({ api, all, routine, onDone }: Props) {
  const [params, setParams] = useSearchParams()
  const m = useMetronomeContext()
  const variant = (params.get('variant') ?? 'D') in VARIANTS ? ((params.get('variant') ?? 'D') as Variant) : 'D'
  const move = params.get('move') === 'stop' ? 'stop' : 'run'
  const keep = ((params.get('keep') ?? 'now') in KEEP ? params.get('keep') ?? 'now' : 'now') as Keep
  const set = (key: string, value: string) =>
    setParams((p) => {
      p.set(key, value)
      return p
    }, { replace: true })

  const last = routine.items.length - 1
  const index = Math.min(last, Math.max(0, Number(params.get('item') ?? 1) - 1))
  const item = routine.items[index]
  const exercise = all.find((e) => e.id === item.exerciseId)

  const [tempos, setTempos] = useState(() => (pending.routine === routine.id ? pending.tempos : {}))
  useEffect(() => {
    pending = { routine: routine.id, tempos }
  }, [routine.id, tempos])
  const tempoOf = (i: Item) => tempos[i.id] ?? i.tempo
  const changed = routine.items.filter((i) => tempoOf(i) !== i.tempo)
  const drop = (id: string) => setTempos((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== id)))

  /** Points the metronome at an item: its tempo and its exercise's beats per bar. */
  const aim = (i: Item) => {
    m.setBpm(tempoOf(i))
    const ex = all.find((e) => e.id === i.exerciseId)
    if (ex) m.setBeats(ex.timeSignature.beats)
  }
  // On entering (and on coming back to the tab) the metronome takes the current item's tempo. It does not start.
  const entered = useRef(false)
  useEffect(() => {
    if (entered.current) return
    entered.current = true
    aim(item)
  })

  const [askMove, setAskMove] = useState<number>()
  const [askEnd, setAskEnd] = useState<Record<string, boolean>>()

  const jump = (to: number) => {
    if (move === 'stop' && m.running) m.toggle()
    aim(routine.items[to])
    set('item', String(to + 1))
  }
  const go = (to: number) => {
    if (to < 0 || to > last || to === index) return
    if (keep === 'move' && tempoOf(item) !== item.tempo) setAskMove(to)
    else jump(to)
  }
  const leave = () => {
    if (m.running) m.toggle()
    pending = { routine: '', tempos: {} }
    onDone()
  }
  const done = () => {
    if (keep === 'move' && tempoOf(item) !== item.tempo) setAskMove(-1)
    else if (keep === 'end' && changed.length > 0) setAskEnd(Object.fromEntries(changed.map((i) => [i.id, true])))
    else leave()
  }
  const nudge = (delta: number) => {
    const tempo = clampBpm(tempoOf(item) + delta)
    m.setBpm(tempo)
    if (keep === 'now') api.setTempo(routine.id, item.id, tempo)
    else setTempos((t) => ({ ...t, [item.id]: tempo }))
  }
  /** Answers "keep this tempo?" for the item being left, then goes where the user was heading. */
  const answer = (kept: boolean) => {
    if (kept) api.setTempo(routine.id, item.id, tempoOf(item))
    drop(item.id)
    const to = askMove ?? -1
    setAskMove(undefined)
    if (to === -1) leave()
    else jump(to)
  }

  const view: View = {
    routine,
    shown: { ...routine, items: routine.items.map((i) => ({ ...i, tempo: tempoOf(i) })) },
    all,
    index,
    item,
    exercise,
    tempo: tempoOf(item),
    was: tempoOf(item) !== item.tempo ? item.tempo : undefined,
    go,
    nudge,
    done,
  }

  // Practising covers the whole screen: no app header, tabs or footer.
  return (
    <div className="fixed inset-0 z-30 flex flex-col gap-4 bg-bg page-pad page-pt pb-16">
      {variant === 'D' && <WithList {...view} listOpen={params.get('list') !== '0'} onList={(open) => set('list', open ? '1' : '0')} />}
      {variant === 'A' && <WholeSheet {...view} />}
      {variant === 'B' && <OneAtATime {...view} />}
      {variant === 'C' && <BesideTheList {...view} />}

      <Modal open={askMove !== undefined} onClose={() => setAskMove(undefined)} title={`Keep ${tempoOf(item)} for next time?`} role="alertdialog">
        <p className="text-fg-muted">
          {index + 1}. {exercise?.title} was at {item.tempo} in this routine.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="raised" className="px-4 py-3" onClick={() => answer(false)}>
            Back to {item.tempo}
          </Button>
          <Button variant="primary" className="px-4 py-3 font-semibold" onClick={() => answer(true)}>
            Keep {tempoOf(item)}
          </Button>
        </div>
      </Modal>

      <Modal open={askEnd !== undefined} onClose={() => setAskEnd(undefined)} title="Keep these tempos for next time?" role="alertdialog">
        <ul className="flex flex-col gap-1">
          {changed.map((i) => (
            <li key={i.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-surface-raised px-3">
                <input type="checkbox" className="size-5" checked={askEnd?.[i.id] ?? false} onChange={(e) => setAskEnd((a) => ({ ...a, [i.id]: e.target.checked }))} />
                <span className="min-w-0 flex-1 truncate">
                  {routine.items.indexOf(i) + 1}. {all.find((e) => e.id === i.exerciseId)?.title}
                </span>
                <span className="tabular-nums text-fg-muted">
                  {i.tempo} → <b className="text-fg">{tempoOf(i)}</b>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="raised" className="px-4 py-3" onClick={leave}>
            Keep none
          </Button>
          <Button
            variant="primary"
            className="px-4 py-3 font-semibold"
            onClick={() => {
              for (const i of changed) if (askEnd?.[i.id]) api.setTempo(routine.id, i.id, tempoOf(i))
              leave()
            }}
          >
            Keep ticked
          </Button>
        </div>
      </Modal>

      <PrototypeBar
        variant={variant}
        move={move}
        keep={keep}
        set={(key, value) => {
          // Trying another way of keeping tempos starts clean: unkept changes go and the click returns to the stored tempo.
          if (key === 'keep') {
            setTempos({})
            m.setBpm(item.tempo)
          }
          set(key, value)
        }}
      />
    </div>
  )
}

/** Start and stop, the tempo with its steps, and the beat lights. */
function Transport({ tempo, was, nudge, big }: Pick<View, 'tempo' | 'was' | 'nudge'> & { big?: boolean }) {
  const m = useMetronomeContext()
  const step = clsx('min-w-13 px-3 font-semibold', big ? 'h-16 text-xl' : 'h-13 text-lg')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={m.running ? 'danger-solid' : 'primary'} className={clsx('min-w-24 px-3 font-semibold', big ? 'h-16 text-xl' : 'h-13 text-lg')} onClick={m.toggle}>
        {m.running ? 'Stop' : 'Click'}
      </Button>
      <IconButton label="5 BPM slower" className={step} onClick={() => nudge(-5)}>
        −5
      </IconButton>
      <IconButton label="1 BPM slower" className={step} onClick={() => nudge(-1)}>
        −
      </IconButton>
      <span className="min-w-20 text-center leading-none">
        <span className={clsx('font-bold tabular-nums', big ? 'text-5xl' : 'text-3xl')}>{tempo}</span>
        <small className="block text-xs text-fg-muted">{was === undefined ? 'BPM' : `was ${was}`}</small>
      </span>
      <IconButton label="1 BPM faster" className={step} onClick={() => nudge(1)}>
        +
      </IconButton>
      <IconButton label="5 BPM faster" className={step} onClick={() => nudge(5)}>
        +5
      </IconButton>
      <span className="ml-2 flex gap-1.5" aria-hidden>
        {m.settings.accents.map((_, i) => (
          <i key={i} className={clsx('size-3.5 rounded-full', m.position?.beat === i ? 'bg-accent' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}

const titleOf = (v: View, i = v.index) => `${i + 1}. ${v.all.find((e) => e.id === v.routine.items[i].exerciseId)?.title ?? 'Missing exercise'}`
const isLast = (v: View) => v.index === v.routine.items.length - 1

function Top({ v, children }: { v: View; children?: ReactNode }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2">
      <Button className="px-4 py-3" onClick={v.done}>
        ✕ Stop practising
      </Button>
      <h2 className="min-w-0 flex-1 truncate px-2 text-xl font-bold">
        {v.routine.name || 'Untitled'}
        <span className="ml-3 font-normal text-fg-muted">
          {v.index + 1} of {v.routine.items.length}
        </span>
      </h2>
      {children}
    </header>
  )
}

/** A: the routine sheet as in the read view, the current exercise marked. Tap any exercise to go to it. */
function WholeSheet(v: View) {
  const paper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = paper.current?.querySelector(`[data-item="${v.item.id}"]`)
    const room = paper.current?.parentElement?.clientHeight ?? 0
    // An exercise taller than the screen starts at the top; a shorter one sits in the middle.
    row?.scrollIntoView({ block: row.clientHeight > room ? 'start' : 'center', behavior: 'smooth' })
  }, [v.item.id])
  return (
    <>
      <Top v={v} />
      <div className="min-h-0 flex-1 overflow-auto">
        <div ref={paper} className="mx-auto overflow-hidden rounded-lg" style={{ width: PAGE_W }}>
          <RoutineSheet routine={v.shown} all={v.all} current={v.item.id} onPick={v.go} />
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-2xl bg-surface p-3">
        <Button variant="raised" className="h-13 px-5 text-lg font-semibold" disabled={v.index === 0} onClick={() => v.go(v.index - 1)}>
          ← Previous
        </Button>
        <Transport {...v} />
        <Button variant="raised" className="h-13 px-5 text-lg font-semibold" onClick={() => (isLast(v) ? v.done() : v.go(v.index + 1))}>
          {isLast(v) ? 'Finish' : 'Next →'}
        </Button>
      </footer>
    </>
  )
}

/** B: nothing but the current exercise, as large as it goes. Big arrows at the sides. */
function OneAtATime(v: View) {
  const side = 'w-20 shrink-0 self-stretch rounded-2xl text-4xl'
  return (
    <>
      <Top v={v} />
      <div className="flex min-h-0 flex-1 gap-3">
        <Button className={side} aria-label="Previous exercise" disabled={v.index === 0} onClick={() => v.go(v.index - 1)}>
          ‹
        </Button>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
            <h3 className="text-3xl font-bold">{titleOf(v)}</h3>
            {v.item.note && <p className="rounded-2xl bg-surface px-4 py-3 text-lg">{v.item.note}</p>}
            <div className="flex-1 rounded-lg bg-paper p-4 text-paper-fg">{v.exercise && <ItemScore exercise={v.exercise} tempo={v.tempo} scale={1.5} />}</div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <Transport {...v} big />
            <p className="text-fg-muted">
              {isLast(v) ? 'Last exercise' : `Next: ${titleOf(v, v.index + 1)} at ${v.shown.items[v.index + 1].tempo}`}
            </p>
          </div>
        </div>
        <Button className={clsx(side, isLast(v) && 'text-lg font-semibold')} aria-label={isLast(v) ? 'Finish' : 'Next exercise'} onClick={() => (isLast(v) ? v.done() : v.go(v.index + 1))}>
          {isLast(v) ? 'Finish' : '›'}
        </Button>
      </div>
    </>
  )
}

/** C: the current exercise on paper beside the routine as a list, which shows where you are and jumps anywhere. */
function BesideTheList(v: View) {
  return (
    <>
      <Top v={v} />
      <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-paper p-5 text-paper-fg">
            <p className="text-2xl font-bold">{titleOf(v)}</p>
            {v.item.note && <p className="mt-1 text-paper-fg-muted italic">{v.item.note}</p>}
            {v.exercise && <ItemScore exercise={v.exercise} tempo={v.tempo} scale={1.4} />}
          </div>
          <Transport {...v} />
        </div>
        <div className="flex w-80 shrink-0 flex-col gap-2 stacked:w-auto">
          <ol className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
            {v.shown.items.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={i === v.index ? 'step' : undefined}
                  onClick={() => v.go(i)}
                  className={clsx(
                    'flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-2 text-left',
                    i === v.index ? 'bg-accent-selected font-semibold outline-2 outline-accent-ring' : 'bg-surface',
                    i < v.index && 'text-fg-muted',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{titleOf(v, i)}</span>
                  <span className="tabular-nums">{item.tempo}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button variant="raised" className="h-14 flex-1 text-lg font-semibold" disabled={v.index === 0} onClick={() => v.go(v.index - 1)}>
              ← Previous
            </Button>
            <Button variant="primary" className="h-14 flex-1 text-lg font-semibold" onClick={() => (isLast(v) ? v.done() : v.go(v.index + 1))}>
              {isLast(v) ? 'Finish' : 'Next →'}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  )
}

/**
 * D (round two): B and C mixed. The current exercise large, as in B; C's list beside it, which a button in the top bar
 * closes and opens. Previous, the metronome and Next stay in one row under the paper, so they don't move when the list does.
 */
function WithList(v: View & { listOpen: boolean; onList: (open: boolean) => void }) {
  const current = useRef<HTMLLIElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' })
  }, [v.index, v.listOpen])
  const move = 'h-16 px-6 text-xl font-semibold'
  // alphaTab draws the staff some way in from the edge of its drawing. The title and note are indented by as much,
  // measured from the staff lines (the widest thin rects) once the notation is drawn.
  const paper = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const measure = () => {
      if (!paper.current || !heading.current) return
      const lines = [...paper.current.querySelectorAll('svg rect')].map((r) => r.getBoundingClientRect()).filter((r) => r.width > 50 && r.height < 3)
      if (lines.length === 0) return
      setInset(Math.max(0, Math.round(Math.min(...lines.map((r) => r.left)) - heading.current.getBoundingClientRect().left)))
    }
    const observer = new MutationObserver(measure)
    observer.observe(paper.current!, { childList: true, subtree: true })
    measure()
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <Top v={v}>
        <Button aria-pressed={v.listOpen} className={clsx('flex items-center gap-2 px-4 py-3', v.listOpen && 'bg-accent-selected')} onClick={() => v.onList(!v.listOpen)}>
          <ListIcon />
          {v.listOpen ? 'Hide list' : 'Show list'}
        </Button>
      </Top>
      <div className="flex min-h-0 flex-1 gap-4 stacked:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {/* The title and the note are on the paper, as on the routine sheet. */}
          {/* The title and the note are on the paper, as on the routine sheet, and start where the staff starts. */}
          <div ref={paper} className="min-h-0 flex-1 overflow-auto rounded-lg bg-paper p-5 text-paper-fg">
            <div ref={heading} style={{ paddingLeft: inset }}>
              <h3 className="text-3xl font-bold">{titleOf(v)}</h3>
              {v.item.note && <p className="mt-1 text-lg text-paper-fg-muted italic">{v.item.note}</p>}
            </div>
            {v.exercise && <ItemScore exercise={v.exercise} tempo={v.tempo} scale={v.listOpen ? 1.4 : 1.5} />}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <Button className={move} aria-label="Previous exercise" disabled={v.index === 0} onClick={() => v.go(v.index - 1)}>
              ←
            </Button>
            <Transport {...v} big />
            <div className="flex items-center gap-4">
              {!v.listOpen && !isLast(v) && (
                <p className="max-w-56 text-right text-sm text-fg-muted">
                  Next: {titleOf(v, v.index + 1)} at {v.shown.items[v.index + 1].tempo}
                </p>
              )}
              <Button variant="primary" className={move} onClick={() => (isLast(v) ? v.done() : v.go(v.index + 1))}>
                {isLast(v) ? 'Finish' : 'Next →'}
              </Button>
            </div>
          </div>
        </div>
        {v.listOpen && (
          <ol className="flex w-72 shrink-0 flex-col gap-1.5 overflow-y-auto stacked:max-h-48 stacked:w-auto">
            {v.shown.items.map((item, i) => (
              <li key={item.id} ref={i === v.index ? current : undefined}>
                <button
                  type="button"
                  aria-current={i === v.index ? 'step' : undefined}
                  onClick={() => v.go(i)}
                  className={clsx(
                    'flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-2 text-left',
                    i === v.index ? 'bg-accent-selected font-semibold outline-2 -outline-offset-2 outline-accent-ring' : 'bg-surface',
                    i < v.index && 'text-fg-muted',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{titleOf(v, i)}</span>
                  <span className="tabular-nums">{item.tempo}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  )
}

interface BarProps {
  variant: Variant
  move: string
  keep: string
  set: (key: string, value: string) => void
}

/** Not part of the design: switches the layout and the two behaviours under test. Arrow keys switch the layout too. */
function PrototypeBar({ variant, move, keep, set }: BarProps) {
  const keys = Object.keys(VARIANTS) as Variant[]
  const cycle = (by: number) => set('variant', keys[(keys.indexOf(variant) + by + keys.length) % keys.length])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'ArrowLeft') cycle(-1)
      if (e.key === 'ArrowRight') cycle(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const select = 'min-h-9 rounded-lg bg-bg px-2 text-fg'
  return (
    <div className="fixed bottom-2 left-1/2 z-40 flex w-max max-w-full -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-fg px-3 py-1 text-sm whitespace-nowrap text-bg shadow-lg">
      <b>PROTOTYPE</b>
      <button type="button" aria-label="Previous layout" className="size-9 cursor-pointer text-xl" onClick={() => cycle(-1)}>
        ←
      </button>
      <span className="min-w-52 text-center font-semibold">
        {variant} ({VARIANTS[variant]})
      </span>
      <button type="button" aria-label="Next layout" className="size-9 cursor-pointer text-xl" onClick={() => cycle(1)}>
        →
      </button>
      <label className="flex items-center gap-1.5">
        On a move the click
        <select className={select} value={move} onChange={(e) => set('move', e.target.value)}>
          {Object.entries(MOVE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        A changed tempo is
        <select className={select} value={keep} onChange={(e) => set('keep', e.target.value)}>
          {Object.entries(KEEP).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
