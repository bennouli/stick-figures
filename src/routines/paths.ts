/** The addresses of the Routines tab. */
export const CATALOG_PATH = '/routines'
/** A routine's read view. */
export const routinePath = (id: string) => `${CATALOG_PATH}/${id}`
/** A routine's edit state. */
export const editPath = (id: string) => `${routinePath(id)}/edit`
/** Practising a routine. The address names only the routine: where practice is in it is not part of it. */
export const practisePath = (id: string) => `${routinePath(id)}/practise`
