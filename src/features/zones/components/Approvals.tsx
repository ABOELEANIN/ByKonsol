import { PickGoods } from '@/features/customs/goods'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { RegisterTab } from '../hooks/useRegister'
import { ALL_APPROVED, approvalForm, APPROVED, standing, type ApprovalForm, type Register } from '../lib/register'
import { labelIn } from '../lib/zones'
import { Standing } from './Entries'
import { FormWindow } from './parts'

/** What the authority of the zone allowed beside the licence */
export function Approvals({ t, r, busy }: { t: RegisterTab; r: Register; busy: boolean }) {
  return (
    <Card
      title="APPROVALS OF THE AUTHORITY"
      right={
        r.may && (
          <Btn small onClick={() => t.approval.open(approvalForm(r.today))}>
            + NEW APPROVAL
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Goods that the licence does not name need an approval before they come in. The approvals of a transfer between
          two zones are entered in the customs file of the shipment and are shown here.
        </Hint>
      </div>
      {r.approvals.length === 0 ? (
        <Empty>No approvals yet.</Empty>
      ) : (
        <Table list="zone-approvals" heads={['APPROVAL', 'FOR WHAT', 'GOODS', 'SHIPMENT', 'VALID', 'NOTE', 'BY', '']}>
          {r.approvals.map(a => (
            <tr key={a.id} style={{ opacity: a.undone_why ? 0.7 : 1 }}>
              <Td style={{ color: C.text }}>
                <Value>{a.approval_no}</Value>
                <div style={{ color: C.faint, fontSize: 12 }}>
                  <Value>{[a.authority, a.paper].filter(Boolean).join(' · ')}</Value>
                </div>
              </Td>
              <Td>
                <Word>{labelIn(ALL_APPROVED, a.kind)}</Word>
              </Td>
              <Td>
                <Value>{a.item_code || '—'}</Value>
              </Td>
              <Td>
                <Value>{a.shipment || '—'}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {a.granted_on} – {a.valid_until || '…'}
                </Value>
                <div>
                  <Standing is={standing(a.valid_until, r.today, a.undone_why !== null)} />
                </div>
              </Td>
              <Td>
                <Typed>{a.undone_why || a.note || '—'}</Typed>
              </Td>
              <Td>
                <Value>{a.by || '—'}</Value>
              </Td>
              <Td>
                {r.may && !a.undone_why && (
                  <ReasonButton label="TAKE BACK" busy={busy} run={why => t.undoApproval(a.id, why)} />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function ApprovalWindow({ t, busy }: { t: RegisterTab; busy: boolean }) {
  const { row: f, change, close } = t.approval
  if (!f) return null
  const set = (part: Partial<ApprovalForm>) => change(x => ({ ...x, ...part }))
  const box = (key: keyof ApprovalForm, max?: number) => (
    <Input type={max ? 'text' : 'date'} value={f[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} />
  )
  return (
    <FormWindow title="NEW APPROVAL" busy={busy} close={close} save={() => t.saveApproval(f)}>
      <div style={grid}>
        <Field label="FOR WHAT" required>
          <Select value={f.kind} onChange={kind => set({ kind })} options={APPROVED} />
        </Field>
        <Field label="APPROVAL NUMBER" required>
          {box('approval_no', 100)}
        </Field>
        <Field label="ZONE AUTHORITY" required>
          {box('authority', 200)}
        </Field>
        <Field label="GOODS" required={f.kind === 'GOODS'}>
          <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
        </Field>
        <Field label="SHIPMENT">{box('shipment', 100)}</Field>
        <Field label="GIVEN ON" required>
          {box('granted_on')}
        </Field>
        <Field label="VALID UNTIL">{box('valid_until')}</Field>
        <Field label="PAPER OR FILE NAME">{box('paper', 200)}</Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
    </FormWindow>
  )
}
