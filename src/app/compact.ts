import { useEffect, useState } from 'react'

/**
 * Below this width a game fills one screen and its panel becomes the Options sheet (D-59), on the play
 * page and the online page alike. layout.css uses the same width.
 */
export const COMPACT = '(max-width: 999.98px)'

/** matchMedia is missing in some environments (and in jsdom), whatever the DOM types say. */
export function matches(query: string): boolean {
  try {
    return window.matchMedia(query).matches
  } catch {
    return false
  }
}

/** Whether the page is laid out for a phone. */
export function useCompact(): boolean {
  const [compact, setCompact] = useState(() => matches(COMPACT))
  useEffect(() => {
    let list: MediaQueryList
    try {
      list = window.matchMedia(COMPACT)
    } catch {
      return
    }
    const update = (): void => {
      setCompact(list.matches)
    }
    list.addEventListener('change', update)
    return () => {
      list.removeEventListener('change', update)
    }
  }, [])
  return compact
}
