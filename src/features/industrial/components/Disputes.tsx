import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Td, TextArea } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { DISPUTE_KINDS, DISPUTE_STEPS, disputeForm, labelIn, qty, type Dispute } from '../lib/ica'
import { ChoiceField, DayField, FormWindow, Named, Num, NumberField, Part, TextField } from './parts'

const color = (d: Dispute) => (d.status === 'CLOSED' ? C.green : d.status === 'OPEN' ? C.red : C.amber)

/** Where the authority answered something else than was submitted. Each is opened by the app and stays on record. */
export function Disputes({ m, home }: { m: Ica; home: Home }) {
  return (
    <Card title="DISAGREEMENTS WITH THE AUTHORITY">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Opened by the app when an answer differs from the submission. The accepted figures stay binding until a
          revised answer comes.
        </Hint>
      </div>
      {home.disputes.length === 0 ? (
        <Empty>No disagreements.</Empty>
      ) : (
        <Table
          list="disagreements"
          heads={['OPENED', 'PRODUCT', 'MATERIAL', 'WHAT DIFFERS', 'SUBMITTED', 'ACCEPTED', 'STATUS', 'IMPACT', '']}
        >
          {home.disputes.map(d => (
            <tr key={d.id}>
              <Td style={nowrap}>
                <Value>{d.opened_on}</Value>
              </Td>
              <Named code={d.item_code} below={d.submission_no} />
              <Named code={d.material || '—'} below={d.uom} />
              <Td>
                {d.kinds.map(k => (
                  <div key={k}>
                    <Word>{labelIn(DISPUTE_KINDS, k)}</Word>
                  </div>
                ))}
              </Td>
              <Num n={d.submitted_gross} />
              <Num n={d.accepted_gross} />
              <Td>
                <Badge color={color(d)}>{d.status}</Badge>
              </Td>
              <Td style={num}>
                <Value>{d.impact === null ? '—' : `${qty(d.impact)} ${d.currency ?? ''}`}</Value>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.dispute.open(disputeForm(d, todayIso()))}>
                  SHOW
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function History({ d }: { d: Dispute }) {
  if (!d.events.length) return <Empty>No steps yet.</Empty>
  return (
    <Table heads={['DAY', 'STEP', 'REFERENCE', 'NOTE', 'BY']}>
      {d.events.map(e => (
        <tr key={e.id}>
          <Td style={nowrap}>
            <Value>{e.happened_on}</Value>
          </Td>
          <Td>
            <Word>{labelIn(DISPUTE_STEPS, e.action)}</Word>
          </Td>
          <Td>
            <Value>{e.reference || ''}</Value>
          </Td>
          <Td>
            <Typed>{e.note || ''}</Typed>
          </Td>
          <Td>
            <Value>{e.by || ''}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

export function DisputeWindow({ m, home }: { m: Ica; home: Home }) {
  const { row: f, change, close } = m.dispute
  const d = home.disputes.find(x => x.id === f?.id)
  if (!f || !d) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title={`${d.submission_no} · ${d.material ?? d.item_code}`}
      busy={m.busy}
      close={close}
      save={() => m.saveDispute(f)}
    >
      {d.reason && (
        <p style={{ color: C.sec, fontSize: 13 }}>
          <Word>Reason of the authority:</Word> <Typed>{d.reason}</Typed>
        </p>
      )}
      <div style={grid}>
        <Field label="OUR POSITION">
          <TextArea value={f.position} maxLength={4000} onChange={e => set({ position: e.target.value })} />
        </Field>
        <Field label="TECHNICAL JUSTIFICATION">
          <TextArea value={f.justification} maxLength={4000} onChange={e => set({ justification: e.target.value })} />
        </Field>
        <NumberField label="FINANCIAL IMPACT" value={f.impact} set={impact => set({ impact })} />
        <TextField label="CURRENCY" max={3} value={f.currency} set={currency => set({ currency })} />
      </div>
      <Part title="NEXT STEP">
        <div style={grid}>
          <ChoiceField
            label="STEP"
            value={f.action}
            set={action => set({ action })}
            none="No step now"
            options={DISPUTE_STEPS.filter(s => s.from.includes(d.status))}
          />
          <DayField label="DAY" value={f.day} set={day => set({ day })} />
          <TextField label="REFERENCE" value={f.reference} set={reference => set({ reference })} />
          <TextField label="NOTE" max={2000} value={f.note} set={note => set({ note })} />
        </div>
      </Part>
      <Part title="HISTORY">
        <History d={d} />
      </Part>
    </FormWindow>
  )
}
