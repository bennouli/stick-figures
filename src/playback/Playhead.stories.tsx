import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { LazyScore } from '../components/LazyScore'
import { defaultExercises } from '../exercise/defaults'
import { type Exercise, TPQ } from '../exercise/model'
import { Playhead } from './Playhead'
import { timeline } from './timeline'

const groove = defaultExercises.find(({ id }) => id === 'ghost-groove')!
/** The groove three times, so that it takes more than one line on a narrow screen. */
const exercise: Exercise = { ...groove, measures: Array.from({ length: 3 }, () => ({ voices: groove.measures[0].voices })) }
const { bars } = timeline(exercise)

/** Notation in which playback stands still at a beat. The playhead is drawn by the score, which knows where its bars are. */
function Standing({ measure, beat }: { measure: number; beat: number }) {
  const [drawn, setDrawn] = useState(false)
  const [position] = useState(() => () => ({ bar: bars[measure], measure, tickInBar: beat * TPQ, next: bars[measure + 1], countsIn: false }))
  return (
    <div aria-busy={!drawn} className="w-56 sm:w-160">
      <LazyScore exercise={exercise} playback={{ state: 'playing', position }} onDrawn={() => setDrawn(true)} />
    </div>
  )
}

const meta = {
  title: 'Playback/Playhead',
  component: Playhead,
  render: () => <Standing measure={0} beat={1} />,
  // The score gives them, see `Standing`.
  args: { score: undefined as never, position: () => null },
} satisfies Meta<typeof Playhead>

export default meta
type Story = StoryObj<typeof meta>

export const OnABeat: Story = {}

/** After the last beat it goes on to the first one of the next bar, or to the end of the line. */
export const BetweenTwoBeats: Story = { render: () => <Standing measure={1} beat={3.75} /> }
