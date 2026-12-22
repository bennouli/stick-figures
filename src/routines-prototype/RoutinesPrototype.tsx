// PROTOTYPE route for the wayfinder ticket "Building a routine", round two.
// /routines is a catalog of routines drawn as sheet thumbnails. Opening one shows it in variant D or E,
// switchable via ?variant=D|E. Routines live in memory and reset on reload.
// Round one (variants A, B, C: list and detail, library beside routine, strips) was rejected; see the branch history.
import { useSearchParams } from 'react-router'
import type { ExerciseStore } from '../exercise/store'
import { Catalog } from './Catalog'
import { PrototypeSwitcher } from './PrototypeSwitcher'
import { useProtoRoutines } from './shared'
import { VariantD } from './VariantD'
import { VariantE } from './VariantE'

const VARIANTS = { D: 'Edit on the sheet', E: 'List beside the sheet' }

export function RoutinesPrototype({ store }: { store: ExerciseStore }) {
  const [params, setParams] = useSearchParams()
  const api = useProtoRoutines()
  const asked = params.get('variant') ?? 'D'
  const variant = asked in VARIANTS ? asked : 'D'
  const builtIn = store.builtIn
  const own = store.own.map((o) => o.exercise)
  const routine = api.routines.find((r) => r.id === params.get('routine'))
  const open = (id?: string) => setParams(id ? { variant, routine: id } : { variant })
  const props = { api, builtIn, own }
  return (
    <>
      {!routine && <Catalog api={api} all={[...builtIn, ...own]} onOpen={open} />}
      {routine && variant === 'D' && <VariantD {...props} routine={routine} onBack={() => open()} />}
      {routine && variant === 'E' && <VariantE {...props} routine={routine} onBack={() => open()} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </>
  )
}
