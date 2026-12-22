import { type Routine, routineName } from './model'

/** The routine sheet's width at full size. A thumbnail is this sheet, shrunk. */
export const SHEET_WIDTH = 760
/** An A4 page's height for a width of one. Only thumbnails are cut to it; the sheet itself has no pages. */
export const A4 = 297 / 210

/** A routine drawn as one music sheet. An empty routine is a blank page with its name. */
export function RoutineSheet({ routine }: { routine: Routine }) {
  return (
    <div className="bg-paper px-10 py-8 text-paper-fg" style={{ width: SHEET_WIDTH, minHeight: SHEET_WIDTH * A4 }}>
      <h2 className="text-center text-3xl font-bold">{routineName(routine)}</h2>
      {routine.items.length === 0 && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
    </div>
  )
}

/** The top of a routine's sheet in the shape of an A4 page. A picture: what it shows is named beside it. */
export function SheetThumbnail({ routine, width }: { routine: Routine; width: number }) {
  return (
    <div className="overflow-hidden rounded-lg bg-paper" style={{ width, height: width * A4 }}>
      <div aria-hidden className="pointer-events-none origin-top-left" style={{ width: SHEET_WIDTH, transform: `scale(${width / SHEET_WIDTH})` }}>
        <RoutineSheet routine={routine} />
      </div>
    </div>
  )
}
