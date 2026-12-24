import { useDeferredValue, useState } from 'react'
import { Input } from '@/components/ui/input'

/** So many can be looked through. More are found by searching. */
const FEW = 8
/** So many are drawn at most. A library can have thousands. */
const MOST_SHOWN = 200

/** Looks for things by the words of their names, in any order. A short list has no field for it. */
export function useSearch<T>(things: T[], nameOf: (thing: T) => string, label: string) {
  const [text, setText] = useState('')
  const words = useDeferredValue(text).toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length === 0 ? things : things.filter((thing) => words.every((word) => nameOf(thing).toLowerCase().includes(word)))
  const more = found.length - MOST_SHOWN
  return {
    found: found.slice(0, MOST_SHOWN),
    isSearching: words.length > 0,
    field: things.length > FEW && <Input type="search" aria-label={label} placeholder={label} value={text} onChange={(event) => setText(event.target.value)} className="h-11 shrink-0" />,
    note: (found.length === 0 || more > 0) && (
      <p role="status" className="py-3 text-fg-muted">
        {found.length === 0 ? 'Nothing is called that.' : `${more} more. Search to find them.`}
      </p>
    ),
  }
}
