import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'
import { C } from '@/shared/ui/kit'
import { Value, Word } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { labelIn, OUTCOMES, type Reading, type Source } from '../lib/claims'
import { FormWindow } from './parts'

const FIELDS: FieldSpec[] = [
  { key: 'read_on', label: 'READ ON', kind: 'day', required: true },
  { key: 'outcome', label: 'WHAT IT SHOWED', kind: 'choice', options: OUTCOMES, none: '—', required: true },
  { key: 'url', label: 'LINK', max: 500 },
  { key: 'found', label: 'WHAT IT SAYS NOW', max: 2000, required: true },
]
/** An empty form for one source, with the day of today and the link that is known */
export const newReading = (s: Source): Values => ({ source_id: s.id, read_on: todayIso(), url: s.url ?? '' })

/** When a source was opened again and what it showed. The newest is seen at once, the others unfold. */
export function Readings({ list }: { list: Reading[] }) {
  const last = list[0]
  if (!last) return null
  const calm = last.outcome === 'SAME'
  return (
    <details>
      <summary style={{ color: calm ? C.sec : C.orange }}>
        <Word>{labelIn(OUTCOMES, last.outcome)}</Word> · <Value>{last.read_on}</Value>
      </summary>
      {list.map(r => (
        <div key={r.id} style={{ color: C.faint, marginTop: 4 }}>
          <Value>{r.read_on}</Value> · <Word>{labelIn(OUTCOMES, r.outcome)}</Word>
          {r.reader === 'ASSISTANT' && (
            <>
              {' · '}
              <Word>Read by Claude, no person has checked it</Word>
            </>
          )}
          <div>
            <Value>{r.found}</Value>
          </div>
        </div>
      ))}
    </details>
  )
}

/** Writes down that a source was opened again. The rule itself changes only with EDIT, by a person who read the law. */
export function ReadingWindow({ m }: { m: Claims }) {
  const { row, change, close } = m.reading
  if (!row) return null
  return (
    <FormWindow title="READ AGAIN" busy={m.busy} close={close} save={() => void m.saveReading(row)}>
      <Fields specs={FIELDS} values={row} set={part => change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
