import { Fields } from '@/features/customs/fields'
import { labelIn, PAPER_KINDS, Part } from '@/features/industrial/parts'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Ida, Loaded } from '../hooks/useIda'
import { editLicence, eventFields, licenceFields, newLicence, nextLicence } from '../lib/forms'
import { HAPPENINGS, LICENCES, type Happening, type Licence } from '../lib/ida'
import { Facts, FormWindow, Status } from './parts'

/** Ends soon or is over: the last day in red */
const near = (day: string | null) => !!day && Date.parse(day) - Date.now() < 30 * 86_400_000
const papersFor = [
  { value: 'LICENCE', label: 'Licence or register' },
  { value: 'CERTIFICATE', label: 'Certificate' },
  { value: 'INVOICE', label: 'Invoice' },
]
export const IDA_PAPERS = [...PAPER_KINDS.slice(0, 1), ...papersFor, ...PAPER_KINDS.slice(1)]

function Documents({ m }: { m: Loaded }) {
  if (!m.home.licences.length) return <Empty>No documents yet.</Empty>
  return (
    <Table list="industrial-licences" heads={['DOCUMENT', 'NUMBER', 'FACTORY', 'STATUS', 'VALID', 'LOOK AGAIN ON', '']}>
      {m.home.licences.map(l => (
        <tr key={l.id}>
          <Td style={{ color: C.text }}>
            <Word>{labelIn(LICENCES, l.kind)}</Word>
          </Td>
          <Td style={nowrap}>
            <Value>
              {l.licence_no} · v{l.version}
            </Value>
          </Td>
          <Td>
            <Value>{l.site_code || ''}</Value>
          </Td>
          <Td>
            <Status of={l.status} />
          </Td>
          <Td style={{ ...nowrap, color: l.status === 'ACTIVE' && near(l.valid_to) ? C.red : undefined }}>
            <Value>
              {l.valid_from || '…'} – {l.valid_to || '…'}
            </Value>
          </Td>
          <Td style={nowrap}>
            <Value>{l.follow_up_on || ''}</Value>
          </Td>
          <Td>
            <Btn small variant="ghost" onClick={() => m.show(l.id)}>
              SHOW
            </Btn>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function Events({ m, rows }: { m: Loaded; rows: Happening[] }) {
  if (!rows.length) return <Empty>Nothing written down yet.</Empty>
  return (
    <Table heads={['DAY', 'WHAT HAPPENED', 'WHAT WAS SAID OR FOUND', 'REFERENCE', 'ANSWER DUE ON', '']}>
      {rows.map(e => (
        <tr key={e.id}>
          <Td style={nowrap}>
            <Value>{e.happened_on}</Value>
          </Td>
          <Td>
            <Word>{labelIn(HAPPENINGS, e.kind)}</Word>
          </Td>
          <Td style={{ color: C.text }}>
            <Value>{e.result}</Value>
          </Td>
          <Td>
            <Value>{e.reference || ''}</Value>
          </Td>
          <Td style={{ ...nowrap, color: !e.done_on && near(e.next_on) ? C.red : undefined }}>
            <Value>{e.next_on || ''}</Value>
          </Td>
          <Td>
            {e.next_on && !e.done_on && (
              <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.closeEvent(e.id)}>
                ANSWERED
              </Btn>
            )}
            {e.done_on && <Value>✓ {e.done_on}</Value>}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

export function Licences({ m }: { m: Loaded }) {
  return (
    <>
      <Card
        title="LICENCES AND REGISTERS"
        right={
          <Btn small onClick={() => m.licence.open(newLicence())}>
            + NEW DOCUMENT
          </Btn>
        }
      >
        <Documents m={m} />
      </Card>
      <div style={{ height: 14 }} />
      <Card
        title="INSPECTIONS AND LETTERS"
        right={
          <Btn small onClick={() => m.event.open({ kind: 'INSPECTION', happened_on: todayIso() })}>
            + WRITE DOWN
          </Btn>
        }
      >
        <Events m={m} rows={m.home.events} />
      </Card>
    </>
  )
}

function Steps({ m, l }: { m: Ida; l: Licence }) {
  const step = (action: string) => (note: string) => m.licenceStep({ id: l.id, action, note })
  const open = (values: ReturnType<typeof editLicence>) => {
    m.show('')
    m.licence.open(values)
  }
  const holds = l.status === 'ACTIVE' || l.status === 'SUSPENDED'
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
      {l.status === 'DRAFT' && (
        <>
          <Btn small variant="ghost" onClick={() => open(editLicence(l))}>
            CHANGE
          </Btn>
          <Btn small disabled={m.busy} onClick={() => void step('APPROVE')('')}>
            APPROVE
          </Btn>
          <ReasonButton busy={m.busy} label="WITHDRAW" run={step('WITHDRAW')} />
        </>
      )}
      {holds && (
        <>
          <Btn small onClick={() => open(nextLicence(l, 'RENEWAL'))}>
            RENEWAL
          </Btn>
          <Btn small variant="ghost" onClick={() => open(nextLicence(l, 'AMENDMENT'))}>
            AMENDMENT
          </Btn>
          {l.status === 'ACTIVE' && <ReasonButton busy={m.busy} label="SUSPENDED" run={step('SUSPEND')} />}
          {l.status === 'SUSPENDED' && <ReasonButton busy={m.busy} label="HOLDS AGAIN" run={step('RESUME')} />}
          <ReasonButton busy={m.busy} label="END" run={step('END')} />
        </>
      )}
    </div>
  )
}

export function LicenceWindow({ m, l }: { m: Loaded; l: Licence }) {
  return (
    <FormWindow title={`${l.licence_no} · v${l.version}`} busy={m.busy} close={() => m.show('')}>
      <Status of={l.status} /> <Word>{labelIn(LICENCES, l.kind)}</Word>
      <Facts
        facts={[
          ['FACTORY', l.site_code],
          ['ISSUED BY', l.authority],
          ['ACTIVITY', l.activity],
          ['ISSUED ON', l.issued_on],
          ['VALID FROM', l.valid_from],
          ['VALID TO', l.valid_to],
          ['CONDITIONS', l.conditions],
          ['PREPARED BY', l.prepared_by],
          ['APPROVED BY', l.approved_by],
          ['REASON', l.reason],
        ]}
      />
      <Part title="PAPERS">
        <PaperList
          papers={l.papers}
          kinds={IDA_PAPERS}
          work={m.papers('IDA_LICENCE', l.id)}
          label="Paper of this document"
          empty="No papers yet."
        />
      </Part>
      <Part title="INSPECTIONS AND LETTERS">
        <Events m={m} rows={m.home.events.filter(e => e.licence_id === l.id)} />
      </Part>
      <Steps m={m} l={l} />
    </FormWindow>
  )
}

export function LicenceForms({ m }: { m: Loaded }) {
  const [l, e] = [m.licence.row, m.event.row]
  const all = m.home.licences.map(x => ({ value: x.id, label: `${x.licence_no} · v${x.version}` }))
  return (
    <>
      {l && (
        <FormWindow title="LICENCE OR REGISTER" busy={m.busy} close={m.licence.close} save={() => m.saveLicence(l)}>
          <Fields
            specs={licenceFields(m.sites, !l.id && !l.previous_id)}
            values={l}
            set={part => m.licence.change(x => ({ ...x, ...part }))}
          />
        </FormWindow>
      )}
      {e && (
        <FormWindow title="INSPECTION OR LETTER" busy={m.busy} close={m.event.close} save={() => m.saveEvent(e)}>
          <Fields specs={eventFields(all)} values={e} set={part => m.event.change(x => ({ ...x, ...part }))} />
        </FormWindow>
      )}
    </>
  )
}
