import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { GAP_STATUS, labelIn, MODULES, type Gap, type Home } from '../lib/claims'
import { FormWindow } from './parts'

const NEW: Partial<Gap> = { module: 'CST', status: 'OPEN', priority: 2 }
const PRIORITIES = [
  { value: '1', label: 'First' },
  { value: '2', label: 'Next' },
  { value: '3', label: 'Later' },
]

/** What an authority still has to say, apart from what the program can do */
export function MissingEvidence({ m, home }: { m: Claims; home: Home }) {
  const gaps = home.gaps ?? []
  return (
    <div style={{ marginTop: 14 }}>
      <Card
        title="MISSING EVIDENCE"
        right={
          home.is_admin && (
            <Btn small onClick={() => m.gap.open(NEW)}>
              + NEW LINE
            </Btn>
          )
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>What an authority still has to confirm. Until then amounts on these rules are provisional.</Hint>
        </div>
        {gaps.length === 0 ? (
          <Empty>No evidence is missing.</Empty>
        ) : (
          <Table
            list="missing-evidence"
            heads={['FOR', 'WHAT IS MISSING', 'AUTHORITY', 'WHAT IT MEANS NOW', 'PRIORITY', 'STATUS', '']}
          >
            {gaps.map(g => (
              <tr key={g.id}>
                <Td>
                  <Word>{labelIn(MODULES, g.module)}</Word>
                </Td>
                <Td style={{ color: C.text }}>
                  <Typed>{g.what}</Typed>
                </Td>
                <Td>
                  <Typed>{g.authority}</Typed>
                </Td>
                <Td>
                  <Typed>{g.effect ?? '—'}</Typed>
                </Td>
                <Td>
                  <Word>{labelIn(PRIORITIES, String(g.priority))}</Word>
                </Td>
                <Td>
                  <Badge color={g.status === 'OPEN' ? C.amber : C.green}>{labelIn(GAP_STATUS, g.status)}</Badge>{' '}
                  <Value>{[g.received_on ?? g.asked_on, g.reference].filter(Boolean).join(' · ')}</Value>
                </Td>
                <Td>
                  {home.is_admin && (
                    <Btn small variant="ghost" onClick={() => m.gap.open(g)}>
                      EDIT
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <GapWindow m={m} home={home} />
    </div>
  )
}

function GapWindow({ m, home }: { m: Claims; home: Home }) {
  const { row: g, change, close } = m.gap
  if (!g) return null
  const set = (part: Partial<Gap>) => change(x => ({ ...x, ...part }))
  const box = (key: keyof Gap, max: number, type?: string) => (
    <Input
      type={type}
      value={g[key] || ''}
      maxLength={type ? undefined : max}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  const sources = home.sources.map(s => ({ value: s.id, label: [s.regulation, s.article].filter(Boolean).join(' · ') }))
  return (
    <FormWindow title="MISSING EVIDENCE" busy={m.busy} close={close} save={() => m.saveGap(g)}>
      <Field label="WHAT IS MISSING" required>
        {box('what', 500)}
      </Field>
      <div style={grid}>
        <Field label="FOR">
          <Select value={g.module || ''} onChange={module => set({ module })} options={MODULES} />
        </Field>
        <Field label="AUTHORITY" required>
          {box('authority', 200)}
        </Field>
        <Field label="PRIORITY">
          <Select
            value={String(g.priority ?? 2)}
            onChange={priority => set({ priority: Number(priority) })}
            options={PRIORITIES}
          />
        </Field>
        <Field label="STATUS">
          <Select value={g.status || ''} onChange={status => set({ status })} options={GAP_STATUS} />
        </Field>
        <Field label="ASKED ON">{box('asked_on', 0, 'date')}</Field>
        <Field label="RECEIVED ON">{box('received_on', 0, 'date')}</Field>
        <Field label="NUMBER OF THE PAPER">{box('reference', 300)}</Field>
        <Field label="LEGAL SOURCE">
          <Select
            value={g.source_id || ''}
            onChange={source_id => set({ source_id })}
            options={[{ value: '', label: '—' }, ...sources]}
          />
        </Field>
      </div>
      <Field label="WHAT IT MEANS NOW">{box('effect', 500)}</Field>
      <Field label="NOTE">{box('note', 2000)}</Field>
    </FormWindow>
  )
}
