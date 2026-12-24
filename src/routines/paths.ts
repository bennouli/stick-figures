/** The addresses of the Routines tab. This is the one place that spells them. */
export const CATALOG_PATH = '/routines'
/** A routine's read view. */
export const routinePath = (id: string) => `${CATALOG_PATH}/${id}`
/** A routine's edit state. */
export const editPath = (id: string) => `${routinePath(id)}/edit`
/** Practising a routine. The address names only the routine: where practice is in it is not part of it. */
export const practisePath = (id: string) => `${routinePath(id)}/practise`

/** The pattern of every address at which the routine `:id` is open: its read view, its edit state and practising it. */
export const OPEN_ROUTINE_ROUTE: string = `${routinePath(':id')}/*`
/** The pattern of every address of the tab, for the app shell's route. */
export const ROUTINES_ROUTE = `${CATALOG_PATH}/*`
/** An address of the tab as a route pattern inside the tab: `inTab(editPath(':id'))` is `:id/edit`. */
export const inTab = (path: string) => path.slice(CATALOG_PATH.length + 1)
