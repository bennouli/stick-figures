import { cn } from 'cn'
import { XIcon } from 'lucide-react'
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog'
import type { Instrument } from '@/exercise/model'
import { CheckDrums } from './importing/CheckDrums'
import { ChooseFiles } from './importing/ChooseFiles'
import { ChooseProgram } from './importing/ChooseProgram'
import { ChooseSound } from './importing/ChooseSound'
import { idOf } from './importing/idOf'
import { Imported } from './importing/Imported'
import {
  backToPrograms,
  cancelImport,
  finishImport,
  type Importing,
  importFiles,
  importing,
  importProgram,
  type Matching,
  renameImport,
  setSoundOf,
  subscribeToImporting,
  watchImporting,
} from './importing/importing'
import { Problem, Scrolled, Step, type StepFocus } from './importing/Step'
import { Making, Reading } from './importing/Underway'
import { useHearing } from './importing/useHearing'
import { SoundSetList } from './SoundSetList'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What has the focus after it was closed. */
  finalFocus?: RefObject<HTMLElement | null>
}

/**
 * The sound sets of this device, the built-in one first (rule I1), and the import of more. The one that is chosen here
 * is used from the next Play on. An import goes on when the dialog is closed, and is where it was when it is opened again.
 */
export function SoundsDialog({ open, onOpenChange, finalFocus }: Props) {
  const state = useSyncExternalStore(subscribeToImporting, importing)
  /** The drum that is given another sound. */
  const [picking, setPicking] = useState<Instrument>()

  const close = () => {
    setPicking(undefined)
    // How the last import ended has been seen.
    if (state.step === 'done' || state.step === 'failed') cancelImport()
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, { reason, cancel }) => {
        if (next) return onOpenChange(true)
        // Escape goes back one step where there is one.
        if (reason !== 'escape-key' || !picking) return close()
        cancel()
        setPicking(undefined)
      }}
    >
      <DialogContent
        finalFocus={finalFocus}
        showCloseButton={false}
        className={cn('flex flex-col sm:max-w-md', state.step === 'drums' && !picking && 'lg:max-w-3xl')}
        style={{ maxHeight: 'calc(100% - 2rem)' }}
      >
        <Steps state={state} picking={state.step === 'drums' ? picking : undefined} onPick={setPicking} />
        {/* At the end, so that it is not the first to have the focus. */}
        <DialogClose render={<Button variant="ghost" size="icon" className="absolute top-1 right-1 size-11" />}>
          <XIcon aria-hidden />
          <span className="sr-only">Close</span>
        </DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function Steps({ state, picking, onPick }: { state: Importing; picking?: Instrument; onPick: (drum: Instrument | undefined) => void }) {
  const focus: StepFocus = useRef(null)
  useEffect(watchImporting, [])

  // How an import ended is shown above the list, which is the same step again.
  const step = picking ?? state.step
  const last = useRef({ step, picking })
  useEffect(() => {
    const before = last.current
    last.current = { step, picking }
    // When the dialog opens it sees to the focus itself.
    if (before.step === step) return
    const from = state.step === 'drums' && !picking && before.picking
    const target = from ? document.getElementById(idOf(from)) : focus.current
    target?.focus()
  }, [step, picking, state.step])

  switch (state.step) {
    case 'reading':
      return <Reading name={state.name} focus={focus} onCancel={cancelImport} />
    case 'program':
      return <ChooseProgram among={state.among} problem={state.problem} focus={focus} onChoose={(program) => void importProgram(program)} onCancel={cancelImport} />
    case 'drums':
      return <Drums matching={state.matching} problem={state.problem} picking={picking} onPick={onPick} focus={focus} />
    case 'making':
      return <Making name={state.matching.name} takes={state.takes} focus={focus} onCancel={cancelImport} />
    default: {
      const hasEnded = state.step !== 'none'
      return (
        <Step title="Sounds" description="What the drums are played with, from the next Play on." focus={hasEnded ? undefined : focus}>
          <Scrolled>
            <div className="flex flex-col gap-4">
              {state.step === 'failed' && <Problem focus={focus}>{state.problem}</Problem>}
              {state.step === 'done' && <Imported {...state} focus={focus} />}
              <SoundSetList />
              <ChooseFiles onChoose={(files) => void importFiles(files)} />
            </div>
          </Scrolled>
        </Step>
      )
    }
  }
}

interface DrumsProps {
  matching: Matching
  problem?: string
  picking?: Instrument
  onPick: (drum: Instrument | undefined) => void
  focus: StepFocus
}

/** The drums of a library, and the sounds for one of them. Both know which sounds were tried and cannot be read. */
function Drums({ matching, problem, picking, onPick, focus }: DrumsProps) {
  const hearing = useHearing(matching.library)
  if (picking) {
    return <ChooseSound drum={picking} matching={matching} hearing={hearing} focus={focus} onChoose={(sound) => setSoundOf(picking, sound)} onDone={() => onPick(undefined)} />
  }
  return (
    <CheckDrums
      matching={matching}
      problem={problem}
      hearing={hearing}
      focus={focus}
      onRename={renameImport}
      onPick={onPick}
      onBack={matching.among && backToPrograms}
      onCancel={cancelImport}
      onFinish={() => void finishImport()}
    />
  )
}
