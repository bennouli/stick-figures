import { screen } from '@testing-library/react'

// What the tests look for on the screens of the Routines tab.

/** The paper: the routine sheet, or while practising the page with the exercise being practised. */
export const paper = () => screen.getByRole('article')
/** The top bar's line while practising: the routine's name and where practice is in it. */
export const place = () => screen.getByRole('heading', { level: 1 }).textContent
/** The sidebar with the list of items, in edit state and while practising, if it is there. */
export const sidebar = () => screen.queryByRole('complementary', { name: 'Exercise list' })
/** Whether the sidebar stands beside the paper or floats over it. */
export const placement = () => sidebar()?.getAttribute('data-placement')
/** The list of a routine's items in edit state. */
export const itemList = () => screen.getByRole('list', { name: 'Exercises in this routine' })
