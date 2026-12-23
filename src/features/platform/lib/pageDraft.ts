// The unpublished page, kept in this browser. It belongs to the published version it was started from.
import type { LandingContent } from '@/components/landing/content'

const KEY = 'byk-landing-draft'

/**
 * The page that was kept, when it was started from this published version. `other` means that there is one from another
 * version.
 */
export function readDraft(base: string | null): { page?: unknown; other: boolean } {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (kept?.c) return kept.base === base ? { page: kept.c, other: false } : { other: true }
  } catch {
    // a browser without storage, or a draft that cannot be read
  }
  return { other: false }
}

/** Keeps the page, or with null forgets the one that was kept. */
export function keepDraft(base: string | null, page: LandingContent | null) {
  try {
    if (page) localStorage.setItem(KEY, JSON.stringify({ base, c: page }))
    else localStorage.removeItem(KEY)
  } catch {
    // a browser without storage: the page is only on the screen
  }
}
