import { clsx } from 'clsx'
import { useEffect } from 'react'
import { useMetronomeContext } from '../audio/MetronomeContext'
import type { Exercise } from '../exercise/model'
import type { ListedExercise, StoredExercise } from '../exercise/store'
import { PlaybackSettingsPopover } from '../playback/PlaybackSettingsPopover'
import { PlayButton } from '../playback/PlayButton'
import { usePlayback } from '../playback/usePlayback'
import { useSpaceBar } from '../playback/useSpaceBar'
import { SwapMark } from '../swap/SwapMark'
import { Button } from '../ui/Button'
import { Toggle } from '../ui/Toggle'
import { LazyScore as Score } from './LazyScore'
import { MetronomeBar } from './MetronomeBar'

interface Actions {
  onEdit: (item: StoredExercise) => void
  onEditCopy: (ex: Exercise) => void
  onDelete: (id: string) => void
}

interface Props extends Actions {
  builtIn: Exercise[]
  /** The user's own exercises as the list has them: each says whether its entry carries the mark of a swap. */
  own: ListedExercise[]
  /** The exercise shown; the first one while unset or unknown. */
  selectedId?: string
  onSelect: (id: string) => void
}

export function Exercises({ builtIn, own, selectedId, onSelect, ...actions }: Props) {
  // A swapped exercise with no account's version is listed, and there is nothing of it to look at (rule W2).
  const toLookAt = own.filter(({ swap }) => swap !== 'alone')
  const all = [...builtIn, ...toLookAt.map(({ content }) => content.exercise)]
  const selected = all.find((e) => e.id === selectedId) ?? all[0]
  const m = useMetronomeContext()

  const select = (ex: Exercise) => {
    onSelect(ex.id)
    // Take over the exercise's time signature; keep the user's tempo.
    m.takeBeats(ex.timeSignature.beats)
  }

  /**
   * An entry of the list. One that is `marked` carries the mark of a swap (rule W3). Tapping an entry
   * selects its exercise, to look at it, unless the entry says what else it does.
   */
  const entry = (ex: Exercise, marked = false, onClick = () => select(ex)) => (
    <Toggle key={ex.id} pressed={ex.id === selected?.id} onClick={onClick} className="flex items-center justify-between gap-2 px-4 py-3.5 text-left stacked:whitespace-nowrap">
      {ex.title}
      {marked && (
        <>
          {' '}
          <SwapMark />
        </>
      )}
    </Toggle>
  )

  /**
   * The entry of one of the user's own exercises. Of a swapped one with no account's version there is
   * nothing to look at, so its entry opens it instead, which asks which version to open (rule W11).
   */
  const ownEntry = ({ content, swap }: ListedExercise) => entry(content.exercise, swap !== undefined, swap === 'alone' ? () => actions.onEdit(content) : undefined)

  return (
    <div className="flex h-full gap-6 page-pad stacked:flex-col">
      <nav className="flex w-64 min-w-48 flex-col gap-1.5 overflow-y-auto stacked:w-auto stacked:shrink-0 stacked:flex-row stacked:items-center stacked:overflow-x-auto">
        <ListHeading first>Built-in</ListHeading>
        {builtIn.map((ex) => entry(ex))}
        <ListHeading>Mine</ListHeading>
        {own.length === 0 && (
          <p className="mt-1 text-fg-muted stacked:mt-0 stacked:whitespace-nowrap">Nothing yet – create one in the editor.</p>
        )}
        {own.map(ownEntry)}
      </nav>

      {selected && <ExerciseDetail exercise={selected} ownItem={toLookAt.find(({ id }) => id === selected.id)?.content} {...actions} />}
    </div>
  )
}

function ListHeading({ first, children }: { first?: boolean; children: string }) {
  return (
    <h2 className={clsx('mb-1 text-xs tracking-widest text-fg-muted uppercase stacked:hidden', first ? 'mt-0' : 'mt-4')}>
      {children}
    </h2>
  )
}

interface DetailProps extends Actions {
  exercise: Exercise
  /** Set when the exercise is the user's own, so it can be edited and deleted. */
  ownItem?: StoredExercise
}

function ExerciseDetail({ exercise, ownItem, onEdit, onEditCopy, onDelete }: DetailProps) {
  const m = useMetronomeContext()
  const { start, target } = exercise.tempo

  // While the notation is on the screen, the click has the beats and the bars that are written there (rule P7).
  const { beatAs } = m
  const { beats, unit } = exercise.timeSignature
  useEffect(() => {
    beatAs({ beats, unit })
    return () => beatAs(undefined)
  }, [beatAs, beats, unit])

  // At the user's tempo, which the row below shows, and not at the one the exercise suggests.
  const playback = usePlayback({ exercise, bpm: m.settings.bpm })
  useSpaceBar(playback)

  return (
    <article className="flex min-w-0 flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4 px-6 py-4">
        <div>
          <h2 className="text-2xl font-bold">{exercise.title}</h2>
          {exercise.description && <p className="mt-1 text-fg-muted">{exercise.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="px-4 py-3" onClick={() => m.setBpm(start)}>
            Start tempo {start}
            {target ? ` → goal ${target}` : ''}
          </Button>
          {ownItem ? (
            <>
              <Button className="px-4 py-3" onClick={() => onEdit(ownItem)}>
                Edit
              </Button>
              <Button variant="danger" className="px-4 py-3" onClick={() => onDelete(exercise.id)}>
                Delete
              </Button>
            </>
          ) : (
            <Button className="px-4 py-3" onClick={() => onEditCopy(exercise)}>
              Edit a copy
            </Button>
          )}
        </div>
      </header>
      {/* The page scrolls under the row while it plays, so that Stop stays within reach (rule P13). */}
      <MetronomeBar className={clsx(playback.state !== 'stopped' && 'sticky top-0 z-10 -my-2 bg-bg py-2')}>
        <PlayButton playback={playback} className="h-13 min-w-28 rounded-xl px-3 text-lg font-semibold" />
        <PlaybackSettingsPopover exercise={exercise} className="size-13 rounded-xl" />
      </MetronomeBar>
      <Score exercise={exercise} playback={playback} />
    </article>
  )
}
