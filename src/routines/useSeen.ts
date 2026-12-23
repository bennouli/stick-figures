import { type RefObject, useEffect, useState } from 'react'

/** Whether the browser can tell what is in view. Every browser the app runs in can. */
export const canTellWhatIsSeen = () => typeof IntersectionObserver !== 'undefined'

/**
 * Whether the element has been in view yet: on screen and not scrolled out of sight. It stays true once
 * it was. Where the browser cannot tell, everything counts as seen.
 */
export function useSeen(element: RefObject<Element | null>) {
  const [seen, setSeen] = useState(() => !canTellWhatIsSeen())
  useEffect(() => {
    if (seen) return
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setSeen(true))
    observer.observe(element.current!)
    return () => observer.disconnect()
  }, [seen, element])
  return seen
}
