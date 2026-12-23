// The measures of ENGINEERING HEALTH that come from the source code and its checks. They are read when the app is built, on
// the server only: the page passes them on to the Portal Super Admin and to nobody else.
import criteriaFile from '../../../../docs/engineering/criteria.json'
import measurementsFile from '../../../../docs/engineering/measurements.json'
import structure from '../../../../scripts/structure-baseline.json'
import type { Measured } from './health'

type Point = { on: string; value: number }
type Criterion = { id: string; weight: number; status: string }

const POINTS: Record<string, number> = { pass: 1, partial: 0.5 }
/** The same counting as scripts/scorecard.mjs. */
export const scoreOf = (list: Criterion[]) => list.reduce((sum, c) => sum + c.weight * (POINTS[c.status] ?? 0), 0)
const metOf = (list: Criterion[]) => Math.round((100 * list.filter(c => c.status === 'pass').length) / list.length)

/** The last of the points, with the one of an earlier day and the line through all of them. */
export function lastOf(key: string, points: Point[]): Measured {
  const last = points[points.length - 1]
  const before = points.filter(p => p.on < last.on).pop()
  return {
    key,
    value: last.value,
    n: 1,
    measured_at: last.on,
    previous: before?.value ?? null,
    previous_on: before?.on ?? null,
    trend: points.slice(0, -1).map(p => p.value),
  }
}

export function codeMeasures(): Measured[] {
  const { _about, ...history } = measurementsFile
  const { criteria, measuredAt } = criteriaFile
  const now: Record<string, Point> = {
    'score.total': { on: measuredAt, value: scoreOf(criteria) },
    'score.met': { on: measuredAt, value: metOf(criteria) },
    'sec.met': { on: measuredAt, value: metOf(criteria.filter(c => c.id.startsWith('SEC-'))) },
    'code.large': { on: structure.measuredOn, value: Object.keys(structure.functions).length },
  }
  const points: Record<string, Point[]> = { ...history }
  for (const [key, point] of Object.entries(now)) points[key] = [...(points[key] ?? []), point]
  return Object.entries(points).map(([key, list]) => lastOf(key, list))
}
