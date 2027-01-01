import { whyOf } from '@/features/shipments/goods'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, RecordWindow, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import { useClasses, type ClassesModel } from '../../hooks/useApproved'
import {
  CLASSES,
  classForm,
  nameIn,
  REGIMES,
  STATUS,
  USES,
  withRegime,
  type Classes,
  type ClassLine,
  type ClassRule,
} from '../../lib/classes'

function Steps({ m, h, r }: { m: ClassesModel; h: Classes; r: ClassRule }) {
  const draft = r.status === 'DRAFT'
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {draft && h.may && (
        <Btn small variant="ghost" onClick={() => m.form.open(classForm(todayIso(), r))}>
          EDIT
        </Btn>
      )}
      {draft && h.may_decide && r.created_by !== h.me && (
        <Btn small disabled={m.busy} onClick={() => void m.step(r.id, 'APPROVE')}>
          APPROVE
        </Btn>
      )}
      {h.may_decide && (draft || r.status === 'APPROVED') && (
        <ReasonButton
          busy={m.busy}
          label={draft ? 'REFUSE' : 'WITHDRAW'}
          run={note => m.step(r.id, draft ? 'REFUSE' : 'WITHDRAW', note)}
        />
      )}
    </div>
  )
}

function Rule({ m, h, r }: { m: ClassesModel; h: Classes; r: ClassRule }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{nameIn(CLASSES, r.kind)}</Word>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>{nameIn(USES, r.purpose)}</Word>
        </div>
      </Td>
      <Td>
        {r.regimes.map(x => (
          <div key={x}>
            <Word>{nameIn(REGIMES, x)}</Word>
          </div>
        ))}
      </Td>
      <Td style={nowrap}>
        <Value>{`${r.valid_from} – ${r.valid_to ?? ''}`}</Value>
      </Td>
      <Td>
        <Value>{r.evidence}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{r.by ?? ''}</Value>
        </div>
      </Td>
      <Td>
        <Badge color={r.counts ? C.green : r.status === 'DRAFT' ? C.amber : C.faint}>{STATUS[r.status]}</Badge>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Typed>{[r.decided_by_name, r.decided_why].filter(Boolean).join(' · ')}</Typed>
        </div>
      </Td>
      <Td>
        <Steps m={m} h={h} r={r} />
      </Td>
    </tr>
  )
}

function Line({ m, may, l }: { m: ClassesModel; may: boolean; l: ClassLine }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{`${l.order_no} / ${l.line_no} · ${[l.item_code, l.description].filter(Boolean).join(' · ')}`}</Value>
      </Td>
      <Td>
        <Word>{nameIn(CLASSES, l.kind)}</Word>
      </Td>
      <Td style={num}>
        <Value>{`${l.qty} ${l.uom ?? ''}`}</Value>
      </Td>
      <Td>
        {may ? (
          <Select
            aria-label="Intended use"
            value={l.purpose ?? ''}
            onChange={use => void m.use(l.id, use)}
            placeholder="Choose"
            options={USES}
          />
        ) : (
          <Word>{nameIn(USES, l.purpose)}</Word>
        )}
      </Td>
      <Td>
        {l.why ? (
          <span style={{ color: C.red }}>{whyOf(l.why)}</span>
        ) : (
          <Badge color={C.green}>May go on a shipment</Badge>
        )}
      </Td>
    </tr>
  )
}

function RuleWindow({ m }: { m: ClassesModel }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  return (
    <RecordWindow
      kicker="PURCHASE ORDERS"
      title={f.id ? 'EDIT RULE' : 'NEW RULE'}
      busy={m.busy}
      close={close}
      save={() => void m.save(f)}
    >
      <div style={grid}>
        <Field label="CLASS" required>
          <Select value={f.kind} onChange={kind => change(x => ({ ...x, kind }))} options={CLASSES} />
        </Field>
        <Field label="INTENDED USE" required>
          <Select value={f.purpose} onChange={purpose => change(x => ({ ...x, purpose }))} options={USES} />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={f.valid_from} onChange={e => change(x => ({ ...x, valid_from: e.target.value }))} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={f.valid_to} onChange={e => change(x => ({ ...x, valid_to: e.target.value }))} />
        </Field>
      </div>
      <Field label="CUSTOMS REGIMES" required>
        {REGIMES.map(r => (
          <Tick key={r.value} on={f.regimes.includes(r.value)} set={on => change(x => withRegime(x, r.value, on))}>
            {r.label}
          </Tick>
        ))}
      </Field>
      <Field label="DECISION THAT THIS RULE STANDS ON" required>
        <Input value={f.evidence} maxLength={1000} onChange={e => change(x => ({ ...x, evidence: e.target.value }))} />
      </Field>
      <Hint>The rule counts once another person has approved it.</Hint>
    </RecordWindow>
  )
}

/** Which machinery, tools and samples a purchase order of material may bring in, for what use and under which regime */
export function ClassRules({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useClasses(flash)
  const h = m.home
  if (!h) return <Waiting why={m.why} again={m.load} />
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card
        title="RULES FOR MACHINERY, TOOLS AND SAMPLES"
        right={
          h.may && (
            <Btn small onClick={() => m.form.open(classForm(todayIso()))}>
              + NEW RULE
            </Btn>
          )
        }
      >
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            Machinery, tools and samples are not material. A purchase order brings them in only for a use, a customs
            regime and days that such a rule allows. Everything else stays blocked until somebody decides. Spare parts,
            packaging and supplies count as material.
          </Hint>
        </div>
        {h.rules.length ? (
          <Table heads={['CLASS', 'CUSTOMS REGIMES', 'DAYS', 'DECISION', 'STATUS', '']}>
            {h.rules.map(r => (
              <Rule key={r.id} m={m} h={h} r={r} />
            ))}
          </Table>
        ) : (
          <Empty>No rule yet: machinery, tools and samples on purchase orders stay blocked.</Empty>
        )}
      </Card>
      <Card title="ORDER LINES WITH MACHINERY, TOOLS AND SAMPLES">
        {h.lines.length ? (
          <Table list="order-classes" heads={['ORDER LINE', 'CLASS', 'QUANTITY', 'INTENDED USE', 'SHIPMENT']}>
            {h.lines.map(l => (
              <Line key={l.id} m={m} may={h.may} l={l} />
            ))}
          </Table>
        ) : (
          <Empty>No purchase order has machinery, tools or samples.</Empty>
        )}
      </Card>
      <RuleWindow m={m} />
    </div>
  )
}
