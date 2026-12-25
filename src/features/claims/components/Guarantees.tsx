import { useState } from 'react'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, inputStyle, Select, Td } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import {
  GUARANTEE_KINDS,
  guaranteeForm,
  newGuarantee,
  labelIn,
  money,
  MOVES,
  SCHEMES,
  type Guarantee,
  type GuaranteeForm,
  type Move,
  type Payment,
} from '../lib/claims'
import { guaranteesFile } from '../lib/files'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { FormWindow } from './parts'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'

const MOVE_NAMES = [...MOVES, { value: 'REVERSAL', label: 'Reversed' }]

function Moves({ g, m }: { g: Guarantee; m: Claims }) {
  return (
    <Table heads={['DAY', 'WHAT', 'AMOUNT', 'DECLARATION', 'REFERENCE', '']}>
      {g.moves.map((x: Move) => (
        <tr key={x.id} style={{ opacity: x.reversed || x.kind === 'REVERSAL' ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{x.moved_on}</Value>
          </Td>
          <Td>
            <Word>{labelIn(MOVE_NAMES, x.kind)}</Word> {x.reversed && <Badge>REVERSED</Badge>}
          </Td>
          <Td style={num}>
            <Value>{x.new_expiry || money(x.amount)}</Value>
          </Td>
          <Td>
            <Value>{x.declaration_no || '—'}</Value>
          </Td>
          <Td>
            <Value>{[x.reference, x.note].filter(Boolean).join(' · ') || '—'}</Value>
          </Td>
          <Td>
            {(x.kind === 'USE' || x.kind === 'RELEASE') && !x.reversed && (
              <ReasonButton busy={m.busy} run={note => m.reverseMove(x.id, g.id, note)} />
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function Row({ g, m }: { g: Guarantee; m: Claims }) {
  const [open, setOpen] = useState(false)
  const over = !!g.last_day && g.last_day < todayIso()
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{g.guarantee_no}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Word>{labelIn(GUARANTEE_KINDS, g.kind)}</Word> · <Word>{labelIn(SCHEMES, g.scheme)}</Word>
            {g.issuer && (
              <>
                {' · '}
                <Value>{g.issuer}</Value>
              </>
            )}
          </div>
        </Td>
        <Td style={num}>
          <Value>
            {money(g.amount)} {g.currency}
          </Value>
        </Td>
        <Td style={num}>
          <Value>{money(g.used)}</Value>
        </Td>
        <Td style={num}>
          <Value>{money(g.amount - g.used)}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>{g.last_day || '—'}</Value> {over && <Badge color={C.red}>Expired</Badge>}
        </Td>
        <Td>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <Btn small onClick={() => m.move.open(g)}>
              USE OR RELEASE
            </Btn>
            <Btn small variant="ghost" onClick={() => m.guarantee.open(guaranteeForm(g))}>
              EDIT
            </Btn>
            {g.moves.length > 0 && (
              <Btn small variant="ghost" onClick={() => setOpen(!open)}>
                HISTORY
              </Btn>
            )}
          </div>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6} style={{ background: C.bg, padding: '4px 14px 12px' }}>
            <Moves g={g} m={m} />
          </td>
        </tr>
      )}
    </>
  )
}

export function Guarantees({ m, list }: { m: Claims; list: Guarantee[] }) {
  return (
    <Card
      title="GUARANTEES"

      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn small onClick={() => m.guarantee.open(newGuarantee)}>
            + NEW GUARANTEE
          </Btn>
          {list.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('guarantees', guaranteesFile(list))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      {list.length === 0 ? (
        <Empty>No guarantees yet.</Empty>
      ) : (
        <Table heads={['GUARANTEE', 'AMOUNT', 'IN USE', 'FREE', 'LAST DAY', '']}>
          {list.map(g => (
            <Row key={g.id} g={g} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function GuaranteeWindow({ m }: { m: Claims }) {
  const { row: g, change, close } = m.guarantee
  if (!g) return null
  const set = (part: Partial<GuaranteeForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title={g.id ? 'EDIT GUARANTEE' : 'NEW GUARANTEE'}
      busy={m.busy}
      close={close}
      save={() => m.saveGuarantee(g)}
    >
      <div style={grid}>
        <Field label="GUARANTEE NUMBER" required>
          <Input value={g.guarantee_no} maxLength={100} onChange={e => set({ guarantee_no: e.target.value })} />
        </Field>
        <Field label="KIND">
          <Select value={g.kind} onChange={kind => set({ kind })} options={GUARANTEE_KINDS} />
        </Field>
        <Field label="GIVEN BY">
          <Input value={g.issuer} maxLength={200} onChange={e => set({ issuer: e.target.value })} />
        </Field>
        <Field label="IN FAVOUR OF">
          <Input value={g.beneficiary} maxLength={200} onChange={e => set({ beneficiary: e.target.value })} />
        </Field>
        <Field label="FOR">
          <Select value={g.scheme} onChange={scheme => set({ scheme })} options={SCHEMES} />
        </Field>
        <Field label="AMOUNT" required>
          <Input type="number" min={0} step="any" value={g.amount} onChange={e => set({ amount: e.target.value })} />
        </Field>
        <Field label="CURRENCY" required>
          <CurrencySelect style={inputStyle} value={g.currency} onChange={currency => set({ currency })} />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={g.issued_on} onChange={e => set({ issued_on: e.target.value })} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={g.expires_on} onChange={e => set({ expires_on: e.target.value })} />
        </Field>
        <Field label="RENEW ON">
          <Input type="date" value={g.renew_on} onChange={e => set({ renew_on: e.target.value })} />
        </Field>
        <Field label="CHARGES OF THE BANK">
          <Input type="number" min={0} step="any" value={g.charges} onChange={e => set({ charges: e.target.value })} />
        </Field>
      </div>
      <Field label="NOTE">
        <Input value={g.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
      </Field>
    </FormWindow>
  )
}

/** One use, release or new last day. It is mounted for one guarantee, so its boxes start empty each time. */
function MoveForm({ m, g }: { m: Claims; g: Guarantee }) {
  const [f, setF] = useState({ kind: 'USE', amount: '', declaration_id: '', new_expiry: '', reference: '', note: '' })
  const [day, setDay] = useState(todayIso())
  const set = (part: Partial<typeof f>) => setF({ ...f, ...part })
  const extend = f.kind === 'EXTEND'
  const declarations = (m.lines.PAY || []).map((d: Payment) => ({
    value: d.declaration_id,
    label: `${d.declaration_no || '—'} · ${d.regime}`,
  }))
  return (
    <FormWindow
      title={g.guarantee_no}
      busy={m.busy}
      close={m.move.close}
      save={() => m.saveMove({ ...f, guarantee_id: g.id, moved_on: day })}
    >
      <Hint>Duty stays guaranteed until customs releases it. An export alone does not free the guarantee.</Hint>
      {!m.lines.PAY && <NoAnswer why={m.linesWhy} again={() => m.loadLines('PAY')} />}
      <div style={grid}>
        <Field label="WHAT">
          <Select value={f.kind} onChange={kind => set({ kind })} options={MOVES} />
        </Field>
        {extend ? (
          <Field label="NEW LAST DAY" required>
            <Input type="date" value={f.new_expiry} onChange={e => set({ new_expiry: e.target.value })} />
          </Field>
        ) : (
          <>
            <Field label="AMOUNT" required>
              <Input
                type="number"
                min={0}
                step="any"
                value={f.amount}
                onChange={e => set({ amount: e.target.value })}
              />
            </Field>
            <Field label="IMPORT DECLARATION">
              <Select
                value={f.declaration_id}
                onChange={declaration_id => set({ declaration_id })}
                options={declarations}
                placeholder="None"
              />
            </Field>
          </>
        )}
        <Field label="DAY">
          <Input type="date" value={day} onChange={e => setDay(e.target.value)} />
        </Field>
        <Field label="REFERENCE" required={f.kind !== 'USE'}>
          <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}
export const MoveWindow = ({ m }: { m: Claims }) =>
  m.move.row ? <MoveForm key={m.move.row.id} m={m} g={m.move.row} /> : null
