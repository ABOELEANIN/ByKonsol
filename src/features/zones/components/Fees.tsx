import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { RegisterTab } from '../hooks/useRegister'
import { DIRECTIONS, FEE_BASES, feeForm, rateOf, type FeeForm, type Register } from '../lib/register'
import { amount, labelIn, lawOf, type Home } from '../lib/zones'
import { FormWindow } from './parts'

const NotConfirmed = () => <Badge color={C.amber}>Not confirmed</Badge>

/** What the rules give for the declarations that were released in the last year */
function DueList({ r }: { r: Register }) {
  return (
    <Card title="FEES OF THE LAST 12 MONTHS">
      {r.due.length === 0 ? (
        <Empty>No released declaration has a fee yet.</Empty>
      ) : (
        <Table list="zone-fees-due" heads={['DECLARATION', 'RELEASED ON', 'DIRECTION', 'FEE', 'AMOUNT', 'SOURCE']}>
          {r.due.map(d => (
            <tr key={`${d.declaration_id}|${d.fee}`}>
              <Td style={{ color: C.text }}>
                <Value>{d.declaration_no || '—'}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{d.released_on}</Value>
              </Td>
              <Td>
                <Word>{labelIn(DIRECTIONS, d.direction === 'IMPORT' ? 'IN' : 'OUT')}</Word>
              </Td>
              <Td>
                <Value>{d.fee}</Value>
              </Td>
              <Td style={num}>
                <Value>
                  {amount(d.amount)} {d.currency}
                </Value>
              </Td>
              <Td>{d.confirmed ? <Badge color={C.green}>Confirmed</Badge> : <NotConfirmed />}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function Fees({ t, r }: { t: RegisterTab; r: Register }) {
  return (
    <>
      <Card
        title="FEES OF THE ZONE"
        right={
          r.is_admin && (
            <Btn small onClick={() => t.fee.open(feeForm())}>
              + NEW FEE
            </Btn>
          )
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            The fees are the same for every organization, and each one names the law it comes from. Until that law is
            confirmed, an amount is only an estimate.
          </Hint>
        </div>
        {r.fees.length === 0 ? (
          <Empty>No fees yet.</Empty>
        ) : (
          <Table heads={['FEE', 'DIRECTION', 'WORKED OUT ON', 'RATE', 'LEAST – MOST', 'VALID', 'LAW AND ARTICLE', '']}>
            {r.fees.map(x => (
              <tr key={x.id}>
                <Td style={{ color: C.text }}>
                  <Value>{x.name}</Value>
                </Td>
                <Td>
                  <Word>{labelIn(DIRECTIONS, x.direction)}</Word>
                </Td>
                <Td>
                  <Word>{labelIn(FEE_BASES, x.basis)}</Word>
                </Td>
                <Td style={num}>
                  <Value>{rateOf(x)}</Value>
                </Td>
                <Td style={num}>
                  <Value>
                    {amount(x.least)} – {amount(x.most)}
                  </Value>
                </Td>
                <Td style={nowrap}>
                  <Value>
                    {x.effective_from} – {x.effective_to || '…'}
                  </Value>
                </Td>
                <Td>
                  <Value>{lawOf(x)}</Value> {!x.verified_on && <NotConfirmed />}
                </Td>
                <Td>
                  {r.is_admin && (
                    <Btn small variant="ghost" onClick={() => t.fee.open(feeForm(x))}>
                      EDIT
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <DueList r={r} />
    </>
  )
}

export function FeeWindow({ t, busy, sources }: { t: RegisterTab; busy: boolean; sources: Home['sources'] }) {
  const { row: f, change, close } = t.fee
  if (!f) return null
  const set = (part: Partial<FeeForm>) => change(x => ({ ...x, ...part }))
  const box = (key: keyof FeeForm, type: 'text' | 'date' | 'number', max?: number) => (
    <Input
      type={type}
      value={f[key]}
      maxLength={max}
      min={type === 'number' ? 0 : undefined}
      step={type === 'number' ? 'any' : undefined}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  return (
    <FormWindow title={f.id ? 'EDIT FEE' : 'NEW FEE'} busy={busy} close={close} save={() => t.saveFee(f)}>
      <div style={grid}>
        <Field label="NAME OF THE FEE" required>
          {box('name', 'text', 200)}
        </Field>
        <Field label="DIRECTION">
          <Select value={f.direction} onChange={direction => set({ direction })} options={DIRECTIONS} />
        </Field>
        <Field label="WORKED OUT ON">
          <Select value={f.basis} onChange={basis => set({ basis })} options={FEE_BASES} />
        </Field>
        <Field label={f.basis === 'VALUE' ? 'RATE %' : 'AMOUNT'} required>
          {box('rate', 'number')}
        </Field>
        {f.basis === 'UNIT' && (
          <Field label="UNIT" required>
            {box('uom', 'text', 20)}
          </Field>
        )}
        <Field label="CURRENCY" required>
          {box('currency', 'text', 3)}
        </Field>
        <Field label="LEAST">{box('least', 'number')}</Field>
        <Field label="MOST">{box('most', 'number')}</Field>
        <Field label="LEGAL SOURCE" required>
          <Select
            value={f.source_id}
            onChange={source_id => set({ source_id })}
            placeholder="Choose"
            options={sources.map(s => ({ value: s.id, label: lawOf(s) }))}
          />
        </Field>
        <Field label="VALID FROM" required>
          {box('effective_from', 'date')}
        </Field>
        <Field label="VALID TO">{box('effective_to', 'date')}</Field>
        <Field label="NOTE">{box('note', 'text', 2000)}</Field>
      </div>
    </FormWindow>
  )
}
