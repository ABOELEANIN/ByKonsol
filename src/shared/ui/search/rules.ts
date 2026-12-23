// How the portal search orders, groups and completes what it finds. No React.
import { ACTIONS, PAGES, SCOPES, type Hit } from './places'

/** What the server found, and the words it was asked for. */
export interface Answer {
  words: string
  hits: Hit[]
}

/** How well a find fits the words: 0 is not at all. */
export function score(h: Hit, q: string) {
  const t = h.title.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.split(/[\s&/-]+/).some(w => w.startsWith(q))) return 60
  if (t.includes(q)) return 40
  if (
    (h.keys || '')
      .toLowerCase()
      .split(' ')
      .some(w => w.startsWith(q))
  )
    return 25
  if ((h.sub || '').toLowerCase().includes(q)) return 20
  return 0
}

/** The finds to show, the best first. The pages and actions are known here, the rest comes from the server. */
export function findHits(needle: string, answer: Answer, scope: string): Hit[] {
  const types = SCOPES.find(s => s.key === scope)?.types || []
  const inScope = (h: Hit) => !types.length || types.includes(h.type)
  if (!needle) return [...ACTIONS, ...PAGES].filter(inScope).slice(0, 12)
  const rate = (hits: Hit[]) => hits.map(h => ({ h, s: score(h, needle) }))
  const local = rate([...ACTIONS, ...PAGES]).filter(x => x.s > 0)
  // The server also finds by fields that are not shown. Until it has answered the words that are typed now, only those of
  // its earlier finds stay that fit them.
  const current = answer.words === needle
  const server = rate(answer.hits).filter(x => current || x.s > 0)
  return [...server.map(x => ({ ...x, s: x.s + 10 })), ...local]
    .filter(x => inScope(x.h))
    .sort((a, b) => b.s - a.s)
    .map(x => x.h)
    .slice(0, 30)
}

/** The finds by kind, in the order in which the kinds first appear. `first` is the place of the first one in the whole list. */
export function groupHits(hits: Hit[]) {
  const byType = new Map<string, Hit[]>()
  for (const h of hits) byType.set(h.type, [...(byType.get(h.type) || []), h])
  let next = 0
  return Array.from(byType, ([type, items]) => {
    const first = next
    next += items.length
    return { type, items, first }
  })
}

/** The rest of the best title that starts with what was typed. */
export function completionOf(typed: string, hits: Hit[]): string {
  const needle = typed.trim().toLowerCase()
  if (!needle) return ''
  return hits.find(h => h.title.toLowerCase().startsWith(needle))?.title.slice(typed.trimStart().length) || ''
}

/** The last eight searches, the newest first, each once. */
export const withRecent = (recent: string[], term: string) =>
  [term, ...recent.filter(r => r.toLowerCase() !== term.toLowerCase())].slice(0, 8)
