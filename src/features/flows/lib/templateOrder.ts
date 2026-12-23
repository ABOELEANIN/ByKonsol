import type { Phase, Step } from '../components/TemplateEditorParts'

export const byPosition = (steps: Step[]) => [...steps].sort((a, b) => (a.position || 0) - (b.position || 0))
const numbered = <T extends { position: number }>(rows: T[]) => rows.map((r, i) => ({ ...r, position: i + 1 }))
export const nextPosition = (rows: { position: number }[]) => Math.max(0, ...rows.map(r => r.position || 0)) + 1

/** The ids with one of them a place up (-1) or down (1); null when it cannot go there */
export function shifted(ids: string[], id: string, by: number): string[] | null {
  const from = ids.indexOf(id)
  const to = from + by
  if (from < 0 || to < 0 || to >= ids.length) return null
  const next = ids.filter(x => x !== id)
  next.splice(to, 0, id)
  return next
}

/** The ids with one of them put before another, or last */
export function putBefore(ids: string[], id: string, before: string | null): string[] {
  const next = ids.filter(x => x !== id)
  const at = before ? next.indexOf(before) : -1
  next.splice(at < 0 ? next.length : at, 0, id)
  return next
}

export const inOrder = (phases: Phase[], ids: string[]) =>
  numbered(ids.flatMap(id => phases.find(p => p.id === id) ?? []))

/** The phases after the steps `ids` stand in this order in one phase; a step that came from another phase leaves it */
export function withSteps(phases: Phase[], phaseId: string, ids: string[]): Phase[] {
  const all = new Map(phases.flatMap(p => p.steps).map(s => [s.id, s]))
  return phases.map(p => {
    if (p.id === phaseId) return { ...p, steps: numbered(ids.flatMap(id => all.get(id) ?? [])) }
    if (!p.steps.some(s => ids.includes(s.id))) return p
    return { ...p, steps: numbered(byPosition(p.steps.filter(s => !ids.includes(s.id)))) }
  })
}
