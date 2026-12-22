import { createContext, useContext } from 'react'

/**
 * How many px at the right of a `SidebarLayout`'s main content its sidebar lies over: the sidebar's width
 * while it floats, 0 while it stands beside the content, is hidden, or there is no sidebar at all.
 */
export const CoveredBySidebar = createContext(0)

/** For what must stay in reach at the right of the main content: how many px there to keep out of. */
export const useCoveredBySidebar = () => useContext(CoveredBySidebar)
