import { useState } from 'react'
import { labelIn, qty } from '@/features/industrial/parts'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import type { Settlement as M } from '../hooks/useSettlement'
import {
  APPLICATION_STATUSES,
  applicationFile,
  canChoose,
  CUSTOMS_PAPERS,
  newDraft,
  releaseForm,
  SETTLEMENT_PAPERS,
  submitForm,
  type Application,
  type ApplicationLine,
  type SettlementHome,
} from '../lib/settlement'
import { FormWindow } from './parts'

type Props = { a: Application; m: M; h: SettlementHome }
const COLORS = { DRAFT: C.faint, SUBMITTED: C.amber, APPROVED: C.green, REFUSED: C.red, WITHDRAWN: C.faint }

const LineRow = ({ l }: { l: ApplicationLine }) => (
  <tr>
    <Td style={{ ...nowrap, color: C.text }}>
      <Value>{l.export_no ?? '—'}</Value>
    </Td>
    <Td style={nowrap}>
      <Value>{`${l.import_no ?? '—'} / ${l.line_no}`}</Value>
    </Td>
    <Td>
      <Value>{`${l.item_code} · ${l.lot_no}`}</Value>
    </Td>
    <Td>
      <Value>{l.product}</Value>
    </Td>
    <Td style={num}>
      <Value>{qty(l.qty)}</Value>
    </Td>
    <Td style={num}>
      <Value>{qty(l.approved)}</Value>
    </Td>
    <Td>
      <Typed>{l.reason}</Typed>
    </Td>
  </tr>
)

function Buttons({ a, m, h }: Props) {
  const ghost = { small: true, variant: 'ghost' as const, disabled: m.busy }
  if (a.status === 'DRAFT' && h.may)
    return (
      <>
        <Btn small disabled={m.busy} onClick={() => m.step.open({ a, v: submitForm(a) })}>
          SENT TO CUSTOMS
        </Btn>
        <Btn {...ghost} onClick={() => m.draft.open(newDraft(a))}>
          CHANGE
        </Btn>
        <Btn {...ghost} onClick={() => void m.act(a.id, 'DELETE')}>
          DELETE DRAFT
        </Btn>
      </>
    )
  if (a.status === 'SUBMITTED')
    return (
      <>
        {h.may_close && (
          <Btn small disabled={m.busy} onClick={() => m.step.open({ a, v: releaseForm(a) })}>
            CUSTOMS RELEASED IT
          </Btn>
        )}
        {h.may && <ReasonButton busy={m.busy} label="REFUSED BY CUSTOMS" run={why => m.act(a.id, 'REFUSE', why)} />}
        {h.may && <ReasonButton busy={m.busy} label="WITHDRAW" run={why => m.act(a.id, 'WITHDRAW', why)} />}
      </>
    )
  if (a.status === 'APPROVED' && h.may_close)
    return <ReasonButton busy={m.busy} label="OPEN AGAIN" run={why => m.act(a.id, 'REOPEN', why)} />
  return null
}

/** What the application shows when it is opened: its lines and its papers */
const Inside = ({ a, m, h }: Props) => (
  <div style={{ display: 'grid', gap: 12, padding: '0 14px 14px' }}>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <Buttons {...{ a, m, h }} />
      <Btn
        small
        variant="ghost"
        onClick={() => downloadCsv(`application-${a.application_no ?? 'draft'}`, applicationFile(a))}
      >
        DOWNLOAD
      </Btn>
    </div>
    <Table heads={['EXPORT', 'IMPORT LINE', 'MATERIAL', 'PRODUCT', 'SUBMITTED', 'RELEASED BY CUSTOMS', 'REASON']}>
      {a.lines.map(l => (
        <LineRow key={l.id} l={l} />
      ))}
    </Table>
    {a.status !== 'DRAFT' && (
      <PaperList
        papers={a.papers}
        kinds={SETTLEMENT_PAPERS}
        label="Paper of the application"
        empty="No papers yet. The paper of customs is needed before the release is entered."
        closed={!h.may}
        work={m.papers('TAD_APPLICATION', a.id)}
      />
    )}
  </div>
)

function Row({ a, m, h }: Props) {
  const [open, setOpen] = useState(a.status === 'SUBMITTED')
  const exports = (a.exports ?? []).map(e => e.declaration_no).join(', ')
  return (
    <section style={{ borderTop: `1px solid ${C.border}` }}>
      <button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', width: '100%', padding: '12px 14px' },
          ...{ background: 'none', border: 0, color: C.sec, cursor: 'pointer', textAlign: 'start', fontSize: 13 },
        }}
      >
        <strong style={{ color: C.text }}>
          {a.application_no ? <Value>{a.application_no}</Value> : <Word>Draft application</Word>}
        </strong>
        <Badge color={COLORS[a.status]}>{labelIn(APPLICATION_STATUSES, a.status)}</Badge>
        <Value>{[a.submitted_on, exports].filter(Boolean).join(' · ')}</Value>
        {a.paper_kind && (
          <span style={{ color: C.green }}>
            <Word>{labelIn(CUSTOMS_PAPERS, a.paper_kind)}</Word>{' '}
            <Value>{[a.paper_no, a.statement_no, a.decided_on].filter(Boolean).join(' · ')}</Value>
          </span>
        )}
        <Typed>{[a.reason, a.note].filter(Boolean).join(' · ')}</Typed>
        <Value>{a.by}</Value>
      </button>
      {open && <Inside {...{ a, m, h }} />}
    </section>
  )
}

export const Applications = ({ m, h }: { m: M; h: SettlementHome }) => (
  <Card title="SETTLEMENT APPLICATIONS">
    <div style={{ padding: '10px 14px' }}>
      <Hint>
        An application takes whole export declarations. Send it to customs yourself, then enter its number here. Customs
        may release a part of it; the rest stays open with the reason.
      </Hint>
    </div>
    {h.applications.length ? (
      h.applications.map(a => <Row key={a.id} {...{ a, m, h }} />)
    ) : (
      <Empty>No application yet.</Empty>
    )}
  </Card>
)

/** Which exports one application takes */
export function DraftWindow({ m, h }: { m: M; h: SettlementHome }) {
  const d = m.draft.row
  if (!d) return null
  const mine = h.applications.find(a => a.id === d.id)?.exports?.map(e => e.id)
  const tick = (id: string, on: boolean) =>
    m.draft.change(x => ({ ...x, exports: on ? [...x.exports, id] : x.exports.filter(e => e !== id) }))
  return (
    <FormWindow title="SETTLEMENT APPLICATION" busy={m.busy} close={m.draft.close} save={() => m.saveDraft(d)}>
      <Hint>Choose the export declarations that customs settles together.</Hint>
      <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
        {canChoose(h, mine).map(e => (
          <Tick key={e.declaration_id} on={d.exports.includes(e.declaration_id)} set={on => tick(e.declaration_id, on)}>
            {[e.declaration_no, ...(e.goods ?? []).map(g => `${g.item_code} ${qty(g.qty)} ${g.uom ?? ''}`)].join(' · ')}
          </Tick>
        ))}
      </div>
      <Field label="NOTE">
        <Input
          value={d.note}
          maxLength={2000}
          onChange={e => {
            const note = e.target.value
            m.draft.change(x => ({ ...x, note }))
          }}
        />
      </Field>
    </FormWindow>
  )
}
