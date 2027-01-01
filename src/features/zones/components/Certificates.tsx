import { useState, type ReactNode } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Zones } from '../hooks/useZones'
import {
  amount,
  BASES,
  certificateForm,
  labelIn,
  lawOf,
  qty,
  stepsFor,
  ZONES,
  type Certificate,
  type Home,
  type Step,
} from '../lib/zones'
import { dutyAndTaxes, taxTotal } from '../lib/taxes'
import { FormWindow } from './parts'
import { TaxList } from './Taxes'

const COLOR = { DRAFT: C.sec, APPROVED: C.blue, RELEASED: C.green, CANCELLED: C.faint }

const Money = ({ n }: { n: number | null }) => (
  <Td style={num}>
    <Value>{amount(n)}</Value>
  </Td>
)

function Row({ m, c }: { m: Zones; c: Certificate }) {
  const costs =
    c.manufacturing_cost === null || c.operating_cost === null ? null : c.manufacturing_cost + c.operating_cost
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{c.certificate_no}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>{labelIn(ZONES, c.regime)}</Word>
        </div>
      </Td>
      <Td>
        <Value>
          {c.item_code} · {qty(c.quantity)} {c.uom}
        </Value>
      </Td>
      <Td>
        <Badge color={COLOR[c.status]}>{c.status}</Badge>
        {c.release_ref && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>
              {c.release_ref} · {c.released_on}
            </Value>
          </div>
        )}
      </Td>
      <Money n={c.money.foreign_value} />
      <Money n={c.money.local_value} />
      <Money n={costs} />
      <Money n={c.selling_price} />
      <Money n={c.money.margin} />
      <Money n={c.stock_value} />
      <Money n={c.money.customs_basis} />
      <Td style={{ ...num, color: C.text }}>
        <Value>
          {amount(c.money.duty)} {c.currency}
        </Value>
      </Td>
      <Money n={c.taxes.length ? taxTotal(c.taxes) : null} />
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {c.status === 'DRAFT' && (
            <Btn small variant="ghost" onClick={() => m.certificate.open(certificateForm(c, todayIso()))}>
              EDIT
            </Btn>
          )}
          {stepsFor(c).map(step => (
            <Btn key={step.action} small variant="ghost" onClick={() => m.step.open({ certificate: c, step })}>
              {step.label}
            </Btn>
          ))}
        </div>
      </Td>
    </tr>
  )
}

/** Every value of a product in its own column: none of them stands for another */
export function Certificates({ m, home }: { m: Zones; home: Home }) {
  return (
    <Card
      title="COMPONENT CERTIFICATES"
      right={
        <Btn small onClick={() => m.certificate.open(certificateForm({}, todayIso()))}>
          + NEW CERTIFICATE
        </Btn>
      }
    >
      {home.certificates.length === 0 ? (
        <Empty>No certificates yet.</Empty>
      ) : (
        <Table
          list="component-certificates"
          heads={[
            ...['NUMBER', 'PRODUCT', 'STATUS', 'FOREIGN PARTS', 'LOCAL PARTS', 'COSTS', 'SELLING PRICE', 'MARGIN'],
            ...['VALUE IN THE BOOKS', 'VALUE FOR CUSTOMS', 'DUTY', 'OTHER TAXES', ''],
          ]}
        >
          {home.certificates.map(c => (
            <Row key={c.id} m={m} c={c} />
          ))}
        </Table>
      )}
    </Card>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <Field label={label}>
    <div style={{ color: C.text, fontSize: 14 }}>{children}</div>
  </Field>
)

/** What the approver has to see: the rule, where it comes from, and what it gives */
function Decision({ c, home }: { c: Certificate; home: Home }) {
  const rule = home.rules.find(r => r.id === c.rule_id)
  if (!rule) return <Hint>There is no valuation rule for this regime and day. A portal admin adds it.</Hint>
  return (
    <>
      <div style={grid}>
        <Fact label="DUTY IS WORKED OUT ON">
          <Word>{labelIn(BASES, rule.basis)}</Word>
        </Fact>
        <Fact label="VALUE FOR CUSTOMS">
          <Value>
            {amount(c.money.customs_basis)} {c.currency}
          </Value>
        </Fact>
        <Fact label="DUTY">
          <Value>
            {amount(c.money.duty)} {c.currency}
          </Value>
        </Fact>
        <Fact label="DUTY AND THE TAXES ENTERED">
          <Value>
            {amount(dutyAndTaxes(c.money.duty, c.taxes))} {c.currency}
          </Value>
        </Fact>
        <Fact label="LEGAL SOURCE">
          <Value>{lawOf(rule)}</Value>
        </Fact>
      </div>
      <TaxList taxes={c.taxes} currency={c.currency} />
      <Hint>
        {rule.verified_on
          ? 'This is the approval of your organization. Customs decides later.'
          : 'The legal source of this rule is not confirmed. Enter why the certificate may go ahead.'}
      </Hint>
    </>
  )
}

function StepForm({ m, home, c, step }: { m: Zones; home: Home; c: Certificate; step: Step }) {
  const [f, setF] = useState({ note: '', reference: '', day: todayIso() })
  const set = (part: Partial<typeof f>) => setF({ ...f, ...part })
  const { action } = step
  const sure = action === 'APPROVE' && !!home.rules.find(r => r.id === c.rule_id)?.verified_on
  return (
    <FormWindow
      title={`${c.certificate_no} · ${step.label}`}
      busy={m.busy}
      close={m.step.close}
      save={() => m.saveStep({ id: c.id, action, ...f })}
    >
      {action === 'APPROVE' && <Decision c={c} home={home} />}
      {action === 'RELEASE' ? (
        <>
          <Hint>
            The foreign parts leave customs custody with this step. The duty and the taxes have to be paid at customs.
          </Hint>
          <div style={grid}>
            <Field label="CUSTOMS DECLARATION" required>
              <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
            </Field>
            <Field label="DAY">
              <Input type="date" value={f.day} onChange={e => set({ day: e.target.value })} />
            </Field>
          </div>
        </>
      ) : (
        <Field label="REASON" required={!sure}>
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      )}
      {action === 'BACK' && c.status === 'RELEASED' && (
        <Hint>The foreign parts come back into customs custody. The release stays in the history.</Hint>
      )}
    </FormWindow>
  )
}

export function StepWindow({ m, home }: { m: Zones; home: Home }) {
  const at = m.step.row
  if (!at) return null
  const { certificate: c, step } = at
  return <StepForm key={c.id + step.action} m={m} home={home} c={c} step={step} />
}
