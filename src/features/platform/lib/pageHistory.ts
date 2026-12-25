// The page being edited with its undo and redo steps, and changes to it. No database calls.
import { blankSection, type LandingContent, type SectionType } from '@/components/landing/content'

export const samePage = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export type History = { past: LandingContent[]; now: LandingContent; future: LandingContent[] }
export const startWith = (now: LandingContent): History => ({ past: [], now, future: [] })

/** A change; one that changes nothing is no step. The last 100 steps are kept. */
export function changed(h: History, next: LandingContent): History {
  return samePage(next, h.now) ? h : { past: [...h.past.slice(-99), h.now], now: next, future: [] }
}
export function undone(h: History): History {
  const before = h.past.at(-1)
  return before ? { past: h.past.slice(0, -1), now: before, future: [h.now, ...h.future] } : h
}
export function redone(h: History): History {
  const [after, ...rest] = h.future
  return after ? { past: [...h.past, h.now], now: after, future: rest } : h
}

/** A new section at the end of the page, before the closing call to action. */
export function withSection(page: LandingContent, type: SectionType): { page: LandingContent; id: string } {
  const added = blankSection(type)
  const end = page.sections.findIndex(s => s.type === 'cta')
  const sections = [...page.sections]
  sections.splice(type !== 'cta' && end >= 0 ? end : sections.length, 0, added)
  return { page: { ...page, sections }, id: added.id }
}

type LinkKind = 'login' | 'email' | 'section' | 'web'
export const linkKind = (href: string): LinkKind =>
  href === '/login' ? 'login' : href.startsWith('mailto:') ? 'email' : href.startsWith('#') ? 'section' : 'web'

/** The address of a button for what was chosen. */
export function linkHref(kind: LinkKind, to: { email: string; section: string; web: string }): string {
  if (kind === 'login') return '/login'
  if (kind === 'email') return `mailto:${to.email}?subject=MyLogistics%20demo%20request`
  return kind === 'section' ? `#${to.section}` : to.web.trim()
}
export const webAddress = (text: string) => /^(https?:\/\/|\/)\S+/.test(text.trim())
