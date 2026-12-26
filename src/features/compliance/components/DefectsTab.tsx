import { useState } from 'react'
import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, RecordWindow, Table, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useCompliance'
import type { Defect } from '../lib/evidence'
import { moment, State } from './parts'

const FIELDS = [
  ['cause', 'CAUSE'],
  ['change', 'WHAT WAS CHANGED'],
  ['responsible', 'RESPONSIBLE PERSON'],
] as const
function DefectWindow({ m, defect, close }: { m: Loaded; defect: Defect; close: () => void }) {
  const { cause, change, responsible } = defect
  const [v, setV] = useState({ cause: cause ?? '', change: change ?? '', responsible: responsible ?? '' })
  const save = async (end: boolean) => {
    if (await m.saveDefect({ id: defect.id, ...v, close: end })) close()
  }
  return (
    <RecordWindow
      {...{ kicker: 'COMPLIANCE TESTS', title: `DEFECT ${defect.defect_no} · ${defect.test_id}`, busy: m.busy, close }}
      save={() => save(false)}
      extra={
        defect.status === 'RETESTED' && (
          <Btn color={C.green} disabled={m.busy} onClick={() => save(true)}>
            CLOSE DEFECT
          </Btn>
        )
      }
    >
      <div style={{ ...grid, gridTemplateColumns: '1fr' }}>
        {FIELDS.map(([key, label]) => (
          <Field key={key} label={label}>
            <Input
              value={v[key]}
              maxLength={key === 'responsible' ? 200 : 2000}
              onChange={e => setV({ ...v, [key]: e.target.value })}
            />
          </Field>
        ))}
        <Hint>A defect closes after a good retest, with its cause, its change and who is responsible.</Hint>
      </div>
    </RecordWindow>
  )
}

/** What failed and was not put right yet, linked to its test; closed ones stay below */
export function DefectsTab({ m }: { m: Loaded }) {
  const [at, setAt] = useState<Defect | null>(null)
  const { defects, may } = m.home
  if (!defects.length) return <Empty>No defect was found by a run of this database.</Empty>
  return (
    <Card title="DEFECTS">
      <Table
        heads={['DEFECT', 'TEST', 'NAME', 'STATUS', 'FOUND', 'CAUSE', 'WHAT WAS CHANGED', 'RETESTED IN RUN', '']}
        list="compliance-defects"
      >
        {defects.map(d => (
          <tr key={d.id}>
            <Td>
              <Value>{d.defect_no}</Value>
            </Td>
            <Td>
              <Value>{d.test_id}</Value>
            </Td>
            <Td>{d.title}</Td>
            <Td>
              <State>{d.status}</State>
            </Td>
            <Td style={nowrap}>
              <Value>{`${d.found_no} · ${moment(d.found_at)}`}</Value>
            </Td>
            <Td>
              <Value>{d.cause ?? '—'}</Value>
            </Td>
            <Td>
              <Value>{d.change ?? '—'}</Value>
            </Td>
            <Td>
              <Value>{d.retest_no ?? '—'}</Value>
            </Td>
            <Td>
              {may.review && d.status !== 'CLOSED' && (
                <Btn small variant="ghost" onClick={() => setAt(d)}>
                  EDIT
                </Btn>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      {at && <DefectWindow m={m} defect={at} close={() => setAt(null)} />}
    </Card>
  )
}
