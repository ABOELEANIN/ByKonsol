import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { FACILITY_STATES, facilityForm, labelIn, type FacilityForm, type Home } from '../lib/qiz'
import { FormWindow, State } from './parts'

/** The factories of the organization and until when each one is qualified */
export function Facilities({ m, home }: { m: QizPage; home: Home }) {
  return (
    <Card
      title="FACTORIES"
      right={
        <Btn small disabled={!home.on} onClick={() => m.facility.open(facilityForm())}>
          + NEW FACTORY
        </Btn>
      }
    >
      {home.facilities.length === 0 ? (
        <Empty>No factories yet.</Empty>
      ) : (
        <Table list="qualified-factories" heads={['FACTORY', 'ZONE', 'QUALIFICATION NUMBER', 'VALID', 'TODAY', '']}>
          {home.facilities.map(f => (
            <tr key={f.id}>
              <Td style={{ color: C.text }}>
                <Value>{f.name}</Value>
              </Td>
              <Td>
                <Value>{f.zone || '—'}</Value>
              </Td>
              <Td>
                <Value>{f.qualification_no || '—'}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {f.valid_from || '…'} – {f.valid_to || '…'}
                </Value>
              </Td>
              <Td>
                <State state={f.state} label={labelIn(FACILITY_STATES, f.state)} />
              </Td>
              <Td>
                <Btn small variant="ghost" disabled={!home.on} onClick={() => m.facility.open(facilityForm(f))}>
                  EDIT
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function FacilityWindow({ m }: { m: QizPage }) {
  const { row: f, change, close } = m.facility
  if (!f) return null
  const box = (key: keyof FacilityForm, max: number) => (
    <Input value={f[key]} maxLength={max} onChange={e => change(x => ({ ...x, [key]: e.target.value }))} />
  )
  const day = (key: keyof FacilityForm) => (
    <Input type="date" value={f[key]} onChange={e => change(x => ({ ...x, [key]: e.target.value }))} />
  )
  return (
    <FormWindow
      title={f.id ? 'EDIT FACTORY' : 'NEW FACTORY'}
      busy={m.busy}
      close={close}
      save={() => m.saveFacility(f)}
    >
      <div style={grid}>
        <Field label="NAME" required>
          {box('name', 200)}
        </Field>
        <Field label="ZONE">{box('zone', 200)}</Field>
        <Field label="QUALIFICATION NUMBER">{box('qualification_no', 100)}</Field>
        <Field label="VALID FROM">{day('valid_from')}</Field>
        <Field label="VALID TO">{day('valid_to')}</Field>
        <Field label="SUSPENDED SINCE">{day('suspended_on')}</Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Hint>Without a number and a first day the factory does not count as qualified.</Hint>
    </FormWindow>
  )
}
