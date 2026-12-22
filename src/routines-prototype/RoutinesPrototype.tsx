// PROTOTYPE route for the wayfinder ticket "Building a routine".
// Three variants of the Routines tab, switchable via ?variant=A|B|C, on /routines. Routines live in memory and reset on reload.
import { useSearchParams } from 'react-router'
import type { ExerciseStore } from '../exercise/store'
import { PrototypeSwitcher } from './PrototypeSwitcher'
import { useProtoRoutines } from './shared'
import { VariantA } from './VariantA'
import { VariantB } from './VariantB'
import { VariantC } from './VariantC'

const VARIANTS = { A: 'List and detail', B: 'Library beside routine', C: 'One page of strips' }

export function RoutinesPrototype({ store }: { store: ExerciseStore }) {
  const [params] = useSearchParams()
  const api = useProtoRoutines()
  const asked = params.get('variant') ?? 'A'
  const variant = asked in VARIANTS ? asked : 'A'
  const props = { api, builtIn: store.builtIn, own: store.own.map((o) => o.exercise) }
  return (
    <>
      {variant === 'A' && <VariantA {...props} />}
      {variant === 'B' && <VariantB {...props} />}
      {variant === 'C' && <VariantC {...props} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </>
  )
}
